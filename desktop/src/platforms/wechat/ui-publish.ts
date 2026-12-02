/**
 * 公众号「发表」UI 驱动。
 *
 * 对该账号来说 `freepublish/submit` 不可用，真实发表入口在后台编辑器：
 * 编辑器页 → 底部「发表」→ 确认弹窗（可关掉「群发通知」）→ 弹窗「发表」。
 * 关闭群发通知时平台直接发表、不触发微信验证；打开群发通知时平台会要求
 * 管理员/运营者微信扫码，这里必须把窗口显示出来等真人扫码。
 *
 * 结果状态严格区分：
 *   published  已发表（已发表列表里能查到新增的这篇）
 *   timeout    等待扫码超时，窗口已关闭，是否已发出未知
 *   cancelled  用户关掉了窗口，未完成发表
 *   failed     平台明确拒绝（运营规则答题、账号受限等），带页面原文
 */
import { log } from "../../core/log";
import { PlatformFailure, type WeChatClient } from "./client";
import { publishedItems, type PublishedArticle } from "./parser";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const DEFAULT_TIMEOUT_MS = 5 * 60 * 1000;
const CONFIRM_PATH = "/cgi-bin/appmsgpublish";

export interface UiPublishInput {
  session: Record<string, unknown>;
  client: WeChatClient;
  token: string;
  draftId: string;
  title: string;
  notify: boolean;
  proxy?: string;
  /** 一开始是否显示窗口；默认隐藏，检测到扫码验证时会自动显示。 */
  visible?: boolean;
  timeoutMs?: number;
  onWaitingVerification?: (message: string, draftId: string) => void;
}

export type UiPublishStage = "published" | "timeout" | "cancelled" | "failed";

export interface UiPublishResult {
  stage: UiPublishStage;
  message: string;
  /** 是否已经点过「发表」，决定失败时是“未发出”还是“结果未知”。 */
  submitted: boolean;
  appmsgid?: string;
  content_url?: string;
  msg_id?: string;
  dialog_text?: string;
}

interface DialogSnapshot {
  dialogs: Array<{ text: string; buttons: string[] }>;
  toasts: string[];
}

const SNAPSHOT_JS = `(() => {
  const dialogs = [];
  for (const el of document.querySelectorAll('.weui-desktop-dialog, .weui-desktop-dialog__wrp')) {
    const r = el.getBoundingClientRect();
    if (!(r.width > 240 && r.height > 80)) continue;
    const s = getComputedStyle(el);
    if (s.display === 'none' || s.visibility === 'hidden') continue;
    const text = (el.innerText || '').replace(/\\s+/g, ' ').trim();
    if (!text) continue;
    dialogs.push({
      text: text.slice(0, 900),
      buttons: Array.from(el.querySelectorAll('button,a'))
        .filter((b) => { const br = b.getBoundingClientRect(); return br.width > 24 && br.height > 12; })
        .map((b) => (b.innerText || '').replace(/\\s+/g, ' ').trim())
        .filter(Boolean)
        .slice(0, 14),
    });
  }
  const toasts = Array.from(document.querySelectorAll('.weui-desktop-toast, .weui-desktop-msg, .weui-desktop-toast__content'))
    .map((e) => (e.innerText || '').replace(/\\s+/g, ' ').trim())
    .filter(Boolean)
    .slice(0, 8);
  return { dialogs, toasts };
})()`;

const CLICK_TEXT_JS = (text: string) => `(() => {
  const target = ${JSON.stringify(text)};
  for (const el of document.querySelectorAll('button,a,span')) {
    if ((el.innerText || '').replace(/\\s+/g, ' ').trim() !== target) continue;
    const r = el.getBoundingClientRect();
    if (!(r.width > 20 && r.height > 12)) continue;
    el.click();
    return true;
  }
  return false;
})()`;

const CLICK_IN_DIALOG_JS = (text: string) => `(() => {
  const target = ${JSON.stringify(text)};
  const dlgs = Array.from(document.querySelectorAll('.weui-desktop-dialog')).filter((el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 240 && r.height > 80 && s.display !== 'none' && s.visibility !== 'hidden';
  });
  for (const dlg of dlgs.reverse()) {
    for (const el of dlg.querySelectorAll('button,a')) {
      if ((el.innerText || '').replace(/\\s+/g, ' ').trim() !== target) continue;
      const r = el.getBoundingClientRect();
      if (!(r.width > 20 && r.height > 12)) continue;
      el.click();
      return true;
    }
  }
  return false;
})()`;

/**
 * 按 notify 设置「群发通知」开关。
 * 读不出开关状态时返回 unknown_state：宁可停下，也不冒“误群发”的风险。
 */
