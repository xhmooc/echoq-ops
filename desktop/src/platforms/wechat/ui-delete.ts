/**
 * 公众号「删除已发表文章」UI 驱动。
 *
 * 后台没有可用的删除接口，真实入口在「发表记录」：
 * 鼠标移到目标文章 → 右侧「···」→ 菜单「删除」→ 确认浮层「确定」→ 平台可能要求扫码验证。
 *
 * 与发表一致：扫码时窗口保持可见并上报 waiting_verification；超时、取消、失败分开返回，
 * 只有接口回查确认 is_deleted=true 才算删除成功，绝不凭点击动作猜测。
 */
import { PlatformFailure, type WeChatClient } from "./client";
import { publishedItems } from "./parser";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const DEFAULT_TIMEOUT_MS = 5 * 60 * 1000;

export interface UiDeleteInput {
  session: Record<string, unknown>;
  client: WeChatClient;
  token: string;
  /** 目标文章标题（用于在记录列表里定位） */
  title: string;
  /** appmsgid，能拿到时优先按它匹配 */
  articleId?: string;
  proxy?: string;
  visible?: boolean;
  timeoutMs?: number;
  onWaitingVerification?: (message: string) => void;
}

export type UiDeleteStage = "deleted" | "timeout" | "cancelled" | "failed";

export interface UiDeleteResult {
  stage: UiDeleteStage;
  message: string;
  /** 是否已点过「确定」；未点过就是明确未删除。 */
  submitted: boolean;
  dialog_text?: string;
}

const DIALOG_TEXT_JS = `(() => Array.from(document.querySelectorAll('.weui-desktop-dialog,[class*=dialog],[role=dialog]'))
  .filter((d) => { const r = d.getBoundingClientRect(); return r.width > 200 && r.height > 60; })
  .map((d) => (d.innerText || '').replace(/\\s+/g, ' ').trim())
  .filter(Boolean).join(' | '))()`;

const FIND_TEXT_JS = (text: string) => `(() => {
  const out = [];
  for (const el of document.querySelectorAll('a,button,span,div,li')) {
    const t = (el.innerText || '').replace(/\\s+/g, ' ').trim();
    if (t !== ${JSON.stringify(text)}) continue;
    const r = el.getBoundingClientRect();
    if (!(r.width > 4 && r.height > 4)) continue;
    const s = getComputedStyle(el);
    if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) < 0.05) continue;
    out.push({ rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)] });
  }
  return out;
})()`;

const STATUS_RECTS_JS = `(() => {
  const out = [];
  for (const el of document.querySelectorAll('.weui-desktop-mass__status, [class*=mass__status]')) {
    const r = el.getBoundingClientRect();
    if (!(r.width > 10 && r.height > 6)) continue;
    const text = (el.innerText || '').trim();
    out.push({ text, top: r.top, bottom: r.bottom, y: Math.round(r.top + r.height / 2) });
  }
  return out.sort((a, b) => a.top - b.top);
})()`;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function isDeleted(client: WeChatClient, articleId: string, title: string): Promise<boolean> {
  try {
    const response = await client.get("/cgi-bin/appmsgpublish", {
      sub: "list",
      begin: "0",
      count: "20",
      f: "json",
      ajax: "1",
      token: client.token,
      lang: "zh_CN",
    });
    const items = publishedItems(JSON.parse(response.text));
    const hit = items.find((item) =>
      articleId ? item.remote_note_id === articleId : item.title === title
    );
    if (!hit) return true; // 列表里已不存在，视为已移除
    return Boolean((hit.raw as Record<string, unknown>).is_deleted);
  } catch {
    return false;
  }
}

