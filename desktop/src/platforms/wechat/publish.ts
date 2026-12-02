/**
 * 公众号发布：支持「仅存草稿」与「直接发表」两种动作。
 *
 * - action=draft：只建草稿，不占发表额度；
 * - action=publish：建草稿 → 后台编辑器 UI 发表（见 ui-publish.ts）→ 已发表列表确认。
 *
 * 发表默认 notify=false：只发布、不群发通知，平台不会要求微信扫码。
 * 只有调用方显式传 notify=true 才会打开「群发通知」；此时平台要求扫码的，
 * 会通过 onWaitingVerification 上报并保持窗口，由人工扫码后继续。
 * 提交后拿不到明确结果的（超时、扫码未完成），一律返回 `kind:"network"` +
 * `submitted:"unknown"`，由发布队列转成「待确认」，绝不自动重试。
 */
import fs from "node:fs";
import path from "node:path";
import { ASSETS_DIR, DATA_DIR, DESIGN_DIR, UPLOAD_DIR } from "../../core/config";
import { log } from "../../core/log";
import {
  PlatformFailure,
  WeChatClient,
  isLoginExpiredPage,
  responseJson,
  type WxResponse,
} from "./client";
import { avatarFromHtml, findField, parseAccount } from "./parser";
import { captureTextEvidence } from "../../services/evidence";
import { detectCapability, type WechatCapability } from "./capability";
import { publishViaEditor } from "./ui-publish";

const COVER_MAX_BYTES = 10 * 1024 * 1024;
const IMAGE_SUFFIXES = new Set([".jpg", ".jpeg", ".png"]);

export interface PublishPayload {
  title?: string;
  desc?: string;
  body_html?: string;
  wx_theme?: string;
  images?: string[];
  content_type?: string;
  /** draft=只存草稿；publish=直接发表。缺省按 publish 处理，不静默降级。 */
  action?: string;
  /** 是否群发通知（推送给粉丝）。默认 false，只发布不推送、不触发微信验证。 */
  notify?: boolean;
}

export interface PublishOptions {
  /** 是否群发通知，缺省 false。 */
  notify?: boolean;
  /** 发表窗口是否一开始就显示；发生扫码验证时总会显示。 */
  visible?: boolean;
  /** 等待扫码验证的上限，默认 5 分钟。 */
  timeoutMs?: number;
  /** 平台要求微信扫码时回调，参数为提示文案与草稿 ID。 */
  onWaitingVerification?: (message: string, draftId: string) => void;
}

export interface PublishOutcome {
  ok: boolean;
  message: string;
  result: Record<string, unknown>;
  kind?: string;
}

export type PublishAction = "draft" | "publish";

export function parsePublishAction(value: unknown): PublishAction {
  return String(value ?? "").trim().toLowerCase() === "draft" ? "draft" : "publish";
}

/** 群发通知默认关闭：只有显式传 true/1/yes/on 才算要推送。 */
export function parseNotify(value: unknown): boolean {
  if (value === true) return true;
  const text = String(value ?? "").trim().toLowerCase();
  return ["1", "true", "yes", "on"].includes(text);
}

export function validatePayload(payload: PublishPayload): string[] {
  const problems: string[] = [];
  const title = String(payload.title || "").trim();
  const desc = String(payload.desc || "");
  const images = (payload.images || []).map(String).filter(Boolean);
  if (!title) problems.push("公众号草稿需要标题");
  if (title.length > 64) problems.push("公众号标题不能超过 64 字");
  if (desc.length > 20000) problems.push("公众号正文不能超过 2 万字");
  if (!images.length) {
    problems.push("公众号发布需要 1 张封面图");
  } else {
    const file = localAssetPath(images[0]) || images[0];
    const suffix = path.extname(file).toLowerCase();
    if (!IMAGE_SUFFIXES.has(suffix)) {
      problems.push(`公众号封面不支持该格式：${suffix || "未知"}`);
    } else if (fs.existsSync(file) && fs.statSync(file).size > COVER_MAX_BYTES) {
      problems.push("公众号封面不能超过 10MB");
    } else if (!fs.existsSync(file)) {
      problems.push(`封面文件不存在：${file}`);
    }
  }
  const requested = String(payload.action || "").trim().toLowerCase();
  if (requested && requested !== "draft" && requested !== "publish") {
    problems.push(`公众号发布动作只支持 draft（存草稿）或 publish（直接发表），收到：${requested}`);
  }
  return problems;
}

