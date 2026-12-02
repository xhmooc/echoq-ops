/**
 * 微信视频号发布（Electron 浏览器自动化）。
 *
 * 视频号没有公开投稿 API，这里在隐藏的 BrowserWindow 里打开视频号助手发布页，
 * 用 Chrome DevTools 协议设置文件输入上传视频，填写描述后点击「发表」，并
 * 校验页面是否出现发表成功提示。
 *
 * 选择器随平台改版可能变化；任何无法确认成功的提交都会返回失败原因，
 * 绝不写伪造的成功记录。
 */
import { BrowserWindow } from "electron";
import fs from "node:fs";
import path from "node:path";
import { ASSETS_DIR, DATA_DIR, DESIGN_DIR, UPLOAD_DIR } from "../../core/config";
import { log } from "../../core/log";
import { validateDraft } from "../../core/platform";
import { captureWindowEvidence } from "../../services/evidence";

const CREATE_URL = "https://channels.weixin.qq.com/platform/post/create";
const LIST_URL = "https://channels.weixin.qq.com/platform/post/list";
const EDIT_URL = (objectId: string) =>
  `https://channels.weixin.qq.com/platform/post/edit?objectId=${encodeURIComponent(objectId)}`;
const LOGIN_HINT = /扫码登录|请使用微信扫码|登录视频号/;
const UPLOAD_TIMEOUT_MS = 10 * 60 * 1000;
const VERIFY_TIMEOUT_MS = 60 * 1000;

export interface ChannelsOutcome {
  ok: boolean;
  message: string;
  result: Record<string, unknown>;
  kind?: string;
  remote_note_id?: string;
}

interface CookieLike {
  name?: string;
  value?: string;
  domain?: string;
  path?: string;
  secure?: boolean;
  httpOnly?: boolean;
  sameSite?: string;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function withinDataDir(file: string): boolean {
  const base = path.resolve(DATA_DIR);
  const target = path.resolve(file);
  return target === base || target.startsWith(base + path.sep);
}

function resolveLocalAsset(src: string): string | null {
  const value = String(src || "").trim();
  if (!value || /^(https?:)?\/\//.test(value) || value.startsWith("data:")) return null;
  const clean = value.split("?")[0].split("#")[0];
  if (fs.existsSync(clean) && fs.statSync(clean).isFile() && withinDataDir(clean)) return clean;
  const name = path.basename(clean);
  if (clean.startsWith("/uploads/")) return path.join(UPLOAD_DIR, name);
  if (clean.startsWith("/assets/")) {
    const parts = clean.replace(/^\/+/, "").split("/");
    return parts.length >= 3 ? path.join(ASSETS_DIR, ...parts.slice(1)) : null;
  }
  if (clean.startsWith("/designs/")) {
    const parts = clean.replace(/^\/+/, "").split("/");
    return parts.length >= 2 ? path.join(DESIGN_DIR, ...parts.slice(1)) : null;
  }
  return null;
}

function cookiesOf(session: Record<string, unknown>): CookieLike[] {
  const list = Array.isArray(session.cookies) ? session.cookies : [];
  if (list.length) return list as CookieLike[];
  const header = String(session.cookie_header || "");
  return header
    .split(";")
    .map((item) => item.trim())
    .filter(Boolean)
    .map((pair) => {
      const index = pair.indexOf("=");
      return index > 0
        ? { name: pair.slice(0, index), value: pair.slice(index + 1) }
        : { name: pair, value: "" };
    });
}

async function execPage(win: BrowserWindow, script: string): Promise<unknown> {
  return win.webContents.executeJavaScript(script, true);
}

async function pageText(win: BrowserWindow): Promise<string> {
  const text = await execPage(win, "document.body ? document.body.innerText.slice(0, 4000) : ''").catch(
    () => ""
  );
  return String(text || "");
}

async function waitFor(
  win: BrowserWindow,
  script: string,
  timeoutMs: number,
  intervalMs = 1500
): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (win.isDestroyed()) return false;
    const hit = await execPage(win, script).catch(() => false);
    if (hit === true) return true;
    await sleep(intervalMs);
  }
  return false;
}

