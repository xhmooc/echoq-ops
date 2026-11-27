/**
 * 微信视频号扫码登录（Electron 版）。
 *
 * 隐藏窗口打开 channels.weixin.qq.com/login.html，截取登录二维码返回前端；
 * 轮询分区 Cookie，拿到 sessionid 后把整份 Cookie 交给账号体系保存。
 * 视频号没有公开 API，发布由 publish.ts 在隐藏窗口里自动化完成。
 */
import { BrowserWindow, session as electronSession } from "electron";
import { log } from "../../core/log";
import { captureQr, collectCookies, execPage, wait, type CookieLike } from "../qrCapture";

const QR_TTL_MS = 300 * 1000;
const LOGIN_URL = "https://channels.weixin.qq.com/login.html";
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

/** 从视频号后台页面读取昵称与头像，选择器找不到时退回页面文本/方形小图。 */
const PROFILE_SCRIPT = `(() => {
  const text = (selectors) => {
    for (const selector of selectors) {
      const el = document.querySelector(selector);
      const value = el && el.textContent ? el.textContent.trim() : '';
      if (value && value.length <= 40) return value;
    }
    const body = document.body ? document.body.innerText : '';
    const match = /(?:昵称|名称|视频号)[：:]\\s*([^\\s，,]{1,40})/.exec(body);
    return match ? match[1] : '';
  };
  const image = (selectors) => {
    for (const selector of selectors) {
      const el = document.querySelector(selector);
      if (!el) continue;
      const img = el.tagName === 'IMG' ? el : el.querySelector('img');
      if (img && img.src) return img.src;
    }
    for (const img of document.querySelectorAll('img')) {
      const w = img.clientWidth || img.naturalWidth;
      const h = img.clientHeight || img.naturalHeight;
      if (w >= 32 && w <= 96 && Math.abs(w - h) <= 4 && img.src && !img.src.startsWith('data:')) {
        return img.src;
      }
    }
    return '';
  };
  return JSON.stringify({
    nickname: text([
      '[class*="nickname"]', '[class*="nick_name"]', '[class*="finder-name"]',
      '[class*="account-name"]', '[class*="accountName"]', '.finder-nickname',
      '[class*="user-name"]', '[class*="userName"]'
    ]),
    avatar: image([
      'img[class*="avatar"]', 'img[class*="headimg"]', 'img[class*="headImg"]',
      '[class*="avatar"] img', '[class*="head"] img'
    ]),
  });
})()`;

export class ChannelsQrSession {
  readonly id: string;
  readonly platform = "wechat_channels";
  readonly createdAt = Date.now();

  status: "starting" | "waiting" | "confirmed" | "expired" | "failed" = "starting";
  message = "正在打开视频号助手登录页";
  nickname = "";
  userId = "";
  avatar = "";
  qrDataUrl = "";
  cookieHeader = "";
  cookies: CookieLike[] = [];

  private timer: NodeJS.Timeout | null = null;
  private polling = false;
  private closed = false;
  private visible = false;
  private profileAttempted = false;
  private win: BrowserWindow | null = null;
  private readonly partition: string;
  private readonly proxy: string;