const SET_NOTIFY_JS = (desired: boolean) => `(() => {
  const desired = ${desired ? "true" : "false"};
  const readOn = (sw) => {
    if (sw.matches && sw.matches('input[type=checkbox]')) return sw.checked === true;
    const aria = sw.getAttribute && sw.getAttribute('aria-checked');
    if (aria === 'true') return true;
    if (aria === 'false') return false;
    const inp = sw.querySelector && sw.querySelector('input[type=checkbox]');
    if (inp) return inp.checked === true;
    const cls = String((sw.className || ''));
    if (/checked|switch_on|switch-on/.test(cls)) return true;
    const parentCls = String((sw.parentElement && sw.parentElement.className) || '');
    if (/checked|switch_on|switch-on/.test(parentCls)) return true;
    return null;
  };
  const dlgs = Array.from(document.querySelectorAll('.weui-desktop-dialog')).filter((el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 240 && r.height > 80 && s.display !== 'none' && s.visibility !== 'hidden';
  });
  if (!dlgs.length) return { ok: false, reason: 'no_dialog' };
  const dlg = dlgs[dlgs.length - 1];
  const labels = Array.from(dlg.querySelectorAll('*')).filter((el) => {
    const t = (el.innerText || '').replace(/\\s+/g, ' ').trim();
    return t === '群发通知' || (t.startsWith('群发通知') && t.length <= 24);
  });
  for (const label of labels) {
    let box = label;
    for (let i = 0; i < 6 && box && box !== dlg.parentElement; i += 1, box = box.parentElement) {
      const sw = box.querySelector('.weui-desktop-switch, input[type=checkbox], .js_switch, [class*=switch]');
      if (!sw) continue;
      const before = readOn(sw);
      if (before === null) return { ok: false, reason: 'unknown_state', text: (box.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 80) };
      if (before !== desired) sw.click();
      return { ok: true, found: true, before, desired };
    }
  }
  // 弹窗里根本没有「群发通知」这一行：视为不群发，不做操作。
  return { ok: true, found: false };
})()`;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function listPublished(client: WeChatClient): Promise<PublishedArticle[]> {
  const response = await client.get(CONFIRM_PATH, {
    sub: "list",
    begin: "0",
    count: "20",
    f: "json",
    ajax: "1",
    token: client.token,
    lang: "zh_CN",
  });
  try {
    return publishedItems(JSON.parse(response.text));
  } catch {
    return [];
  }
}