async function seedCookies(win: BrowserWindow, cookies: CookieLike[]): Promise<void> {
  const ses = win.webContents.session;
  for (const cookie of cookies) {
    const name = String(cookie.name || "");
    if (!name) continue;
    try {
      if (cookie.domain) {
        await ses.cookies.set({
          url: `https://${String(cookie.domain).replace(/^\./, "")}${cookie.path || "/"}`,
          name,
          value: String(cookie.value ?? ""),
          domain: cookie.domain,
          path: cookie.path || "/",
          secure: cookie.secure,
          httpOnly: cookie.httpOnly,
        });
      } else {
        await ses.cookies.set({
          url: "https://channels.weixin.qq.com/",
          name,
          value: String(cookie.value ?? ""),
        });
      }
    } catch (error) {
      log.warn(`视频号回填 Cookie 失败 ${name}: ${String(error)}`);
    }
  }
}

interface ChannelsWindowHandle {
  win: BrowserWindow;
  partition: string;
  ownedPartition: boolean;
}

async function openChannelsWindow(
  session: Record<string, unknown>,
  proxy: string,
  purpose: string
): Promise<ChannelsWindowHandle> {
  const storedPartition = String(session.partition || "");
  const ownedPartition = !storedPartition.startsWith("persist:");
  const partition = ownedPartition
    ? `channels-${purpose}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
    : storedPartition;
  const win = new BrowserWindow({
    show: false,
    width: 1280,
    height: 900,
    webPreferences: {
      partition,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  if (proxy) {
    try {
      await win.webContents.session.setProxy({
        proxyRules: proxy.includes("://") ? proxy : `http://${proxy}`,
      });
    } catch (error) {
      log.warn(`视频号分区设置代理失败: ${String(error)}`);
    }
  }
  if (ownedPartition) await seedCookies(win, cookiesOf(session));
  return { win, partition, ownedPartition };
}

async function closeChannelsWindow(handle: ChannelsWindowHandle): Promise<void> {
  if (handle.win && !handle.win.isDestroyed()) {
    try {
      handle.win.destroy();
    } catch {
      /* 忽略 */
    }
  }
  if (handle.ownedPartition) {
    try {
      const { session: electronSession } = require("electron") as typeof import("electron");
      void electronSession.fromPartition(handle.partition).clearStorageData().catch(() => undefined);
    } catch {
      /* 忽略 */
    }
  }
}

const POST_ID_KEYS = [
  "objectId",
  "object_id",
  "objectIdStr",
  "object_id_str",
  "exportId",
  "export_id",
  "feedId",
  "feed_id",
];

function collectPostIds(value: unknown, out: string[]): void {
  if (!value || typeof value !== "object") return;
  if (Array.isArray(value)) {
    for (const item of value) collectPostIds(item, out);
    return;
  }
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    if (POST_ID_KEYS.includes(key) && (typeof raw === "string" || typeof raw === "number")) {
      const text = String(raw).trim();
      if (/^\d{6,}$/.test(text) && !out.includes(text)) out.push(text);
    } else if (raw && typeof raw === "object") {
      collectPostIds(raw, out);
    }
  }
}

/**
 * 抓取发表接口响应里的作品 object_id，用于后续删除/编辑。
 * 仅监听视频号发布相关请求，失败时静默返回空列表。
 */