export async function ensureTokenAsync(client: WeChatClient): Promise<void> {
  // 不论本地是否已有 token 都探测一次后台首页：旧 token 配失效会话调发布接口
  // 只会得到「invalid args」这类误导性错误，必须先确认登录态仍然有效。
  // 注意：首页必须带 token 参数访问（哪怕为空），不带会被直接跳到登录页。
  const response = await client.get("/cgi-bin/home", {
    t: "home/index",
    lang: "zh_CN",
    token: client.token,
  });
  if (response.url.includes("login") || isLoginExpiredPage(response.text)) {
    throw new PlatformFailure("auth", "公众号登录态已失效，请重新扫码登录");
  }
  const info = parseAccount(response.text, response.url);
  if (info.token) client.token = info.token;
  if (info.ticket) client.sessionData.ticket = info.ticket;
  if (info.user_name) client.sessionData.user_name = info.user_name;
  if (info.svr_time) client.sessionData.svr_time = info.svr_time;
  if (!client.token) {
    throw new PlatformFailure("auth", "公众号后台 token 已失效，请重新登录");
  }
}

/** 只信任数据目录内的本地素材，避免把任意本地文件上传到平台。 */
function withinDataDir(file: string): boolean {
  const base = path.resolve(DATA_DIR);
  const target = path.resolve(file);
  return target === base || target.startsWith(base + path.sep);
}

function localAssetPath(src: string): string | null {
  const value = String(src || "").trim();
  if (!value || /^(https?:)?\/\//.test(value) || value.startsWith("data:")) return null;
  const clean = value.split("?")[0].split("#")[0];
  if (fs.existsSync(clean) && fs.statSync(clean).isFile() && withinDataDir(clean)) {
    return clean;
  }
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

export async function uploadCover(
  client: WeChatClient,
  filePath: string
): Promise<{ cdn_url: string; file_id: string }> {
  const suffix = path.extname(filePath).toLowerCase();
  if (!IMAGE_SUFFIXES.has(suffix)) {
    throw new PlatformFailure("content", "公众号封面只支持 jpg/png");
  }
  if (!fs.existsSync(filePath)) {
    throw new PlatformFailure("content", "公众号封面文件不存在");
  }
  if (!withinDataDir(filePath)) {
    throw new PlatformFailure("content", "公众号封面必须位于应用数据目录内");
  }
  const data = fs.readFileSync(filePath);
  if (data.length > COVER_MAX_BYTES) {
    throw new PlatformFailure("content", "公众号封面不能超过 10MB");
  }
  const mime = suffix === ".png" ? "image/png" : "image/jpeg";
  const base = { token: client.token, lang: "zh_CN" };
  const context = client.sessionData;
  const candidates: Array<[string, Record<string, string>]> = [];
  if (context.ticket && context.user_name && context.svr_time) {
    candidates.push([
      "/cgi-bin/filetransfer",
      {
        ...base,
        action: "upload_material",
        f: "json",
        ticket_id: String(context.user_name),
        ticket: String(context.ticket),
        svr_time: String(context.svr_time),
        writetype: "doublewrite",
        groupid: "1",
      },
    ]);
  }
  candidates.push([
    "/cgi-bin/filetransfer",
    {
      ...base,
      action: "upload_material",
      f: "json",
      scene: "8",
      writetype: "doublewrite",
      groupid: "1",
    },
  ]);
  candidates.push([
    "/cgi-bin/uploadmaterial",
    { cgi: "uploadmaterial", type: "2", ...base },
  ]);

  let last: PlatformFailure | null = null;
  for (const [endpoint, params] of candidates) {
    let response: WxResponse;
    try {
      response = await client.postFile(
        endpoint,
        params,
        "file",
        path.basename(filePath),
        mime,
        data
      );
    } catch (error) {
      last = error instanceof PlatformFailure ? error : null;
      continue;
    }
    let payload: Record<string, unknown>;
    try {
      payload = responseJson(response, "upload_cover");
    } catch (error) {
      // 平台拒绝了本次上传（ret!=0，未产生素材）：换下一个候选接口是安全的。
      if (error instanceof PlatformFailure) {
        last = error;
        if (error.kind === "auth") throw error;
        continue;
      }
      throw error;
    }
    try {
      let cdnUrl = findField(payload, ["cdn_url", "cdnurl", "cdnUrl", "url", "img_url", "file_url"]);
      let fileId = findField(payload, [
        "media_id",
        "fileid",
        "file_id",
        "nested_media_id",
        "nested_fileid",
        "content",
      ]);
      if (fileId && !/^[A-Za-z0-9_-]{1,80}$/.test(fileId)) fileId = "";
      if (!cdnUrl) {
        const content = String(payload.content || "");
        const match = /src=["']([^"']+)/.exec(content);
        if (match) cdnUrl = match[1];
      }
      if (!fileId) {
        throw new PlatformFailure(
          "platform",
          "公众号封面上传成功但没有返回素材 ID，接口可能已改版",
          JSON.stringify(payload).slice(0, 500)
        );
      }
      return { cdn_url: cdnUrl, file_id: fileId };
    } catch (error) {
      // 已收到成功响应但解析失败时不再换接口：换接口会重复上传同一素材。
      if (error instanceof PlatformFailure) throw error;
      throw new PlatformFailure(
        "platform",
        "公众号封面上传响应解析失败，接口可能已改版",
        String(error)
      );
    }
  }
  throw last || new PlatformFailure("platform", "公众号封面上传失败，接口可能已改版");
}

async function uploadInlineImages(client: WeChatClient, html: string): Promise<string> {
  const cache = new Map<string, string>();
  const sources: string[] = [];
  const pattern = /src="([^"]+)"/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html))) {
    const src = match[1];
    if (!cache.has(src)) cache.set(src, "");
    sources.push(src);
  }
  for (const src of new Set(sources)) {
    const file = localAssetPath(src);
    if (!file) continue;
    try {
      const uploaded = await uploadCover(client, file);
      if (uploaded.cdn_url) cache.set(src, uploaded.cdn_url);
    } catch (error) {
      log.warn(`公众号正文图片上传失败，保留原地址: ${src} / ${String(error)}`);
    }
  }
  return html.replace(pattern, (whole, src: string) => {
    const url = cache.get(src);
    return url ? `src="${url}"` : whole;
  });
}

