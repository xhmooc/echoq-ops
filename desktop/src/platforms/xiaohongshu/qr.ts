/**
 * 小红书扫码登录（Electron 版）。
 *
 * 打开 www.xiaohongshu.com/login，优先从页面 DOM 取二维码原图，取不到时截取
 * 二维码区域或整页；扫码确认后读取 web_session Cookie 与首页用户信息，返回
 * 昵称、小红书号、头像。整体结构与公众号 / 抖音扫码会话保持一致。
 */
import { randomBytes } from "node:crypto";
import { BrowserWindow, session as electronSession } from "electron";
import { log } from "../../core/log";
import { parseCookie } from "./session";
import { pcUserMe } from "./api";

const LOGIN_URL = "https://www.xiaohongshu.com/login";
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const QR_TTL_MS = 300 * 1000;

type SessionStatus = "starting" | "waiting" | "confirmed" | "expired" | "error";

export interface XhsQrProfile {
  nickname?: string;
  red_id?: string;
  user_id?: string;
  avatar?: string;
}

const QR_SCRIPT = `(async () => {
  const looksLikeQr = (url) => new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        if (img.naturalWidth < 120 || img.naturalHeight < 120) return resolve(false);
        if (Math.abs(img.naturalWidth - img.naturalHeight) > 8) return resolve(false);
        const size = 160;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, size, size);
        const data = ctx.getImageData(0, 0, size, size).data;
        let dark = 0;
        for (let i = 0; i < data.length; i += 4) {
          if (data[i] < 110 && data[i + 1] < 110 && data[i + 2] < 110) dark += 1;
        }
        resolve(dark / (size * size) > 0.18 && dark / (size * size) < 0.75);
      } catch (error) {
        resolve(false);
      }
    };
    img.onerror = () => resolve(false);
    img.src = url;
  });
  const candidates = [];
  const selectors = [
    'img.qrcode-img', 'div.qrcode img', 'div[class*="qrcode"] img',
    'img[src^="data:image"]'
  ];
  for (const selector of selectors) {
    const el = document.querySelector(selector);
    if (!el) continue;
    if (el.tagName === 'IMG' && el.src) candidates.push(el.src);
    const background = getComputedStyle(el).backgroundImage || '';
    const match = /url\\(["']?(data:image[^"')]+)/.exec(background);
    if (match) candidates.push(match[1]);
  }
  for (const canvas of Array.from(document.querySelectorAll('canvas'))) {
    if (canvas.width < 120 || Math.abs(canvas.width - canvas.height) > 8) continue;
    try {
      candidates.push(canvas.toDataURL('image/png'));
    } catch (error) {
      /* 跨域画布读不到，继续找 */
    }
  }
  for (const url of candidates) {
    if (await looksLikeQr(url)) return url;
  }
  return '';
})()`;

const PAGE_STATE_SCRIPT = `(() => {
  const text = (document.body && document.body.innerText ? document.body.innerText : '').slice(0, 4000);
  const unwrap = (value) => {
    if (!value || typeof value !== 'object') return {};
    for (const key of ['_value', '_rawValue', 'value']) {
      const inner = value[key];
      if (inner && typeof inner === 'object') return inner;
    }
    return value;
  };
  const pick = (source, keys) => {
    if (!source || typeof source !== 'object') return '';
    for (const key of keys) {
      const value = source[key];
      if (typeof value === 'string' && value) return value;
    }
    return '';
  };
  const state = window.__INITIAL_STATE__ || {};
  const userNode = unwrap(state.user);
  const info = unwrap(userNode.userInfo || userNode.loginUser || {});
  // 游客态不能当成已登录，否则会把游客 Cookie 存成账号。
  const guest = info.guest === true || userNode.guest === true;
  // 安全验证弹窗可能嵌在跨域 iframe 里，主文档 innerText 读不到，只能看 iframe 地址。
  const captcha = Array.from(document.querySelectorAll('iframe')).some((frame) =>
    /captcha|verify|geetest|secsdk|challenge/i.test(frame.getAttribute('src') || '')
  );
  return {
    url: location.href,
    text,
    captcha,
    profile: guest ? {} : {
      nickname: pick(info, ['nickname', 'nickName', 'name']),
      red_id: pick(info, ['redId', 'red_id', 'redIdStr']),
      user_id: pick(info, ['userId', 'user_id', 'id']),
      avatar: pick(info, ['image', 'avatar', 'images', 'imageb', 'headImg', 'head_img'])
    }
  };
})()`;