function attachPostIdCapture(win: BrowserWindow): { ids: string[]; stop: () => void } {
  const ids: string[] = [];
  const pending = new Set<string>();
  const debuggerApi = win.webContents.debugger;
  try {
    debuggerApi.attach("1.3");
  } catch (error) {
    log.warn(`视频号作品 ID 捕获附加失败: ${String(error)}`);
    return { ids, stop: () => undefined };
  }
  const onMessage = (
    _event: unknown,
    method: string,
    params: Record<string, unknown>
  ): void => {
    if (method === "Network.responseReceived") {
      const url = String(
        (params.response as Record<string, unknown> | undefined)?.url || ""
      );
      if (/mmfinderassistant-bin\/post|post\/(create|publish|add)/i.test(url)) {
        pending.add(String(params.requestId || ""));
      }
      return;
    }
    if (method === "Network.loadingFinished" && pending.has(String(params.requestId || ""))) {
      const requestId = String(params.requestId || "");
      pending.delete(requestId);
      void debuggerApi
        .sendCommand("Network.getResponseBody", { requestId })
        .then((response) => {
          const body = String((response as { body?: string } | undefined)?.body || "");
          try {
            collectPostIds(JSON.parse(body), ids);
          } catch {
            /* 非 JSON 响应忽略 */
          }
        })
        .catch(() => undefined);
    }
  };
  debuggerApi.on("message", onMessage);
  void debuggerApi.sendCommand("Network.enable").catch(() => undefined);
  return {
    ids,
    stop: () => {
      try {
        debuggerApi.removeListener("message", onMessage);
      } catch {
        /* 忽略 */
      }
      try {
        debuggerApi.detach();
      } catch {
        /* 已分离 */
      }
    },
  };
}

const EXTRACT_POST_ID_SCRIPT = `(() => {
  const html = document.documentElement ? document.documentElement.innerHTML : '';
  const match = html.match(/objectId["']?\\s*[:=]\\s*["']?(\\d{8,})/i) || html.match(/objectid=(\\d{8,})/i);
  return match ? match[1] : '';
})()`;

async function ensureChannelsLoggedIn(win: BrowserWindow): Promise<boolean> {
  const url = win.webContents.getURL();
  const text = await pageText(win);
  return !(/login|passport|扫码/.test(url) || LOGIN_HINT.test(text));
}

const FIND_POST_MENU_SCRIPT = (needle: string) => `(() => {
  const needle = ${JSON.stringify(needle)};
  if (!needle) return false;
  const nodes = Array.from(document.querySelectorAll('div, li, article, section'));
  const hit = nodes.find((el) => {
    const text = (el.textContent || '').trim();
    return text.includes(needle) && text.length < 4000;
  });
  if (!hit) return false;
  let card = hit;
  for (let i = 0; i < 8 && card.parentElement; i += 1) {
    const cls = String(card.className || '') + ' ' + String(card.parentElement.className || '');
    if (/post|feed|item|card|list/i.test(cls)) {
      card = card.parentElement;
      break;
    }
    card = card.parentElement;
  }
  const candidates = Array.from(
    card.querySelectorAll('button, div[role="button"], span, i, svg, div[class*="more"], div[class*="operat"], div[class*="handle"]')
  );
  const more = candidates.find((el) => {
    const text = (el.textContent || '').trim();
    const hint =
      String(el.className || '') +
      ' ' +
      String(el.getAttribute('aria-label') || '') +
      ' ' +
      String(el.getAttribute('title') || '');
    return /更多|操作|\\.\\.\\.|…|more|operat|handle|menu/i.test(text + ' ' + hint);
  });
  if (more) {
    more.click();
    return true;
  }
  const fallback = Array.from(card.querySelectorAll('button, div[role="button"]')).pop();
  if (fallback) {
    fallback.click();
    return true;
  }
  return false;
})()`;

const CLICK_TEXT_SCRIPT = (texts: string[]) => `(() => {
  const wanted = ${JSON.stringify(texts)};
  const nodes = Array.from(
    document.querySelectorAll('button, div[role="menuitem"], li, span, a, div[role="button"]')
  );
  const target = nodes.find((el) => {
    const text = (el.textContent || '').trim();
    return wanted.includes(text) && !el.disabled;
  });
  if (!target) return false;
  target.click();
  return true;
})()`;