function plainToHtml(text: string): string {
  const paragraphs = String(text || "")
    .split(/\n{2,}/)
    .map((item) => item.trim())
    .filter(Boolean);
  if (!paragraphs.length) return "<p><br/></p>";
  return paragraphs.map((item) => `<p>${item.replace(/\n/g, "<br/>")}</p>`).join("");
}

/**
 * 公众号贴图（图片消息）：1-9 张图按原比例竖排在正文顶部，短文案放在图片之后。
 * 与 Python ops/platforms/wechat_mp.py::_pic_payload 对齐；正文图片会在
 * articleHtml → uploadInlineImages 里逐张上传成 cdn 地址。
 */
function picPayload(payload: PublishPayload, images: string[]): PublishPayload {
  let textHtml = String(payload.body_html || "").trim();
  if (!textHtml) textHtml = plainToHtml(String(payload.desc || ""));
  const pics = images
    .map(
      (file) =>
        `<p style="text-align:center;margin:0 0 12px;"><img src="${file}" style="max-width:100%;" /></p>`
    )
    .join("");
  return { ...payload, body_html: `${pics}${textHtml}`, images: images.slice(0, 1) };
}

async function articleHtml(client: WeChatClient, payload: PublishPayload): Promise<string> {
  let html = String(payload.body_html || "").trim();
  if (!html) html = plainToHtml(String(payload.desc || ""));
  if (!html) html = "<p><br/></p>";
  const uploaded = await uploadInlineImages(client, html);
  return `<section style="font-size:16px;line-height:1.75;color:#333;">${uploaded}</section>`;
}