  constructor(proxy = "") {
    this.id = `ch${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    // 用持久分区：视频号登录态除 Cookie 外还可能落在 localStorage，发布时复用同一分区最稳。
    this.partition = `persist:channels-login-${this.id}`;
    this.proxy = proxy;
  }

  async start(): Promise<Record<string, unknown>> {
    try {
      const ses = electronSession.fromPartition(this.partition, { cache: false });
      ses.setUserAgent(UA);
      if (this.proxy) {
        const value = this.proxy.includes("://") ? this.proxy : `http://${this.proxy}`;
        await ses.setProxy({ proxyRules: value });
      }
      this.win = new BrowserWindow({
        width: 560,
        height: 780,
        show: false,
        title: "微信视频号 · 扫码登录",
        autoHideMenuBar: true,
        webPreferences: {
          partition: this.partition,
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
          backgroundThrottling: false,
        },
      });
      this.win.removeMenu();
      this.win.on("closed", () => {
        this.win = null;
        if (!this.closed && this.status !== "confirmed") {
          this.closed = true;
          this.status = "failed";
          this.message = "登录窗口已关闭，请重新发起扫码";
          this.stopTimer();
        }
      });
      // 视频号登录页会先 302 到 /login.html，loadURL 常抛 ERR_ABORTED(-3)，可忽略。
      const trigger = () => void this.pollOnce();
      this.win.webContents.on("did-navigate", trigger);
      this.win.webContents.on("did-frame-navigate", trigger);
      this.win.webContents.session.cookies.on(
        "changed",
        (_event: Electron.Event, cookie: Electron.Cookie) => {
          if (/^(sessionid|wxuin|sessionid_wxuin)$/i.test(String(cookie.name || ""))) trigger();
        }
      );
      await this.win.loadURL(LOGIN_URL).catch((error) => {
        log.warn(`视频号登录页导航中断（可忽略）: ${String(error)}`);
      });
      await wait(1800);
      this.qrDataUrl = await captureQr(this.win, 25_000);
      this.status = "waiting";
      this.message = this.qrDataUrl
        ? "请用微信扫码登录视频号助手"
        : "未能自动截取二维码，请点击「打开验证窗口」完成扫码";
      this.startTimer();
      return this.payload();
    } catch (error) {
      this.status = "failed";
      this.message = `打开视频号助手失败：${error instanceof Error ? error.message : String(error)}`;
      this.stopTimer();
      this.closeBrowser();
      return this.payload();
    }
  }

  poll(): Record<string, unknown> {
    return this.payload();
  }

  openWindow(): Record<string, unknown> {
    if (!this.win || this.win.isDestroyed()) throw new Error("登录窗口已关闭，请重新发起扫码");
    this.visible = true;
    this.win.show();
    this.win.moveTop();
    this.win.focus();
    return this.payload();
  }

  accountPayload(): Record<string, unknown> & { cookie_header: string } {
    return {
      cookie_header: this.cookieHeader,
      cookies: this.cookies,
      partition: this.partition,
      nickname: this.nickname,
      red_id: this.userId,
      user_id: this.userId,
      avatar: this.avatar,
    };
  }

  close(): void {
    this.closeBrowser();
  }

  payload(): Record<string, unknown> {
    const windowOpen = this.visible && Boolean(this.win && !this.win.isDestroyed());
    const needWindow = !this.visible && !this.qrDataUrl && this.status === "waiting";
    return {
      platform: "wechat_channels",
      sid: this.id,
      session_id: this.id,
      status: this.status === "starting" ? "waiting" : this.status,
      message: this.message,
      nickname: this.nickname,
      red_id: this.userId,
      user_id: this.userId,
      avatar: this.avatar,
      requires_window: needWindow,
      window_open: windowOpen,
      notice: needWindow ? "请在打开的验证窗口里用微信扫码登录视频号助手" : "",
      deadline: windowOpen ? Math.floor((this.createdAt + QR_TTL_MS) / 1000) : 0,
      mode: this.visible ? "visible" : "headless",
      headless: !this.visible,
      browser: { engine: "electron", headless: !this.visible },
      qr_image: this.qrDataUrl,
      qr: this.qrDataUrl,
    };
  }

  private startTimer(): void {
    this.stopTimer();
    this.timer = setInterval(() => void this.pollOnce(), 1000);
  }

  private stopTimer(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private async pollOnce(): Promise<void> {
    if (this.polling || this.closed) return;
    if (this.status === "confirmed" || this.status === "expired" || this.status === "failed") {
      this.stopTimer();
      return;
    }
    if (Date.now() - this.createdAt > QR_TTL_MS) {
      this.status = "expired";
      this.message = "登录超时，请重新发起扫码";
      this.closeBrowser();
      return;
    }
    this.polling = true;
    try {
      await this.inspect();
    } catch (error) {
      log.warn(`视频号登录状态检查失败: ${String(error)}`);
    } finally {
      this.polling = false;
    }
  }

  private async inspect(): Promise<void> {
    const win = this.win;
    if (!win || win.isDestroyed()) {
      this.status = "failed";
      this.message = "登录窗口已关闭，请重新发起扫码";
      this.stopTimer();
      return;
    }
    const { cookies, cookieHeader } = await collectCookies(win, /weixin\.qq\.com/i);
    const url = win.webContents.getURL();
    let childUrls: string[] = [];
    try {
      childUrls = (win.webContents.mainFrame.frames || []).map((frame) => frame.url || "");
    } catch {
      childUrls = [];
    }
    const hasSession = /(?:^|;\s*)sessionid=/.test(cookieHeader);
    const reachedPlatform =
      /\/platform/.test(url) || childUrls.some((childUrl) => /\/platform/.test(childUrl));
    if (!hasSession && !reachedPlatform) {
      const body = String((await execPage(win, "(document.body && document.body.innerText) || ''").catch(() => "")) || "");
      if (/二维码已失效|二维码已过期|二维码失效/.test(body)) {
        this.status = "expired";
        this.message = "二维码已失效，请重新生成";
        this.closeBrowser();
        return;
      }
      this.status = "waiting";
      this.message = this.qrDataUrl
        ? "请用微信扫码登录视频号助手"
        : "请在打开的验证窗口里用微信扫码登录视频号助手";
      return;
    }
    if (!cookieHeader) {
      this.status = "waiting";
      this.message = "已登录，正在读取视频号登录态…";
      return;
    }
    this.cookies = cookies;
    this.cookieHeader = cookieHeader;
    const uin = /(?:^|;\s*)wxuin=([^;]+)/.exec(cookieHeader);
    if (uin) this.userId = uin[1];
    await this.loadProfile(win);
    if (this.closed || this.status === "failed") return;
    this.nickname = this.nickname || "微信视频号";
    // 跳转后台后可能补发 Cookie（如登录态相关字段），再采集一次保证发布可用。
    const updated = await collectCookies(win, /weixin\.qq\.com/i);
    if (updated.cookieHeader) {
      this.cookies = updated.cookies;
      this.cookieHeader = updated.cookieHeader;
    }
    this.status = "confirmed";
    this.message = `登录成功：${this.nickname}`;
    this.stopTimer();
    this.closeBrowser();
  }

  /** 登录后进入视频号后台，读取账号昵称与头像；失败不影响登录确认。 */
  private async loadProfile(win: BrowserWindow): Promise<void> {
    if (this.profileAttempted || this.closed) return;
    this.profileAttempted = true;
    this.message = "已登录，正在读取视频号资料…";
    const current = win.webContents.getURL();
    if (!/\/platform/.test(current)) {
      await Promise.race([
        win.loadURL("https://channels.weixin.qq.com/platform/home").catch((error) => {
          log.warn(`视频号后台导航中断（可忽略）: ${String(error)}`);
        }),
        wait(5000),
      ]);
      await wait(600);
    }
    for (let attempt = 0; attempt < 10; attempt += 1) {
      if (this.closed || win.isDestroyed()) return;
      const raw = String((await execPage(win, PROFILE_SCRIPT).catch(() => "")) || "");
      try {
        const parsed = JSON.parse(raw) as { nickname?: string; avatar?: string };
        if (parsed.nickname) this.nickname = parsed.nickname;
        if (parsed.avatar) this.avatar = parsed.avatar;
      } catch {
        /* 页面尚未渲染出资料，继续等 */
      }
      if (this.nickname && this.avatar) return;
      await wait(300);
    }
  }

  private closeBrowser(): void {
    if (this.closed) {
      this.stopTimer();
      return;
    }
    this.closed = true;
    this.stopTimer();
    const win = this.win;
    this.win = null;
    if (win && !win.isDestroyed()) {
      try {
        win.destroy();
      } catch {
        /* 忽略 */
      }
    }
    // 登录成功时保留分区（发布要复用登录态）；失败/超时才清理。
    if (this.status !== "confirmed") {
      electronSession.fromPartition(this.partition).clearStorageData().catch(() => undefined);
    }
  }
}

export class ChannelsQrRegistry {
  private sessions = new Map<string, ChannelsQrSession>();

  async start(proxy = ""): Promise<Record<string, unknown>> {
    this.cleanup();
    const session = new ChannelsQrSession(proxy);
    this.sessions.set(session.id, session);
    const payload = await session.start();
    return {
      session_id: session.id,
      qr: String(payload.qr || ""),
      platform: "wechat_channels",
      ...payload,
    };
  }

  get(id: string): ChannelsQrSession {
    const session = this.sessions.get(id);
    if (!session) throw new Error("扫码会话不存在或已过期，请重新发起扫码");
    return session;
  }

  poll(id: string): Record<string, unknown> {
    return this.get(id).poll();
  }

  drop(id: string): void {
    const session = this.sessions.get(id);
    session?.close();
    this.sessions.delete(id);
  }

  private cleanup(): void {
    const deadline = Date.now() - (QR_TTL_MS + 60_000);
    for (const [id, session] of this.sessions) {
      if (session.createdAt < deadline) {
        session.close();
        this.sessions.delete(id);
      }
    }
  }
}