async function locatePostMenu(win: BrowserWindow, needle: string): Promise<boolean> {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const opened = await execPage(win, FIND_POST_MENU_SCRIPT(needle)).catch(() => false);
    if (opened === true) return true;
    await execPage(win, "window.scrollBy(0, 700); true").catch(() => false);
    await sleep(1200);
  }
  return false;
}

const PUBLISH_BUTTON_SCRIPT = `(() => {
  const nodes = Array.from(document.querySelectorAll('button, div[role="button"], div[class*="btn"], span'));
  const target = nodes.find((el) => {
    const text = (el.textContent || '').trim();
    return text === '发表' || text === '发布';
  });
  if (!target) return false;
  const disabled = target.getAttribute('disabled') !== null || /disabled/i.test(target.className || '');
  if (disabled) return false;
  target.click();
  return true;
})()`;

const FILL_DESC_SCRIPT = (desc: string) => `(() => {
  const value = ${JSON.stringify(desc)};
  const editables = Array.from(document.querySelectorAll('div[contenteditable="true"], textarea'));
  const el = editables.find((node) => {
    const placeholder = (node.getAttribute('data-placeholder') || node.getAttribute('placeholder') || '');
    return /描述|说点什么|简介/.test(placeholder) || node.tagName === 'TEXTAREA';
  }) || editables[0];
  if (!el) return false;
  el.focus();
  if (el.tagName === 'TEXTAREA') {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
    setter.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  } else {
    document.execCommand('selectAll', false, null);
    document.execCommand('insertText', false, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }
  return true;
})()`;

const FILL_TITLE_SCRIPT = (title: string) => `(() => {
  const value = ${JSON.stringify(title)};
  const inputs = Array.from(document.querySelectorAll('input'));
  const el = inputs.find((node) => /标题|短标题/.test(node.getAttribute('placeholder') || ''));
  if (!el) return false;
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  setter.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
})()`;

/** 通过 CDP 给页面里的 file input 设置本地视频路径。 */
async function setVideoFile(win: BrowserWindow, videoPath: string): Promise<boolean> {
  const debuggerApi = win.webContents.debugger;
  let attachedHere = false;
  if (!debuggerApi.isAttached()) {
    try {
      debuggerApi.attach("1.3");
      attachedHere = true;
    } catch (error) {
      log.warn(`视频号调试器附加失败: ${String(error)}`);
      return false;
    }
  }
  try {
    await debuggerApi.sendCommand("DOM.enable");
    let nodeId = 0;
    for (let attempt = 0; attempt < 20 && !nodeId; attempt += 1) {
      const doc = (await debuggerApi.sendCommand("DOM.getDocument", { depth: -1, pierce: true })) as {
        root?: { nodeId?: number };
      };
      const rootId = Number(doc.root?.nodeId || 0);
      if (!rootId) break;
      const match = (await debuggerApi.sendCommand("DOM.querySelector", {
        nodeId: rootId,
        selector: 'input[type="file"]',
      })) as { nodeId?: number };
      nodeId = Number(match.nodeId || 0);
      if (!nodeId) {
        // 上传区可能需要先点一下才创建 file input。
        await execPage(
          win,
          `(() => {
            const node = Array.from(document.querySelectorAll('button, div[class*="upload"], div[class*="btn"]'))
              .find((el) => /上传视频|添加视频|上传/.test((el.textContent || '').trim()));
            if (node) { node.click(); return true; }
            return false;
          })()`
        ).catch(() => false);
        await sleep(1200);
      }
    }
    if (!nodeId) {
      log.warn("视频号发布页未找到 file input");
      return false;
    }
    await debuggerApi.sendCommand("DOM.setFileInputFiles", {
      files: [videoPath],
      nodeId,
    });
    return true;
  } catch (error) {
    log.warn(`视频号设置视频文件失败: ${String(error)}`);
    return false;
  } finally {
    if (attachedHere) {
      try {
        debuggerApi.detach();
      } catch {
        /* 已分离 */
      }
    }
  }
}