async function createDraft(
  client: WeChatClient,
  payload: PublishPayload,
  cover: { cdn_url: string; file_id: string }
): Promise<string> {
  const title = String(payload.title || "").trim();
  const desc = String(payload.desc || "").trim();
  const digest = desc.replace(/\s+/g, " ").trim().slice(0, 120);
  const html = await articleHtml(client, payload);
  const context = client.sessionData;
  const appmsgId = String(context.appmsgid || "0");
  const req = {
    idx_infos: [{ save_old: 0, cps_info: { cps_import: 0 } }],
    appmsg_id: /^\d+$/.test(appmsgId) ? Number(appmsgId) : 0,
    is_use_flag: Number(context.is_use_flag || 0),
    template_version: String(context.template_version || ""),
  };
  const data: Record<string, string> = {
    token: client.token,
    lang: "zh_CN",
    t: "ajax-response",
    sub: "create",
    type: "77",
    AppMsgId: appmsgId,
    count: "1",
    articlenum: "1",
    data_seq: String(context.data_seq || "0"),
    isnew: "0",
    ajax: "1",
    isneedsave: "0",
    autosave_log: "",
    pre_timesend_set: "0",
    operate_from: "Chrome",
    title0: title,
    author0: "",
    digest0: digest,
    content0: html,
    sourceurl0: "",
    fileid0: cover.file_id,
    cdnurl0: cover.cdn_url,
    show_cover_pic0: "1",
    need_open_comment0: "1",
    only_fans_can_comment0: "0",
    copyright_type0: "0",
    req: JSON.stringify(req),
  };
  const response = await client.postForm(
    "/cgi-bin/operate_appmsg",
    { t: "ajax-response", sub: "create", type: "77", token: client.token, lang: "zh_CN" },
    data
  );
  const result = responseJson(response, "create_draft");
  const draftId = findField(result, [
    "msgid",
    "appmsgid",
    "appMsgId",
    "app_msg_id",
    "msg_id",
    "nested_msgid",
  ]);
  if (!draftId) {
    throw new PlatformFailure(
      "platform",
      "公众号草稿已提交，但接口没有返回草稿 ID；请到草稿箱确认",
      JSON.stringify(result).slice(0, 500)
    );
  }
  return draftId;
}

/** 读取后台首页推断账号能力；拿不到就返回 unknown，由调用方明确提示。 */
export async function probeCapability(
  session: Record<string, unknown>,
  proxy = ""
): Promise<{ ok: boolean; capability: WechatCapability; message: string }> {
  const client = new WeChatClient(session, proxy);
  try {
    // 首页必须带 token 访问：不带 token 会跳到登录页，误判成「登录态已失效」。
    const response = await client.get("/cgi-bin/home", {
      t: "home/index",
      lang: "zh_CN",
      token: client.token,
    });
    if (response.url.includes("login") || isLoginExpiredPage(response.text)) {
      return {
        ok: false,
        capability: detectCapability(""),
        message: "公众号登录态已失效，请重新扫码登录",
      };
    }
    const info = parseAccount(response.text, response.url);
    if (info.token) client.token = info.token;
    let capability = detectCapability(response.text);
    // 首页通常没有账号类型/认证字段，再读一次「账号详情」页（只读）补齐。
    if (capability.account_type === "unknown" && capability.verified === null) {
      try {
        const settings = await client.get("/cgi-bin/settingpage", {
          t: "setting/index",
          action: "index",
          lang: "zh_CN",
          token: client.token,
        });
        if (!settings.url.includes("login") && !isLoginExpiredPage(settings.text)) {
          const better = detectCapability(settings.text);
          if (better.account_type !== "unknown" || better.verified !== null) capability = better;
        }
      } catch {
        /* 详情页拿不到时保持 unknown，不阻塞其它流程 */
      }
    }
    return { ok: true, capability, message: capability.detail };
  } catch (error) {
    return {
      ok: false,
      capability: detectCapability(""),
      message: error instanceof PlatformFailure ? error.message : "公众号能力检测失败",
    };
  } finally {
    client.close();
  }
}

