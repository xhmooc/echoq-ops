/**
 * 扫码登录通用采集工具：隐藏 BrowserWindow 打开登录页，从 DOM 里收集候选
 * 图片，再用像素特征校验是否真的是二维码（黑/白占比高、接近纯灰度），
 * 避免把登录页的占位图/吉祥物当成二维码。
 *
 * 公众号、抖音、小红书已用同一套思路跑通；B站/视频号复用它。
 */
import { nativeImage, type BrowserWindow } from "electron";
import { log } from "../core/log";

export interface CookieLike {
  name?: string;
  value?: string;
  domain?: string;
  path?: string;
  secure?: boolean;
  httpOnly?: boolean;
  sameSite?: string;
  expirationDate?: number;
}

export function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** 收集页面里所有可能承载二维码的图片地址（canvas 转 data URL，其它取 src）。 */
const QR_CANDIDATES_SCRIPT = `(() => {
  const out = [];
  const push = (src) => {
    if (!src) return;
    const value = String(src);
    if (value.startsWith('data:') && value.length < 100) return;
    if (value.length < 16) return;
    if (out.indexOf(value) === -1) out.push(value);
  };
  for (const el of document.querySelectorAll('canvas')) {
    if (el.width >= 100 && el.height >= 100) {
      try { push(el.toDataURL('image/png')); } catch (e) {}
    }
  }
  for (const el of document.querySelectorAll('img')) {
    if (el.naturalWidth >= 100 && el.naturalHeight >= 100) push(el.src);
  }
  return out.slice(0, 24);
})()`;

/** 有些登录页默认不是扫码 tab，找不到二维码时点一下「扫码登录」。 */
const CLICK_SCAN_TAB = `(() => {
  const nodes = Array.from(document.querySelectorAll('div, span, button, a'));
  const target = nodes.find((el) => (el.textContent || '').trim() === '扫码登录');
  if (target) { target.click(); return true; }
  return false;
})()`;

export async function execPage(win: BrowserWindow, script: string): Promise<unknown> {
  if (!win || win.isDestroyed()) return "";
  return win.webContents.executeJavaScript(script, true);
}

/**
 * 判断一张图片是否像二维码：接近方图、黑/白像素占比高、且绝大多数字素是灰度。
 * 登录页的吉祥物/占位图是彩色图，会被这里过滤掉。
 */
function isQrImage(image: Electron.NativeImage): boolean {
  if (image.isEmpty()) return false;
  const { width, height } = image.getSize();
  if (width < 100 || height < 100) return false;
  const ratio = width / height;
  if (ratio < 0.7 || ratio > 1.4) return false;
  const bitmap = image.toBitmap();
  const step = width * height > 40_000 ? 8 : 4;
  let black = 0;
  let white = 0;
  let gray = 0;
  let total = 0;
  for (let index = 0; index + 3 < bitmap.length; index += step) {
    const blue = bitmap[index];
    const green = bitmap[index + 1];
    const red = bitmap[index + 2];
    const alpha = bitmap[index + 3];
    if (alpha < 20) continue;
    total += 1;
    const lum = 0.299 * red + 0.587 * green + 0.114 * blue;
    if (lum < 64) black += 1;
    if (lum > 192) white += 1;
    if (Math.max(red, green, blue) - Math.min(red, green, blue) < 24) gray += 1;
  }
  if (!total) return false;
  const blackRatio = black / total;
  const whiteRatio = white / total;
  const grayRatio = gray / total;
  return (
    blackRatio > 0.15 &&
    blackRatio < 0.8 &&
    whiteRatio > 0.15 &&
    whiteRatio < 0.8 &&
    grayRatio > 0.8
  );
}