function sessionId(): string {
  return `xhs${Date.now().toString(36)}${randomBytes(4).toString("hex")}`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** 登录页出现这些词时说明扫码后还需要人工完成平台验证。 */
const VERIFY_WORDS = [
  "安全验证",
  "身份验证",
  "短信验证",
  "手机验证",
  "滑动验证",
  "拖动滑块",
  "请完成验证",
  "完成验证",
  "请验证身份",
];

interface PageState {
  url: string;
  text: string;
  captcha: boolean;
  profile: XhsQrProfile;
}

function extractWebSession(cookie: string): string {
  const match = /(?:^|;\s*)web_session=([^;]*)/.exec(cookie || "");
  return match ? match[1] : "";
}

async function cookieHeader(win: BrowserWindow): Promise<string> {
  if (!win || win.isDestroyed()) return "";
  const cookies = await win.webContents.session.cookies.get({});
  return cookies
    .filter((item) => /xiaohongshu\.com$/i.test(String(item.domain || "").replace(/^\./, "")))
    .map((item) => `${item.name}=${item.value}`)
    .join("; ");
}

export class XhsQrSession {
  readonly id: string;
  readonly createdAt = Date.now();
  private readonly partition: string;
  private readonly proxy: string;
  private win: BrowserWindow | null = null;
  private status: SessionStatus = "starting";
  private message = "正在准备扫码环境";
  private qr = "";
  private profile: XhsQrProfile = {};
  private cookie = "";
  private closed = false;
  /** 打开登录页时小红书会下发游客 web_session，必须和它区分开才触发确认。 */
  private initialSession = "";
  /** 页面进入安全验证等需要人工操作的步骤时置为 true，前端据此显示「打开验证窗口」。 */
  private needWindow = false;
  private lastVerifyAt = 0;
  private lastVerifyError = "";
  private lastLoggedMessage = "";
  private windowShown = false;

  constructor(id: string, proxy = "") {
    this.id = id;
    this.proxy = proxy;
    this.partition = `xhs-login-${id}`;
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
        height: 720,
        show: false,
        title: "小红书 · 扫码登录",
        autoHideMenuBar: true,
        backgroundColor: "#ffffff",
        webPreferences: {
          partition: this.partition,
          contextIsolation: true,
          nodeIntegration: false,
          backgroundThrottling: false,
        },
      });
      this.win.removeMenu();
      this.win.on("closed", () => {
        this.win = null;
        if (!this.closed && this.status !== "confirmed") {
          this.status = "error";
          this.message = "扫码窗口已关闭，请重新发起扫码";
        }
      });
      await this.win.loadURL(LOGIN_URL);
      this.initialSession = extractWebSession(await cookieHeader(this.win));
      this.status = "waiting";
      this.message = "请用小红书 App 扫码登录";
      // 登录页原生二维码约 1~3 秒渲染完成，等拿到有效二维码再返回，
      // 避免前端先显示占位图/图标，之后又不会刷新图片。
      await this.waitQr(15_000);
      void this.pollLoop();
      return this.payload();
    } catch (error) {
      this.status = "error";
      this.message = `打开小红书登录页失败：${error instanceof Error ? error.message : String(error)}`;
      log.error(`小红书扫码启动失败: ${this.message}`);
      return this.payload();
    }
  }

  payload(): Record<string, unknown> {
    return {
      status: this.status,
      message: this.message,
      qr: this.qr,
      session_id: this.id,
      platform: "xiaohongshu",
      deadline: Math.trunc((this.createdAt + QR_TTL_MS) / 1000),
      requires_window: this.status === "waiting" && (this.needWindow || !this.qr),
      window_open: Boolean(this.windowShown && this.win && !this.win.isDestroyed()),
      ...this.profile,
    };
  }

  accountPayload(): Record<string, unknown> {
    return {
      cookie_header: this.cookie,
      user_agent: UA,
      ...this.profile,
    };
  }

  openWindow(): Record<string, unknown> {
    if (!this.win || this.win.isDestroyed()) {
      return { ok: false, message: "扫码窗口已关闭，请重新生成二维码" };
    }
    this.win.show();
    this.win.focus();
    this.windowShown = true;
    this.needWindow = false;
    return { ok: true, message: "已打开扫码窗口" };
  }

  close(): void {
    this.closed = true;
    if (this.win && !this.win.isDestroyed()) {
      try {
        this.win.destroy();
      } catch {
        /* 已销毁时忽略 */
      }
    }
    this.win = null;
  }

  /** 等到页面渲染出真实二维码再返回；只认 DOM 原图，不截整页/图标。 */
  private async waitQr(timeoutMs: number): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline && !this.closed) {
      if (await this.captureQr()) return;
      await new Promise((resolve) => setTimeout(resolve, 600));
    }
    log.warn("小红书登录页未截取到二维码，改为让用户直接扫登录窗口");
  }

  /** 从 DOM 读取经过二维码特征校验的原图，返回是否取到。 */
  private async captureQr(): Promise<boolean> {
    if (!this.win || this.win.isDestroyed()) return false;
    try {
      const data = await this.win.webContents.executeJavaScript(QR_SCRIPT, true);
      if (typeof data === "string" && data.startsWith("data:image")) {
        this.qr = data;
        return true;
      }
    } catch (error) {
      log.warn(`小红书二维码读取失败: ${String(error)}`);
    }
    return false;
  }

  /**
   * 轮询登录窗口状态。
   *
   * 不能只依赖 web_session 发生变化：实测扫码确认后页面会先跳到首页，部分环境
   * 下 web_session 不轮换，或签名接口请求失败，旧逻辑就会永远停在「请扫码」。
   * 这里同时看页面文案（已扫码 / 安全验证）、页面 URL 和页面里的账号信息，
   * 任意一条成立都能推进登录，并把失败原因写回给前端。
   */
  private async pollLoop(): Promise<void> {
    while (!this.closed && Date.now() - this.createdAt < QR_TTL_MS) {
      if (this.status === "confirmed" || this.status === "error") return;
      await sleep(1500);
      if (this.closed || !this.win || this.win.isDestroyed()) return;
      try {
        const state = await this.readPageState();
        if (!state) continue;

        if (/二维码已失效|二维码已过期|二维码失效/.test(state.text)) {
          this.status = "expired";
          this.message = "二维码已过期，请重新生成";
          return;
        }

        const verifyWord = VERIFY_WORDS.find((word) => state.text.includes(word));
        if (verifyWord || state.captcha) {
          this.needWindow = true;
          const step = verifyWord || "安全验证";
          this.setMessage(
            this.windowShown
              ? `请在登录窗口完成${step}，完成后会自动继续`
              : `小红书要求完成${step}，请点击「打开验证窗口」完成`
          );
          continue;
        }

        const cookie = await cookieHeader(this.win);
        const current = extractWebSession(cookie);
        const leftLogin = !/\/login/i.test(state.url);
        const changed = Boolean(current && current !== this.initialSession);
        const pageProfile = this.normalizeProfile(state.profile);

        // 页面里已经出现登录账号信息，说明平台自己认账了，直接完成。
        if (pageProfile) {
          if (current) {
            /* 页面里的账号信息经常没有头像或用户 ID，先补一次接口资料再保存账号。 */
            const verified =
              pageProfile.avatar && pageProfile.user_id ? null : await this.verifyLogin(cookie);
            this.complete(cookie, {
              nickname: (verified && verified.nickname) || pageProfile.nickname,
              red_id: (verified && verified.red_id) || pageProfile.red_id,
              user_id: (verified && verified.user_id) || pageProfile.user_id,
              avatar: (verified && verified.avatar) || pageProfile.avatar,
            });
            return;
          }
          this.setMessage("已登录，但还没读到小红书 Cookie，正在重试");
        }

        if (current && (changed || leftLogin)) {
          // 兜底校验：接口确认不是游客时补全昵称/头像；接口失败也不阻断保存，
          // 因为页面登录态已经存在，发布阶段会再校验一次。
          if (Date.now() - this.lastVerifyAt >= 4000) {
            this.lastVerifyAt = Date.now();
            const verified = await this.verifyLogin(cookie);
            if (verified) {
              this.complete(cookie, verified);
              return;
            }
            this.setMessage(
              `已扫码，正在确认登录态${this.lastVerifyError ? `（${this.lastVerifyError}）` : ""}`
            );
          }
        } else if (/扫描成功|请在手机上确认|已扫码/.test(state.text)) {
          this.setMessage("已扫码，请在手机上确认");
        }

        if (!this.qr || /\/login/i.test(state.url)) {
          await this.captureQr();
        }
      } catch (error) {
        log.warn(`小红书扫码轮询失败: ${String(error)}`);
      }
    }
    if (!this.closed && this.status !== "confirmed") {
      this.status = "expired";
      this.message = "二维码已过期，请重新生成";
    }
  }

  /** 只在文案变化时写日志，避免每 1.5 秒刷屏。 */
  private setMessage(message: string): void {
    this.message = message;
    if (message !== this.lastLoggedMessage) {
      this.lastLoggedMessage = message;
      log.info(`小红书扫码: ${message}`);
    }
  }

  private async readPageState(): Promise<PageState | null> {
    if (!this.win || this.win.isDestroyed()) return null;
    try {
      const result = (await this.win.webContents.executeJavaScript(
        PAGE_STATE_SCRIPT,
        true
      )) as {
        url?: string;
        text?: string;
        captcha?: boolean;
        profile?: XhsQrProfile;
      };
      return {
        url: String(result?.url || ""),
        text: String(result?.text || ""),
        captcha: Boolean(result?.captcha),
        profile: result?.profile || {},
      };
    } catch (error) {
      log.warn(`小红书登录页状态读取失败: ${String(error)}`);
      return null;
    }
  }

  private normalizeProfile(raw: XhsQrProfile | undefined): XhsQrProfile | null {
    const nickname = String(raw?.nickname || "").trim();
    const redId = String(raw?.red_id || "").trim();
    const userId = String(raw?.user_id || "").trim();
    if (!nickname && !redId && !userId) return null;
    return {
      nickname,
      red_id: redId,
      user_id: userId,
      avatar: String(raw?.avatar || ""),
    };
  }

  private complete(cookie: string, profile: XhsQrProfile): void {
    this.cookie = cookie;
    this.profile = profile;
    this.needWindow = false;
    this.status = "confirmed";
    this.message = `扫码成功${profile.nickname ? `：${profile.nickname}` : ""}`;
    log.info(`小红书扫码登录成功: ${profile.nickname || profile.red_id || profile.user_id}`);
  }

  /** 接口校验；失败时把原因写入 lastVerifyError，供前端展示。 */
  private async verifyLogin(cookie: string): Promise<XhsQrProfile | null> {
    try {
      const result = await pcUserMe(parseCookie(cookie), this.proxy);
      const payload = (result.payload || {}) as { data?: Record<string, unknown>; msg?: string };
      const data = payload.data || {};
      if (!result.success) {
        this.lastVerifyError = result.message || `接口返回 HTTP ${result.status}`;
        return null;
      }
      if (data.guest) {
        this.lastVerifyError = "平台仍返回游客身份，可能还在安全验证中";
        return null;
      }
      if (!(data.user_id || data.red_id)) {
        this.lastVerifyError = "平台返回的账号信息不完整";
        return null;
      }
      const profile: XhsQrProfile = {
        nickname: String(data.nickname || ""),
        red_id: String(data.red_id || ""),
        user_id: String(data.user_id || ""),
        avatar: String(
          data.avatar || data.image || data.images || data.imageb || data.head_img || ""
        ),
      };
      this.lastVerifyError = "";
      return profile;
    } catch (error) {
      this.lastVerifyError = error instanceof Error ? error.message : String(error);
      log.warn(`小红书扫码确认校验失败: ${this.lastVerifyError}`);
      return null;
    }
  }
}

export class XhsQrRegistry {
  private sessions = new Map<string, XhsQrSession>();

  async start(proxy = ""): Promise<Record<string, unknown>> {
    const session = new XhsQrSession(sessionId(), proxy);
    this.sessions.set(session.id, session);
    const payload = await session.start();
    return payload;
  }

  get(id: string): XhsQrSession {
    const session = this.sessions.get(id);
    if (!session) throw new Error("扫码会话不存在或已过期，请重新生成二维码");
    return session;
  }

  poll(id: string): Record<string, unknown> {
    return this.get(id).payload();
  }

  drop(id: string): void {
    const session = this.sessions.get(id);
    if (!session) return;
    session.close();
    this.sessions.delete(id);
  }
}