export async function publishDraft(
  session: Record<string, unknown>,
  payload: PublishPayload,
  proxy = "",
  capability: WechatCapability | null = null,
  options: PublishOptions = {}
): Promise<PublishOutcome> {
  const problems = validatePayload(payload);
  if (problems.length) {
    return { ok: false, message: problems.join("；"), result: { stage: "validate" }, kind: "content" };
  }
  const images = (payload.images || []).map(String).filter(Boolean);
  const contentType = String(payload.content_type || "");
  const isImageMessage = contentType === "image_message";
  const action = parsePublishAction(payload.action);
  const title = String(payload.title || "").trim();
  // 默认不群发：只有调用方显式打开才推送，否则只发布、不触发微信验证。
  const notify = options.notify ?? parseNotify(payload.notify);

  // 能力字段明确为 false 时给出可操作原因；注意「未认证」不再被推断成不可发表，
  // 平台后台通常仍提供「发表」入口，只是提交时会要求微信验证。
  if (action === "publish" && capability && capability.mass_send === false) {
    return {
      ok: false,
      message: `当前公众号${capability.detail}，自动发表被平台拦截；可先「保存草稿」，到后台完成微信验证后手动发表`,
      result: { stage: "capability", action, capability },
      kind: "platform",
    };
  }

  const client = new WeChatClient(session, proxy);
  let draftId = "";
  try {
    await ensureTokenAsync(client);
    const draftPayload = isImageMessage ? picPayload(payload, images) : payload;
    const coverFile = localAssetPath(images[0]) || images[0];
    const cover = await uploadCover(client, coverFile);
    // 每次都新建草稿：按标题复用旧草稿不会更新正文与封面，会把旧内容发出去。
    draftId = await createDraft(client, draftPayload, cover);

    if (action === "draft") {
      return {
        ok: true,
        message: isImageMessage
          ? "已保存到公众号图片消息（贴图）草稿箱，未发表"
          : "已保存到公众号草稿箱，未发表",
        result: {
          action: "draft",
          draft_id: draftId,
          stage: "draft",
          content_type: isImageMessage ? "image_message" : "long_article",
        },
      };
    }

    const ui = await publishViaEditor({
      session,
      client,
      token: client.token,
      draftId,
      title,
      notify,
      proxy,
      visible: options.visible,
      timeoutMs: options.timeoutMs,
      onWaitingVerification: options.onWaitingVerification,
    });
    const contentTypeTag = isImageMessage ? "image_message" : "long_article";
    if (ui.stage === "published") {
      return {
        ok: true,
        message: ui.message,
        result: {
          action: "publish",
          stage: "published",
          draft_id: draftId,
          article_id: ui.appmsgid || "",
          content_url: ui.content_url || "",
          msg_id: ui.msg_id || "",
          notify,
          confirm_state: "confirmed",
          content_type: contentTypeTag,
        },
      };
    }
    if (ui.stage === "failed") {
      return {
        ok: false,
        message: ui.message,
        result: {
          action: "publish",
          stage: "dialog",
          draft_id: draftId,
          submitted: ui.submitted ? "unknown" : "no",
          dialog_text: ui.dialog_text || "",
          content_type: contentTypeTag,
        },
        kind: "platform",
      };
    }
    if (ui.stage === "cancelled") {
      return {
        ok: false,
        message: ui.submitted
          ? "发表窗口被关闭，是否已发出未知；请到公众号后台核对，确认前不要重发"
          : "发表窗口被关闭，本次没有发出；草稿仍在草稿箱，可稍后重试",
        result: {
          action: "publish",
          stage: "cancelled",
          draft_id: draftId,
          submitted: ui.submitted ? "unknown" : "no",
          content_type: contentTypeTag,
        },
        // 已点过「发表」才可能发出，按待确认处理；没点过就是明确未发出。
        kind: ui.submitted ? "network" : "platform",
      };
    }
    return {
      ok: false,
      message: ui.message,
      result: {
        action: "publish",
        stage: "timeout",
        draft_id: draftId,
        submitted: "unknown",
        content_type: contentTypeTag,
      },
      kind: "network",
    };
  } catch (error) {
    if (error instanceof PlatformFailure) {
      const result: Record<string, unknown> = { stage: error.kind, action };
      let message = error.message;
      if (draftId) {
        result.draft_id = draftId;
        result.stage = "draft";
        message =
          action === "publish"
            ? `草稿已保存（ID ${draftId}），但发表失败：${error.message}`
            : `草稿已保存（ID ${draftId}），但后续步骤失败：${error.message}`;
      }
      const evidence = captureTextEvidence(
        { platform: "wechat_mp", error: message },
        { message, kind: error.kind, draft_id: draftId, action }
      );
      return { ok: false, message, result: { ...result, evidence }, kind: error.kind };
    }
    log.error(`公众号发布异常: ${error instanceof Error ? error.stack : String(error)}`);
    const evidence = captureTextEvidence(
      { platform: "wechat_mp", error: "公众号发布失败" },
      {
        message: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack || "" : "",
        draft_id: draftId,
        action,
      }
    );
    return {
      ok: false,
      message:
        action === "publish" && draftId
          ? `草稿已保存（ID ${draftId}），但发表过程异常，结果未知；请到后台核对`
          : "公众号发布失败，请稍后重试（详见日志）",
      result: { stage: "unknown", action, evidence, submitted: action === "publish" ? "unknown" : "no" },
      // 已建草稿但异常，发表结果未知 → 待确认，不自动重试。
      kind: action === "publish" && draftId ? "network" : "platform",
    };
  } finally {
    client.close();
  }
}