export async function publishChannels(  session: Record<string, unknown>,
  payload: Record<string, unknown>,
  proxy = ""
): Promise<ChannelsOutcome> {
  const title = String(payload.title || "").trim();
  const desc = String(payload.desc || "").trim();
  const images = Array.isArray(payload.images) ? payload.images.map((item) => String(item)) : [];
  const problems = validateDraft("wechat_channels", { title, desc, images, media_type: "video" }, "video");
  if (problems.length) {
    return { ok: false, message: problems.join("；"), result: { stage: "validate" }, kind: "content" };
  }
  const videoSrc = String(payload.video || images[0] || "");
  const videoPath = resolveLocalAsset(videoSrc);
  if (!videoPath) {
    return {
      ok: false,
      message: `视频文件不存在：${videoSrc || "空路径"}`,
      result: { stage: "content" },
      kind: "content",
    };
  }
  const cookies = cookiesOf(session);
  if (!cookies.length) {
    return {
      ok: false,
      message: "视频号登录态不存在，请重新扫码登录",
      result: { stage: "auth" },
      kind: "auth",
    };
  }
  const handle = await openChannelsWindow(session, proxy, "pub");
  const { win } = handle;
  const capture = attachPostIdCapture(win);
  // 失败时先抓当前发布页现场，再统一返回；窗口在 finally 关闭。
  const fail = async (
    message: string,
    result: Record<string, unknown>,
    kind: string
  ): Promise<ChannelsOutcome> => {
    const evidence = await captureWindowEvidence(win, {
      platform: "wechat_channels",
      error: message,
    });
    return { ok: false, message, result: { ...result, evidence }, kind };
  };
  try {
    await win.loadURL(CREATE_URL).catch((error) => {
      log.warn(`视频号发布页导航中断（可忽略）: ${String(error)}`);
    });
    await sleep(2000);

    if (!(await ensureChannelsLoggedIn(win))) {
      return await fail("视频号登录态已失效，请重新扫码登录", { stage: "auth" }, "auth");
    }

    if (!(await setVideoFile(win, videoPath))) {
      return await fail(
        "视频号发布页找不到上传入口，接口可能已改版",
        { stage: "upload" },
        "platform"
      );
    }

    // 上传完成后描述编辑框会出现；等待它出现再填文案。
    const ready = await waitFor(
      win,
      `Boolean(document.querySelector('div[contenteditable="true"], textarea'))`,
      UPLOAD_TIMEOUT_MS
    );
    if (!ready) {
      return await fail(
        "视频上传未在预期时间内完成，请到视频号助手核对后重试",
        { stage: "upload" },
        "platform"
      );
    }
    await sleep(2000);

    await execPage(win, FILL_TITLE_SCRIPT(title.slice(0, 20))).catch(() => false);
    const filled = await execPage(win, FILL_DESC_SCRIPT(desc)).catch(() => false);
    if (!filled) {
      return await fail(
        "视频号发布页找不到描述输入框，接口可能已改版",
        { stage: "fill" },
        "platform"
      );
    }
    await sleep(800);

    const clicked = await execPage(win, PUBLISH_BUTTON_SCRIPT).catch(() => false);
    if (!clicked) {
      return await fail(
        "视频号发布页找不到「发表」按钮，接口可能已改版",
        { stage: "submit" },
        "platform"
      );
    }

    const verified = await waitFor(
      win,
      `(() => {
        const text = document.body ? document.body.innerText : '';
        return /发表成功|发布成功|已发表/.test(text) || location.pathname.includes('/platform/post/list');
      })()`,
      VERIFY_TIMEOUT_MS
    );
    if (!verified) {
      return await fail(
        "已点击发表但未确认到成功回执，请到视频号助手核对是否已发布",
        { stage: "verify" },
        "platform"
      );
    }
    for (let attempt = 0; attempt < 10 && !capture.ids.length; attempt += 1) {
      await sleep(400);
    }
    let remoteId = capture.ids.find((id) => Boolean(id)) || "";
    if (!remoteId) {
      remoteId = String((await execPage(win, EXTRACT_POST_ID_SCRIPT).catch(() => "")) || "");
    }
    return {
      ok: true,
      message: remoteId ? "视频号已发表" : "视频号已发表（未取到作品 ID，删除/编辑需按标题定位）",
      result: {
        platform: "wechat_channels",
        stage: "published",
        object_id: remoteId,
        remote_note_id: remoteId,
      },
    };
  } catch (error) {
    log.error(`视频号发布失败: ${error instanceof Error ? error.stack : String(error)}`);
    return await fail(
      `视频号发布异常：${error instanceof Error ? error.message : String(error)}`,
      { stage: "exception" },
      "platform"
    );
  } finally {
    capture.stop();
    await closeChannelsWindow(handle);
  }
}