export async function publishViaEditor(input: UiPublishInput): Promise<UiPublishResult> {
  const { app, BrowserWindow, session: electronSession } = require("electron") as typeof import("electron");
  if (!app || !app.isReady()) {
    throw new PlatformFailure("platform", "桌面窗口尚未就绪，无法执行公众号后台发表");
  }
  const timeoutMs = Math.max(30_000, Number(input.timeoutMs) || DEFAULT_TIMEOUT_MS);
  const partition = `wechat-publish-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const ses = electronSession.fromPartition(partition, { cache: false });
  ses.setUserAgent(UA);
  if (input.proxy) {
    try {
      await ses.setProxy({ proxyRules: input.proxy.includes("://") ? input.proxy : `http://${input.proxy}` });
    } catch {
      /* 代理设置失败时仍按直连尝试，失败会在页面上暴露 */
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
    width: 1500,
    height: 1000,
    show: Boolean(input.visible),
    title: input.notify ? "EchoQ · 公众号发表（群发通知）" : "EchoQ · 公众号发表",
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

  let submitted = false;
  let waitingAnnounced = false;
  let lastDialogText = "";
  const editorUrl =
    "https://mp.weixin.qq.com/cgi-bin/appmsg?t=media/appmsg_edit_v2&action=edit&type=10" +
    `&appmsgid=${encodeURIComponent(input.draftId)}&isNew=0&isMul=1&token=${encodeURIComponent(input.token)}&lang=zh_CN`;

  try {
    const before = await listPublished(input.client).catch(() => []);
    const known = new Set(before.map((item) => item.remote_note_id));

    await win.loadURL(editorUrl);
    if (win.webContents.getURL().includes("login")) {
      throw new PlatformFailure("auth", "公众号登录态已失效，请重新扫码登录");
    }

    // 等编辑器底部出现「发表」；期间顺手关掉「我知道了」引导。
    const editorReady = Date.now() + 40_000;
    let buttonFound = false;
    while (Date.now() < editorReady) {
      await sleep(1200);
      for (let i = 0; i < 4; i += 1) {
        const dismissed = await win.webContents.executeJavaScript(CLICK_TEXT_JS("我知道了"), true).catch(() => false);
        if (!dismissed) break;
        await sleep(600);
      }
      buttonFound = Boolean(
        await win.webContents
          .executeJavaScript(
            `Array.from(document.querySelectorAll('button,a,span')).some((el) => (el.innerText || '').replace(/\\s+/g, ' ').trim() === '发表' && el.getBoundingClientRect().width > 20)`,
            true
          )
          .catch(() => false)
      );
      if (buttonFound) break;
    }
    if (!buttonFound) {
      throw new PlatformFailure("platform", "公众号编辑器没有加载出「发表」按钮，请确认草稿仍在草稿箱");
    }

    // 打开底部「发表」确认弹窗。
    const opened = await win.webContents.executeJavaScript(CLICK_TEXT_JS("发表"), true);
    if (!opened) throw new PlatformFailure("platform", "没有点到编辑器底部的「发表」按钮");
    let snap = await waitDialog(win, 15_000);
    if (!snap) throw new PlatformFailure("platform", "点击「发表」后没有出现确认弹窗，接口可能已改版");
    lastDialogText = snap.dialogs.map((d) => d.text).join(" | ");

    // 默认 notify=false：显式关掉「群发通知」，避免触发扫码与推送。
    const toggle = await win.webContents.executeJavaScript(SET_NOTIFY_JS(input.notify), true).catch((error) => ({
      ok: false,
      reason: String(error),
    }));
    if (!toggle || toggle.ok !== true) {
      throw new PlatformFailure(
        "platform",
        toggle && toggle.reason === "unknown_state"
          ? "无法确认「群发通知」开关状态，已停止发表（避免误群发）；请打开窗口手动确认"
          : "没有找到「群发通知」开关，已停止发表；请检查弹窗结构",
        JSON.stringify(toggle || {})
      );
    }
    if (toggle.found && toggle.before !== input.notify) {
      await sleep(700);
      const verify = await win.webContents.executeJavaScript(SET_NOTIFY_JS(input.notify), true).catch(() => null);
      if (!verify || verify.ok !== true || (verify.found && verify.before !== input.notify)) {
        throw new PlatformFailure("platform", "「群发通知」开关没有切换到预期状态，已停止发表", JSON.stringify(verify || {}));
      }
    }

    const clicked = await win.webContents.executeJavaScript(CLICK_IN_DIALOG_JS("发表"), true);
    if (!clicked) throw new PlatformFailure("platform", "确认弹窗里没有可点击的「发表」按钮");
    submitted = true;

    await sleep(1800);
    // 群发通知开启时，平台会再弹一次「继续发表」，最多点一次，绝不重复提交。
    if (await win.webContents.executeJavaScript(CLICK_IN_DIALOG_JS("继续发表"), true).catch(() => false)) {
      await sleep(2500);
    }

    let deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      await sleep(2500);
      if (win.isDestroyed() || closedByUser) {
        return { stage: "cancelled", message: "发表窗口已被关闭，未完成发表", submitted, dialog_text: lastDialogText };
      }
      snap = (await win.webContents.executeJavaScript(SNAPSHOT_JS, true).catch(() => null)) as DialogSnapshot | null;
      if (!snap) continue;
      const text = [...snap.dialogs.map((d) => d.text), ...snap.toasts].join(" | ");
      if (text) lastDialogText = text.slice(0, 900);

      if (/运营规则学习|规则学习|完成相关题目/.test(text)) {
        return {
          stage: "failed",
          message: "平台要求先完成「运营规则学习」答题，自动发表已停止；请到后台完成答题后再发",
          submitted,
          dialog_text: lastDialogText,
        };
      }
      if (/尚未实名|未设置头像和名称|账号已被封禁|已被屏蔽/.test(text)) {
        return { stage: "failed", message: `平台拦截了本次发表：${lastDialogText.slice(0, 160)}`, submitted, dialog_text: lastDialogText };
      }
      if (/微信验证|扫码验证/.test(text)) {
        if (!waitingAnnounced) {
          waitingAnnounced = true;
          if (!win.isDestroyed()) {
            win.show();
            win.focus();
          }
          input.onWaitingVerification?.(
            "已打开公众号发表窗口，等待管理员/运营者微信扫码验证；扫码完成后会自动继续发表",
            input.draftId
          );
          // 扫码是人工动作，重新给一整段等待时间。
          deadline = Date.now() + timeoutMs;
        }
        continue;
      }

      const items = await listPublished(input.client).catch(() => []);
      const hit = items.find((item) => item.title === input.title && !known.has(item.remote_note_id));
      if (hit) {
        return {
          stage: "published",
          message: input.notify ? "公众号已发表并开启群发通知" : "公众号已发表（未群发通知）",
          submitted,
          appmsgid: hit.remote_note_id,
          content_url: hit.url,
          msg_id: String((hit.raw as Record<string, unknown>).msgid || ""),
        };
      }
    }
    return {
      stage: "timeout",
      message: waitingAnnounced
        ? "等待微信扫码超时，窗口已关闭；是否已发出未知，请到后台核对"
        : "发表结果在超时时间内没有确认，请到公众号后台核对",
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

async function waitDialog(win: import("electron").BrowserWindow, timeoutMs: number): Promise<DialogSnapshot | null> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const snap = (await win.webContents.executeJavaScript(SNAPSHOT_JS, true).catch(() => null)) as DialogSnapshot | null;
    if (snap && snap.dialogs.length) return snap;
    await sleep(800);
  }
  return null;
}