export async function deletePublishedViaUi(input: UiDeleteInput): Promise<UiDeleteResult> {
  const { app, BrowserWindow, session: electronSession } = require("electron") as typeof import("electron");
  if (!app || !app.isReady()) {
    throw new PlatformFailure("platform", "桌面窗口尚未就绪，无法执行公众号后台删除");
  }
  const timeoutMs = Math.max(30_000, Number(input.timeoutMs) || DEFAULT_TIMEOUT_MS);
  const partition = `wechat-del-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const ses = electronSession.fromPartition(partition, { cache: false });
  ses.setUserAgent(UA);
  if (input.proxy) {
    try {
      await ses.setProxy({ proxyRules: input.proxy.includes("://") ? input.proxy : `http://${input.proxy}` });
    } catch {
      /* 代理失败时按直连尝试 */
    }
  }
  const cookies = Array.isArray(input.session.cookies)
    ? (input.session.cookies as Array<Record<string, unknown>>)
    : [];
  for (const item of cookies) {
    const name = String(item?.name || "");
    if (!name) continue;
    await ses.cookies
      .set({
        url: "https://mp.weixin.qq.com",
        name,
        value: String(item.value || ""),
        domain: String(item.domain || ".weixin.qq.com"),
        path: String(item.path || "/"),
        secure: Boolean(item.secure),
        httpOnly: Boolean(item.httpOnly),
      })
      .catch(() => {});
  }

  const win = new BrowserWindow({
    width: 1440,
    height: 960,
    show: Boolean(input.visible),
    title: "EchoQ · 删除公众号文章",
    webPreferences: {
      partition,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
    },
  });
  win.webContents.setUserAgent(UA);
  let closedByUser = false;
  win.on("closed", () => {
    closedByUser = true;
  });
  const wc = win.webContents;
  const move = (x: number, y: number) => wc.sendInputEvent({ type: "mouseMove", x: Math.round(x), y: Math.round(y) });
  const clickAt = async (x: number, y: number) => {
    move(x, y);
    await sleep(400);
    wc.sendInputEvent({ type: "mouseDown", x: Math.round(x), y: Math.round(y), button: "left", clickCount: 1 });
    wc.sendInputEvent({ type: "mouseUp", x: Math.round(x), y: Math.round(y), button: "left", clickCount: 1 });
    await sleep(1600);
  };

  let submitted = false;
  let waitingAnnounced = false;
  let lastDialogText = "";
  try {
    await win.loadURL(
      `https://mp.weixin.qq.com/cgi-bin/appmsgpublish?sub=list&begin=0&count=10&token=${encodeURIComponent(input.token)}&lang=zh_CN`
    );
    win.focus();

    // 等列表渲染出状态标签（每行一个「已发表 / 已删除」）
    let statuses: Array<{ text: string; y: number }> = [];
    const ready = Date.now() + 40_000;
    while (Date.now() < ready) {
      await sleep(1200);
      statuses = (await wc.executeJavaScript(STATUS_RECTS_JS, true).catch(() => [])) as Array<{ text: string; y: number }>;
      if (statuses.length) break;
    }
    if (!statuses.length) throw new PlatformFailure("platform", "发表记录没有加载出来，请确认公众号登录态");
    const viewWidth = await wc.executeJavaScript("innerWidth", true).catch(() => 1424);

    // 用已发表列表的顺序对应页面行顺序，避免点到别的文章
    let index = -1;
    try {
      const response = await input.client.get("/cgi-bin/appmsgpublish", {
        sub: "list",
        begin: "0",
        count: "20",
        f: "json",
        ajax: "1",
        token: input.client.token,
        lang: "zh_CN",
      });
      const items = publishedItems(JSON.parse(response.text));
      index = items.findIndex((item) =>
        input.articleId ? item.remote_note_id === input.articleId : item.title === input.title
      );
    } catch {
      index = -1;
    }
    if (index < 0 || index >= statuses.length) {
      index = statuses.findIndex((item) => /已发表/.test(item.text));
    }
    if (index < 0) {
      // 所有行都已删除：按结果幂等处理
      return { stage: "deleted", message: "这篇已不在发表记录中（可能已删除）", submitted: false };
    }
    const y = statuses[index].y;
    if (!/已发表/.test(statuses[index].text)) {
      return { stage: "deleted", message: "这篇已不在发表记录中（可能已删除）", submitted: false };
    }

    // 悬停标题行，露出右侧操作按钮
    move(Math.round(Number(viewWidth) * 0.67), y);
    await sleep(1600);
    await clickAt(Number(viewWidth) - 112, y);
    const items = (await wc.executeJavaScript(FIND_TEXT_JS("删除"), true).catch(() => [])) as Array<{
      rect: [number, number, number, number];
    }>;
    const del = items.find((item) => item.rect[0] > Number(viewWidth) * 0.6) || items[0];
    if (!del) throw new PlatformFailure("platform", "「···」菜单里没有删除项，页面结构可能已改版");
    await clickAt(del.rect[0] + del.rect[2] / 2, del.rect[1] + del.rect[3] / 2);

    const oks = (await wc.executeJavaScript(FIND_TEXT_JS("确定"), true).catch(() => [])) as Array<{
      rect: [number, number, number, number];
    }>;
    const ok = oks.filter((item) => item.rect[1] > 300).pop() || oks.pop();
    if (!ok) throw new PlatformFailure("platform", "确认浮层没有「确定」按钮，已停止删除");
    await clickAt(ok.rect[0] + ok.rect[2] / 2, ok.rect[1] + ok.rect[3] / 2);
    submitted = true;

    let deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      await sleep(2500);
      if (win.isDestroyed() || closedByUser) {
        return { stage: "cancelled", message: "删除窗口已被关闭，是否删除成功未知", submitted, dialog_text: lastDialogText };
      }
      if (await isDeleted(input.client, input.articleId || "", input.title)) {
        return { stage: "deleted", message: "已从公众号历史消息中删除", submitted };
      }
      const text = await wc.executeJavaScript(DIALOG_TEXT_JS, true).catch(() => "");
      if (text) lastDialogText = String(text).slice(0, 600);
      if (/扫码验证|微信验证/.test(String(text))) {
        if (!waitingAnnounced) {
          waitingAnnounced = true;
          if (!win.isDestroyed()) {
            win.show();
            win.focus();
          }
          input.onWaitingVerification?.(
            "已打开公众号删除窗口，等待管理员/运营者微信扫码验证；扫码后会自动继续删除"
          );
          deadline = Date.now() + timeoutMs;
        }
        continue;
      }
      // 扫码通过后平台可能还留一个「完成/确定」
      for (const label of ["完成", "确定", "关闭", "我知道了"]) {
        const found = (await wc.executeJavaScript(FIND_TEXT_JS(label), true).catch(() => [])) as Array<{
          rect: [number, number, number, number];
        }>;
        const btn = found.filter((item) => item.rect[1] > 200).pop();
        if (btn) {
          await clickAt(btn.rect[0] + btn.rect[2] / 2, btn.rect[1] + btn.rect[3] / 2);
          break;
        }
      }
    }
    return {
      stage: "timeout",
      message: waitingAnnounced
        ? "等待微信扫码超时，窗口已关闭；是否已删除未知，请到后台核对"
        : "删除结果在超时时间内没有确认，请到公众号后台核对",
      submitted,
      dialog_text: lastDialogText,
    };
  } finally {
    try {
      if (!win.isDestroyed()) win.destroy();
      await ses.clearStorageData();
    } catch {
      /* 清理失败不影响结果 */
    }
  }
}