/** 删除视频号作品：在作品列表按标题定位，走页面菜单删除并校验回执。 */
export async function deleteChannelsPost(
  session: Record<string, unknown>,
  remoteId: string,
  options: { title?: string; desc?: string } = {},
  proxy = ""
): Promise<ChannelsOutcome> {
  const needle = String(options.title || options.desc || "").trim().slice(0, 16);
  if (!needle && !remoteId) {
    return {
      ok: false,
      message: "缺少视频号作品标题或 ID，无法定位要删除的作品",
      result: { stage: "locate" },
      kind: "content",
    };
  }
  if (!cookiesOf(session).length) {
    return {
      ok: false,
      message: "视频号登录态不存在，请重新扫码登录",
      result: { stage: "auth" },
      kind: "auth",
    };
  }
  const handle = await openChannelsWindow(session, proxy, "del");
  try {
    await handle.win.loadURL(LIST_URL).catch((error) => {
      log.warn(`视频号作品列表导航中断（可忽略）: ${String(error)}`);
    });
    await sleep(2500);
    if (!(await ensureChannelsLoggedIn(handle.win))) {
      return {
        ok: false,
        message: "视频号登录态已失效，请重新扫码登录",
        result: { stage: "auth" },
        kind: "auth",
      };
    }
    if (!needle) {
      return {
        ok: false,
        message: "缺少作品标题，无法在视频号助手中定位，请同步数据后重试",
        result: { stage: "locate" },
        kind: "content",
      };
    }
    if (!(await locatePostMenu(handle.win, needle))) {
      return {
        ok: false,
        message: `视频号作品列表里没有找到「${needle}」，请确认作品是否仍在首页或已删除`,
        result: { stage: "locate" },
        kind: "platform",
      };
    }
    if (!(await waitFor(handle.win, CLICK_TEXT_SCRIPT(["删除"]), 8000, 800))) {
      return {
        ok: false,
        message: "视频号作品菜单里没有「删除」入口，接口可能已改版",
        result: { stage: "menu" },
        kind: "platform",
      };
    }
    await sleep(800);
    await execPage(handle.win, CLICK_TEXT_SCRIPT(["确定", "确认", "删除", "确认删除"])).catch(
      () => false
    );
    const removed = await waitFor(
      handle.win,
      `(() => {
        const text = document.body ? document.body.innerText : '';
        if (/删除成功|已删除/.test(text)) return true;
        return !text.includes(${JSON.stringify(needle)});
      })()`,
      30_000,
      1500
    );
    if (!removed) {
      return {
        ok: false,
        message: "已尝试删除但未确认到成功回执，请到视频号助手核对",
        result: { stage: "verify" },
        kind: "platform",
      };
    }
    return {
      ok: true,
      message: "视频号作品已删除",
      result: { platform: "wechat_channels", stage: "deleted" },
    };
  } catch (error) {
    log.error(`视频号删除失败: ${error instanceof Error ? error.stack : String(error)}`);
    return {
      ok: false,
      message: `视频号删除异常：${error instanceof Error ? error.message : String(error)}`,
      result: { stage: "exception" },
      kind: "platform",
    };
  } finally {
    await closeChannelsWindow(handle);
  }
}