/** 把候选地址读成图片二进制；http 图片走登录窗口所在分区，避免跨域/防盗链。 */
async function loadImageBuffer(win: BrowserWindow, src: string): Promise<Buffer | null> {
  if (!win || win.isDestroyed() || !src) return null;
  if (src.startsWith("data:")) {
    const comma = src.indexOf(",");
    if (comma < 0) return null;
    try {
      return Buffer.from(src.slice(comma + 1), "base64");
    } catch {
      return null;
    }
  }
  if (!/^https?:/i.test(src)) return null;
  try {
    const response = await win.webContents.session.fetch(src, { cache: "no-store" });
    if (!response.ok) return null;
    return Buffer.from(await response.arrayBuffer());
  } catch (error) {
    log.warn(`二维码下载失败: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

/** 先查主文档，再查二维码 iframe（视频号二维码在 open.weixin.qq.com 的 iframe 里）。 */
async function collectQrCandidates(win: BrowserWindow): Promise<string[]> {
  if (!win || win.isDestroyed()) return [];
  const result: string[] = [];
  const main = (await execPage(win, QR_CANDIDATES_SCRIPT).catch(() => [])) as unknown;
  if (Array.isArray(main)) result.push(...main.map((item) => String(item)));
  let frames: Electron.WebFrameMain[] = [];
  try {
    frames = win.webContents.mainFrame.frames || [];
  } catch {
    frames = [];
  }
  for (const frame of frames) {
    if (!/qrconnect|open\.weixin\.qq\.com|qrcode/i.test(frame.url || "")) continue;
    const list = (await frame.executeJavaScript(QR_CANDIDATES_SCRIPT, true).catch(() => [])) as unknown;
    if (Array.isArray(list)) result.push(...list.map((item) => String(item)));
  }
  return [...new Set(result)].slice(0, 24);
}

/**
 * 轮询截取二维码，最多 timeoutMs。每个候选都先做二维码特征校验，
 * 只有真正像二维码的图片才会返回，登录页占位图会被跳过。
 */
export async function captureQr(win: BrowserWindow, timeoutMs = 30_000): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  let tries = 0;
  while (Date.now() < deadline) {
    if (!win || win.isDestroyed()) return "";
    const candidates = await collectQrCandidates(win);
    for (const src of candidates) {
      const buffer = await loadImageBuffer(win, src);
      if (!buffer || buffer.length < 500) continue;
      const image = nativeImage.createFromBuffer(buffer);
      if (!isQrImage(image)) continue;
      return `data:image/png;base64,${image.toPNG().toString("base64")}`;
    }
    tries += 1;
    if (tries % 3 === 0) await execPage(win, CLICK_SCAN_TAB).catch(() => false);
    await wait(700);
  }
  return "";
}

/**
 * 汇总 Cookie 请求头：跳过空值和已过期项，同名 Cookie 优先根域（.bilibili.com）
 * 且过期时间更晚的一条，避免拼进 passport 子域上的旧值导致登录态校验失败。
 */
export function cookieHeaderFrom(cookies: CookieLike[]): string {
  const nowSec = Date.now() / 1000;
  const chosen = new Map<string, CookieLike>();
  const weight = (cookie: CookieLike): number =>
    (String(cookie.domain || "").startsWith(".") ? 2 : 1) * 1e12 +
    Number(cookie.expirationDate || 0);
  for (const cookie of cookies) {
    const name = String(cookie.name || "");
    const value = String(cookie.value ?? "");
    if (!name || !value) continue;
    if (cookie.expirationDate && cookie.expirationDate < nowSec) continue;
    const previous = chosen.get(name);
    if (!previous || weight(cookie) > weight(previous)) chosen.set(name, cookie);
  }
  return [...chosen.entries()].map(([name, cookie]) => `${name}=${cookie.value ?? ""}`).join("; ");
}

export async function collectCookies(
  win: BrowserWindow,
  domainPattern: RegExp
): Promise<{ cookies: CookieLike[]; cookieHeader: string }> {
  const all = (await win.webContents.session.cookies.get({}).catch(() => [])) as CookieLike[];
  const cookies = all.filter((item) => domainPattern.test(String(item.domain || "")));
  return { cookies, cookieHeader: cookieHeaderFrom(cookies) };
}