/** 登录态巡检：访问后台首页，能解析出身份即视为有效。 */
/** 删除公众号草稿（删除目标是草稿箱里的这一篇，不影响已发表内容）。 */
export async function deleteDraft(
  session: Record<string, unknown>,
  draftId: string,
  proxy = ""
): Promise<{ ok: boolean; message: string }> {
  const id = String(draftId || "").trim();
  if (!id) return { ok: false, message: "缺少公众号草稿 ID，无法删除" };
  const client = new WeChatClient(session, proxy);
  try {
    await ensureTokenAsync(client);
    const response = await client.postForm(
      "/cgi-bin/operate_appmsg",
      {
        t: "ajax-response",
        sub: "del",
        token: client.token,
        lang: "zh_CN",
        ajax: "1",
      },
      {
        AppMsgId: id,
        token: client.token,
        lang: "zh_CN",
      }
    );
    const payload = responseJson(response, "delete_draft");
    const base = payload.base_resp as Record<string, unknown> | undefined;
    const ret = Number(base?.ret ?? payload.ret ?? -1);
    if (ret === 0) return { ok: true, message: "公众号草稿已删除" };
    const reason = String(base?.err_msg || payload.err_msg || payload.msg || "").slice(0, 160);
    return {
      ok: false,
      message: reason ? `公众号删除失败：${reason}` : "公众号删除失败，接口可能已改版",
    };
  } catch (error) {
    log.error(`公众号删除草稿 ${id} 失败: ${error instanceof Error ? error.stack : String(error)}`);
    return {
      ok: false,
      message: error instanceof PlatformFailure ? error.message : "公众号删除请求异常",
    };
  }
}

export async function checkSession(
  session: Record<string, unknown>,
  proxy = ""
): Promise<{
  ok: boolean;
  message: string;
  nickname?: string;
  red_id?: string;
  user_id?: string;
  avatar?: string;
}> {
  const client = new WeChatClient(session, proxy);
  try {
    const response = await client.get("/cgi-bin/home", {
      t: "home/index",
      lang: "zh_CN",
      token: client.token,
    });
    if (response.url.includes("login") || isLoginExpiredPage(response.text)) {
      return { ok: false, message: "公众号登录态已失效，请重新扫码登录" };
    }
    const info = parseAccount(response.text, response.url);
    if (info.token) client.token = info.token;
    if (!info.nickname && !info.fakeid) {
      return { ok: false, message: "公众号登录态已失效，请重新扫码登录" };
    }
    // 首页 HTML 里通常带一张头像地址；拿不到就留空，界面回退到平台色块。
    const avatar = avatarFromHtml(response.text);
    return {
      ok: true,
      message: "登录态正常",
      nickname: info.nickname,
      red_id: info.fakeid,
      user_id: info.fakeid,
      avatar,
    };
  } catch (error) {
    if (error instanceof PlatformFailure) {
      return { ok: false, message: error.message };
    }
    return { ok: false, message: "公众号登录态检查失败，请稍后重试" };
  } finally {
    client.close();
  }
}