export interface ChannelsEditInput {
  title?: string;
  desc?: string;
}

/**
 * 修改视频号作品描述：优先直达修改页，其次在作品列表菜单里打开「修改描述和封面」。
 * 视频号对已发布作品的修改入口和字数限制由平台决定，找不到时返回真实原因。
 */
export async function editChannelsPost(
  session: Record<string, unknown>,
  remoteId: string,
  patch: ChannelsEditInput,
  options: ChannelsEditInput = {},
  proxy = ""
): Promise<ChannelsOutcome> {
  const needle = String(options.title || options.desc || "").trim().slice(0, 16);
  if (!needle && !remoteId) {
    return {
      ok: false,
      message: "缺少视频号作品标题或 ID，无法定位要修改的作品",
      result: { stage: "locate" },
      kind: "content",
    };
  }
  if (!cookiesOf(session).length) {
    return {
      ok: false,
      message: "视频号登录态不存在，请重新扫码登录",
      result: { stage: "auth" },
      kind: "auth",
    };
  }
  const handle = await openChannelsWindow(session, proxy, "edit");
  const { win } = handle;
  const hasEditor = `Boolean(document.querySelector('div[contenteditable="true"], textarea'))`;
  try {
    let editorReady = false;
    if (remoteId) {
      await win.loadURL(EDIT_URL(remoteId)).catch((error) => {
        log.warn(`视频号修改页导航中断（可忽略）: ${String(error)}`);
      });
      await sleep(2500);
      if (await ensureChannelsLoggedIn(win)) {
        editorReady = await waitFor(win, hasEditor, 15_000, 1000);
      }
    }
    if (!editorReady) {
      await win.loadURL(LIST_URL).catch((error) => {
        log.warn(`视频号作品列表导航中断（可忽略）: ${String(error)}`);
      });
      await sleep(2500);
      if (!(await ensureChannelsLoggedIn(win))) {
        return {
          ok: false,
          message: "视频号登录态已失效，请重新扫码登录",
          result: { stage: "auth" },
          kind: "auth",
        };
      }
      if (!needle || !(await locatePostMenu(win, needle))) {
        return {
          ok: false,
          message: `视频号作品列表里没有找到「${needle || remoteId}」，无法打开修改入口`,
          result: { stage: "locate" },
          kind: "platform",
        };
      }
      const opened = await waitFor(
        win,
        CLICK_TEXT_SCRIPT(["修改描述和封面", "编辑", "修改"]),
        8000,
        800
      );
      if (!opened) {
        return {
          ok: false,
          message: "视频号作品菜单里没有「修改」入口，可能已超过平台允许的修改时限",
          result: { stage: "menu" },
          kind: "platform",
        };
      }
      await sleep(2500);
      editorReady = await waitFor(win, hasEditor, 15_000, 1000);
    }
    if (!editorReady) {
      return {
        ok: false,
        message: "视频号修改页没有加载出编辑框，请在视频号助手手动修改",
        result: { stage: "editor" },
        kind: "platform",
      };
    }
    await sleep(800);
    if (patch.title !== undefined && String(patch.title).trim()) {
      await execPage(win, FILL_TITLE_SCRIPT(String(patch.title).trim().slice(0, 20))).catch(
        () => false
      );
    }
    if (patch.desc !== undefined) {
      const filled = await execPage(win, FILL_DESC_SCRIPT(String(patch.desc))).catch(() => false);
      if (!filled) {
        return {
          ok: false,
          message: "视频号修改页找不到描述输入框，接口可能已改版",
          result: { stage: "fill" },
          kind: "platform",
        };
      }
    }
    await sleep(800);
    const saved = await execPage(
      win,
      CLICK_TEXT_SCRIPT(["保存", "发表", "完成", "确定", "提交"])
    ).catch(() => false);
    if (!saved) {
      return {
        ok: false,
        message: "视频号修改页找不到保存按钮，接口可能已改版",
        result: { stage: "submit" },
        kind: "platform",
      };
    }
    const verified = await waitFor(
      win,
      `(() => {
        const text = document.body ? document.body.innerText : '';
        return /保存成功|修改成功|提交成功|已保存/.test(text) || location.pathname.includes('/platform/post/list');
      })()`,
      30_000,
      1500
    );
    if (!verified) {
      return {
        ok: false,
        message: "已点击保存但未确认到成功回执，请到视频号助手核对",
        result: { stage: "verify" },
        kind: "platform",
      };
    }
    return {
      ok: true,
      message: "视频号作品已修改",
      remote_note_id: remoteId,
      result: { platform: "wechat_channels", stage: "edited" },
    };
  } catch (error) {
    log.error(`视频号修改失败: ${error instanceof Error ? error.stack : String(error)}`);
    return {
      ok: false,
      message: `视频号修改异常：${error instanceof Error ? error.message : String(error)}`,
      result: { stage: "exception" },
      kind: "platform",
    };
  } finally {
    await closeChannelsWindow(handle);
  }
}

