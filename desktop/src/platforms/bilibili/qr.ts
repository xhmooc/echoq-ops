/**
 * 哔哩哔哩扫码登录（Electron 版）。
 *
 * 隐藏窗口打开 passport.bilibili.com，从 DOM 截取二维码返回给前端；
 * 轮询分区 Cookie，拿到 SESSDATA 后调用 nav 读取昵称，再把 Cookie 交给
 * 账号体系保存。若二维码截取失败，则退化为可手动打开的验证窗口。
 */
import { BrowserWindow, session as electronSession } from "electron";
import { log } from "../../core/log";
import { captureQr, collectCookies, execPage, wait, type CookieLike } from "../qrCapture";
import { nav } from "./api";

const QR_TTL_MS = 300 * 1000;
const LOGIN_URL = "https://passport.bilibili.com/login";
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export class BiliQrSession {
  readonly id: string;
  readonly platform = "bilibili";
  readonly createdAt = Date.now();

  status: "starting" | "waiting" | "confirmed" | "expired" | "failed" = "starting";
  message = "正在打开哔哩哔哩登录页";
  nickname = "";
  userId = "";
  avatar = "";
  qrDataUrl = "";
  cookieHeader = "";
  cookies: CookieLike[] = [];

  private timer: NodeJS.Timeout | null = null;
  private polling = false;
  private closed = false;
  private completing = false;
  private visible = false;
  private win: BrowserWindow | null = null;
  private readonly partition: string;
  private readonly proxy: string;

  constructor(proxy = "") {
    this.id = `bili${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    this.partition = `bili-login-${this.id}`;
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
        width: 520,
        height: 760,
        show: false,
        title: "哔哩哔哩 · 扫码登录",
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
      // 登录页常有服务端/前端重定向，loadURL 会抛 ERR_ABORTED(-3)，并不代表失败。
      const trigger = () => void this.pollOnce();
      this.win.webContents.on("did-navigate", trigger);
      this.win.webContents.on("did-frame-navigate", trigger);
      this.win.webContents.session.cookies.on(
        "changed",
        (_event: Electron.Event, cookie: Electron.Cookie) => {
          if (/^(SESSDATA|bili_jct|DedeUserID)$/i.test(String(cookie.name || ""))) trigger();
        }
      );
      await this.win.loadURL(LOGIN_URL).catch((error) => {
        log.warn(`哔哩哔哩登录页导航中断（可忽略）: ${String(error)}`);
      });
      await wait(1500);
      this.qrDataUrl = await captureQr(this.win, 25_000);
      this.status = "waiting";
      this.message = this.qrDataUrl
        ? "请用哔哩哔哩 App 扫码登录"
        : "未能自动截取二维码，请点击「打开验证窗口」完成扫码";
      this.startTimer();
      return this.payload();
    } catch (error) {
      this.status = "failed";
      this.message = `打开哔哩哔哩登录页失败：${error instanceof Error ? error.message : String(error)}`;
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
      platform: "bilibili",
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
      notice: needWindow ? "请在打开的验证窗口里扫码登录哔哩哔哩" : "",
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
    this.timer = setInterval(() => void this.pollOnce(), 800);
  }

  private stopTimer(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private async pollOnce(): Promise<void> {
    if (this.polling || this.closed || this.completing) return;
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
      log.warn(`哔哩哔哩登录状态检查失败: ${String(error)}`);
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
    const { cookies, cookieHeader } = await collectCookies(win, /bilibili\.com/i);
    const hasSession = /(?:^|;\s*)SESSDATA=/.test(cookieHeader);
    if (!hasSession) {
      const body = String((await execPage(win, "(document.body && document.body.innerText) || ''").catch(() => "")) || "");
      if (/二维码已失效|二维码已过期/.test(body)) {
        this.status = "expired";
        this.message = "二维码已失效，请重新生成";
        this.closeBrowser();
        return;
      }
      if (/扫描成功|请在手机上确认/.test(body)) {
        this.status = "waiting";
        this.message = "已扫码，请在手机上确认";
        return;
      }
      this.status = "waiting";
      this.message = this.qrDataUrl
        ? "请用哔哩哔哩 App 扫码登录"
        : "请在打开的验证窗口里扫码登录哔哩哔哩";
      return;
    }

    // 两种校验并行发出，确认登录态更快；两者都通过才入库。
    const [sessionProfile, headerProfile] = await Promise.all([
      this.sessionNav(win),
      nav(cookieHeader, this.proxy),
    ]);
    if (!sessionProfile.ok || !headerProfile.ok) {
      this.status = "waiting";
      this.message = "已登录，正在同步登录态…";
      return;
    }

    this.completing = true;
    try {
      this.cookies = cookies;
      this.cookieHeader = cookieHeader;
      this.nickname = headerProfile.nickname || sessionProfile.nickname || "哔哩哔哩账号";
      this.userId = headerProfile.user_id || sessionProfile.userId || "";
      this.avatar = headerProfile.avatar || sessionProfile.avatar || "";
      this.status = "confirmed";
      this.message = `登录成功：${this.nickname}`;
      this.stopTimer();
      this.closeBrowser();
    } finally {
      this.completing = false;
    }
  }

  /** 用登录窗口所在分区的 Cookie 直接请求 nav，最贴近浏览器真实登录态。 */
  private async sessionNav(win: BrowserWindow): Promise<{
    ok: boolean;
    message: string;
    nickname?: string;
    userId?: string;
    avatar?: string;
  }> {
    try {
      const response = await win.webContents.session.fetch(
        "https://api.bilibili.com/x/web-interface/nav",
        {
          method: "GET",
          headers: { "user-agent": UA, referer: "https://www.bilibili.com/" },
        }
      );
      const text = await response.text();
      const json = JSON.parse(text) as { code?: number; data?: Record<string, unknown> };
      const data = json?.data || {};
      if (Number(json?.code ?? -1) !== 0 || data.isLogin !== true) {
        return { ok: false, message: "哔哩哔哩登录态已失效，请重新扫码登录" };
      }
      return {
        ok: true,
        message: "登录态正常",
        nickname: String(data.uname || ""),
        userId: String(data.mid || ""),
        avatar: String(data.face || ""),
      };
    } catch (error) {
      return {
        ok: false,
        message: `哔哩哔哩登录态检查失败：${error instanceof Error ? error.message : String(error)}`,
      };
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
    electronSession.fromPartition(this.partition).clearStorageData().catch(() => undefined);
  }
}

export class BiliQrRegistry {
  private sessions = new Map<string, BiliQrSession>();

  async start(proxy = ""): Promise<Record<string, unknown>> {
    this.cleanup();
    const session = new BiliQrSession(proxy);
    this.sessions.set(session.id, session);
    const payload = await session.start();
    return { session_id: session.id, qr: String(payload.qr || ""), platform: "bilibili", ...payload };
  }

  get(id: string): BiliQrSession {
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