/** 登录态巡检：用隐藏窗口打开发布页，被重定向到登录即视为失效。 */
export async function verifyChannelsLogin(
  session: Record<string, unknown>,
  proxy = ""
): Promise<{ ok: boolean; message: string; nickname?: string }> {
  const cookies = cookiesOf(session);
  if (!cookies.length) return { ok: false, message: "视频号登录态不存在，请重新扫码登录" };
  const storedPartition = String(session.partition || "");
  const ownedPartition = !storedPartition.startsWith("persist:");
  const partition = ownedPartition
    ? `channels-check-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
    : storedPartition;
  let win: BrowserWindow | null = new BrowserWindow({
    show: false,
    width: 1280,
    height: 900,
    webPreferences: {
      partition,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  try {
    if (proxy) {
      try {
        await win.webContents.session.setProxy({
          proxyRules: proxy.includes("://") ? proxy : `http://${proxy}`,
        });
      } catch {
        /* 代理失败不阻断检查 */
      }
    }
    if (ownedPartition) await seedCookies(win, cookies);
    await win.loadURL(CREATE_URL).catch((error) => {
      log.warn(`视频号发布页导航中断（可忽略）: ${String(error)}`);
    });
    await sleep(2000);
    const url = win.webContents.getURL();
    const text = await pageText(win);
    if (/login|passport/.test(url) || LOGIN_HINT.test(text)) {
      return { ok: false, message: "视频号登录态已失效，请重新扫码登录" };
    }
    const nickname = String(
      (await execPage(
        win,
        `(() => {
          const el = document.querySelector('[class*="nickname"], [class*="account-name"]');
          return el && el.textContent ? el.textContent.trim().slice(0, 40) : '';
        })()`
      ).catch(() => "")) || ""
    );
    return { ok: true, message: "登录态正常", nickname: nickname || undefined };
  } catch (error) {
    return {
      ok: false,
      message: `视频号登录态检查失败：${error instanceof Error ? error.message : String(error)}`,
    };
  } finally {
    if (win && !win.isDestroyed()) {
      try {
        win.destroy();
      } catch {
        /* 忽略 */
      }
      win = null;
    }
    if (ownedPartition) {
      try {
        const { session: electronSession } = require("electron") as typeof import("electron");
        void electronSession.fromPartition(partition).clearStorageData().catch(() => undefined);
      } catch {
        /* 忽略 */
      }
    }
  }
}
