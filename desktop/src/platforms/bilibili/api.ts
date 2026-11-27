/**
 * 哔哩哔哩 HTTP 接口（M4 视频/图文）。
 *
 * - nav          GET  /x/web-interface/nav          登录态与昵称
 * - preupload    POST member.bilibili.com/preupload 申请 upos 上传
 * - upos         PUT  <endpoint>/<upos_uri>          分片上传（X-Upos-Auth）
 * - addVideo     POST member.bilibili.com/x/vu/web/add/v3  投稿
 * - imageUpload  POST api.bilibili.com/x/dynamic/feed/draw/upload_bfs  动态图片
 * - createDyn    POST api.vc.bilibili.com/dynamic_svr/v1/dynamic_svr/create  图文动态
 *
 * 说明：接口按公开抓包字段实现，但当前环境无法联网回归；失败一律返回中文
 * 原因，不写伪造的成功记录。
 */
import fs from "node:fs";
import path from "node:path";
import { fetch, ProxyAgent, type Dispatcher } from "undici";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export class BiliError extends Error {
  readonly kind: string;

  constructor(kind: string, message: string) {
    super(message);
    this.name = "BiliError";
    this.kind = kind;
  }
}

function dispatcherFor(proxy: string): Dispatcher | undefined {
  const value = String(proxy || "").trim();
  return value ? new ProxyAgent(value.includes("://") ? value : `http://${value}`) : undefined;
}

async function call(
  url: string,
  init: Record<string, unknown>,
  proxy: string
): Promise<{ status: number; text: string; json: Record<string, unknown> | null }> {
  const dispatcher = dispatcherFor(proxy);
  try {
    const response = await fetch(url, {
      ...init,
      dispatcher,
      signal: AbortSignal.timeout(60_000),
    } as Parameters<typeof fetch>[1]);
    const text = await response.text();
    let json: Record<string, unknown> | null = null;
    try {
      const parsed = JSON.parse(text) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        json = parsed as Record<string, unknown>;
      }
    } catch {
      json = null;
    }
    return { status: response.status, text, json };
  } catch (error) {
    throw new BiliError(
      "network",
      `哔哩哔哩请求失败：${error instanceof Error ? error.message : String(error)}`
    );
  } finally {
    if (dispatcher) void dispatcher.close?.().catch(() => undefined);
  }
}

export function cookieValue(cookieHeader: string, name: string): string {
  const match = new RegExp(`(?:^|;\\s*)${name}=([^;]+)`).exec(String(cookieHeader || ""));
  return match ? decodeURIComponent(match[1]) : "";
}

export interface BiliProfile {
  ok: boolean;
  message: string;
  nickname?: string;
  user_id?: string;
  avatar?: string;
}

/** GET /x/web-interface/nav 校验登录态。 */
export async function nav(cookieHeader: string, proxy = ""): Promise<BiliProfile> {
  const result = await call(
    "https://api.bilibili.com/x/web-interface/nav",
    { method: "GET", headers: { cookie: cookieHeader, "user-agent": UA, referer: "https://www.bilibili.com/" } },
    proxy
  );
  const data = (result.json?.data || {}) as Record<string, unknown>;
  if (Number(result.json?.code || -1) !== 0 || data.isLogin !== true) {
    return { ok: false, message: "哔哩哔哩登录态已失效，请重新扫码登录" };
  }
  return {
    ok: true,
    message: "登录态正常",
    nickname: String(data.uname || ""),
    user_id: String(data.mid || ""),
    avatar: String(data.face || ""),
  };
}

interface Preupload {
  endpoint: string;
  uposUri: string;
  auth: string;
  bizId: number;
  chunkSize: number;
}

async function preupload(
  cookieHeader: string,
  filePath: string,
  proxy: string
): Promise<Preupload> {
  const size = fs.statSync(filePath).size;
  const name = encodeURIComponent(path.basename(filePath));
  const url =
    `https://member.bilibili.com/preupload?name=${name}&size=${size}` +
    `&r=upos&profile=ugcfx/bup&ssl=0&version=2.0&build=0&fnval=0&fnver=0&fourk=0`;
  const result = await call(
    url,
    {
      method: "POST",
      headers: { cookie: cookieHeader, "user-agent": UA, referer: "https://member.bilibili.com/" },
    },
    proxy
  );
  const payload = result.json || {};
  const endpoint = String(payload.endpoint || "");
  const uposUri = String(payload.upos_uri || "");
  if (!endpoint || !uposUri) {
    throw new BiliError(
      "platform",
      `申请上传失败（HTTP ${result.status}）：${String(payload.message || payload.msg || "接口可能已改版")}`
    );
  }
  return {
    endpoint: endpoint.startsWith("//") ? `https:${endpoint}` : endpoint,
    uposUri,
    auth: String(payload.auth || ""),
    bizId: Number(payload.biz_id || 0),
    chunkSize: Math.max(1024 * 1024, Number(payload.chunk_size || 10 * 1024 * 1024)),
  };
}

function joinUploadUrl(endpoint: string, uposUri: string): string {
  const base = endpoint.replace(/\/+$/, "");
  const rel = uposUri.replace(/^upos:\/\//, "").replace(/^\/+/, "");
  return `${base}/${rel}`;
}

function etagOf(
  response: { headers: { get(name: string): string | null } },
  json: Record<string, unknown> | null
): string {
  const header = response.headers.get("etag") || response.headers.get("ETag") || "";
  if (header) return header.replace(/^W\//, "").replace(/"/g, "");
  return String(json?.etag || "");
}

/** 上传视频到 upos，返回交给投稿接口的 filename。 */
export async function uploadVideoFile(
  cookieHeader: string,
  filePath: string,
  proxy = ""
): Promise<{ filename: string; bizId: number }> {
  const pre = await preupload(cookieHeader, filePath, proxy);
  const buffer = fs.readFileSync(filePath);
  const total = buffer.length;
  const uploadUrl = joinUploadUrl(pre.endpoint, pre.uposUri);
  const dispatcher = dispatcherFor(proxy);
  try {
    const init = await fetch(`${uploadUrl}?uploads&output=json`, {
      method: "POST",
      headers: {
        cookie: cookieHeader,
        "user-agent": UA,
        referer: "https://member.bilibili.com/",
        "x-upos-auth": pre.auth,
      },
      dispatcher,
      signal: AbortSignal.timeout(60_000),
    });
    const initText = await init.text();
    let initJson: Record<string, unknown> | null = null;
    try {
      initJson = JSON.parse(initText) as Record<string, unknown>;
    } catch {
      initJson = null;
    }
    const uploadId = String(initJson?.upload_id || "");
    if (!uploadId) {
      throw new BiliError(
        "platform",
        `初始化上传失败（HTTP ${init.status}）：${initText.slice(0, 120) || "接口可能已改版"}`
      );
    }
    const chunkSize = pre.chunkSize;
    const chunks = Math.max(1, Math.ceil(total / chunkSize));
    const parts: Array<{ partNumber: number; eTag: string; size: number }> = [];
    for (let index = 0; index < chunks; index += 1) {
      const start = index * chunkSize;
      const end = Math.min(total, start + chunkSize);
      const chunk = buffer.subarray(start, end);
      const query =
        `?partNumber=${index + 1}&uploadId=${uploadId}&chunk=${index}&chunks=${chunks}` +
        `&size=${chunk.length}&start=${start}&end=${end}&total=${total}`;
      const response = await fetch(`${uploadUrl}${query}`, {
        method: "PUT",
        headers: {
          cookie: cookieHeader,
          "user-agent": UA,
          referer: "https://member.bilibili.com/",
          "x-upos-auth": pre.auth,
          "content-type": "application/octet-stream",
        },
        body: chunk,
        dispatcher,
        signal: AbortSignal.timeout(180_000),
      });
      const text = await response.text();
      let json: Record<string, unknown> | null = null;
      try {
        json = JSON.parse(text) as Record<string, unknown>;
      } catch {
        json = null;
      }
      if (!response.ok) {
        throw new BiliError("platform", `上传分片 ${index + 1}/${chunks} 失败（HTTP ${response.status}）`);
      }
      parts.push({ partNumber: index + 1, eTag: etagOf(response, json), size: chunk.length });
    }
    const finishQuery =
      `?output=json&name=${encodeURIComponent(path.basename(filePath))}` +
      `&profile=ugcfx%2Fbup&uploadId=${encodeURIComponent(uploadId)}&biz_id=${pre.bizId}`;
    const finish = await fetch(`${uploadUrl}${finishQuery}`, {
      method: "POST",
      headers: {
        cookie: cookieHeader,
        "user-agent": UA,
        referer: "https://member.bilibili.com/",
        "x-upos-auth": pre.auth,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        parts,
        biz_id: pre.bizId,
        upload_id: uploadId,
        meta: { name: path.basename(filePath), size: total },
      }),
      dispatcher,
      signal: AbortSignal.timeout(120_000),
    });
    const finishText = await finish.text();
    if (!finish.ok) {
      throw new BiliError(
        "platform",
        `合并上传失败（HTTP ${finish.status}）：${finishText.slice(0, 120) || "接口可能已改版"}`
      );
    }
    return { filename: pre.uposUri.replace(/^upos:\/\//, ""), bizId: pre.bizId };
  } finally {
    if (dispatcher) void dispatcher.close?.().catch(() => undefined);
  }
}

/** 上传视频封面（base64 data URI），返回可用的封面地址。 */
export async function uploadCover(
  cookieHeader: string,
  imageFile: string,
  proxy = ""
): Promise<string> {
  const buffer = fs.readFileSync(imageFile);
  const suffix = path.extname(imageFile).toLowerCase() === ".png" ? "png" : "jpeg";
  const dataUrl = `data:image/${suffix};base64,${buffer.toString("base64")}`;
  const csrf = cookieValue(cookieHeader, "bili_jct");
  const form = new URLSearchParams();
  form.set("cover", dataUrl);
  form.set("csrf", csrf);
  const result = await call(
    `https://member.bilibili.com/x/vu/web/cover/up?csrf=${encodeURIComponent(csrf)}`,
    {
      method: "POST",
      headers: {
        cookie: cookieHeader,
        "user-agent": UA,
        referer: "https://member.bilibili.com/",
        "content-type": "application/x-www-form-urlencoded",
      },
      body: form.toString(),
    },
    proxy
  );
  if (Number(result.json?.code || -1) !== 0) {
    throw new BiliError(
      "platform",
      `封面上传失败：${String(result.json?.message || "接口可能已改版")}`
    );
  }
  const data = (result.json?.data || {}) as Record<string, unknown>;
  return String(data.url || data.cover || "");
}

export interface AddVideoInput {
  title: string;
  desc: string;
  tag: string;
  filename: string;
  cover: string;
  onlySelf: boolean;
}

/** 投稿视频，返回 {aid, bvid}。 */
export async function addVideo(
  cookieHeader: string,
  input: AddVideoInput,
  proxy = ""
): Promise<Record<string, unknown>> {
  const csrf = cookieValue(cookieHeader, "bili_jct");
  if (!csrf) throw new BiliError("auth", "哔哩哔哩登录态缺少 bili_jct，请重新扫码登录");
  const body = {
    cover: input.cover,
    title: input.title,
    copyright: 1,
    tid: 21,
    tag: input.tag,
    desc: input.desc,
    source: "",
    dynamic: "",
    interactive: 0,
    aid: 0,
    cid: 0,
    videos: [{ filename: input.filename, title: input.title, desc: input.desc, cid: 0, aid: 0 }],
    act_reserve_create: 0,
    no_disturbance: 0,
    no_reprint: 0,
    subtitle: { open: 0, lan: "" },
    dolby: 0,
    up_close_danmaku: false,
    up_close_dynamic: false,
    up_selection_reply: false,
    is_only_self: input.onlySelf ? 1 : 0,
    mission_id: 0,
    water_mark: 0,
  };
  const result = await call(
    `https://member.bilibili.com/x/vu/web/add/v3?csrf=${encodeURIComponent(csrf)}&t=${Date.now()}`,
    {
      method: "POST",
      headers: {
        cookie: cookieHeader,
        "user-agent": UA,
        referer: "https://member.bilibili.com/platform/upload/video/frame",
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    },
    proxy
  );
  if (Number(result.json?.code || -1) !== 0) {
    const message = String(result.json?.message || "投稿失败，接口可能已改版");
    const kind = /登录|csrf|未登录|账号/.test(message) ? "auth" : "platform";
    throw new BiliError(kind, `哔哩哔哩投稿失败：${message}`);
  }
  return (result.json?.data || {}) as Record<string, unknown>;
}

/** 上传动态图片，返回 {url, width, height}。 */
export async function uploadDynamicImage(
  cookieHeader: string,
  filePath: string,
  proxy = ""
): Promise<{ url: string; width: number; height: number }> {
  const buffer = fs.readFileSync(filePath);
  const name = path.basename(filePath);
  const form = new FormData();
  form.append("file", new Blob([buffer]), name);
  form.append("biz", "draw");
  form.append("category", "daily");
  const result = await call(
    "https://api.bilibili.com/x/dynamic/feed/draw/upload_bfs",
    {
      method: "POST",
      headers: { cookie: cookieHeader, "user-agent": UA, referer: "https://t.bilibili.com/" },
      body: form as unknown as BodyInit,
    },
    proxy
  );
  if (Number(result.json?.code || -1) !== 0) {
    throw new BiliError(
      "platform",
      `图片上传失败：${String(result.json?.message || "接口可能已改版")}`
    );
  }
  const data = (result.json?.data || {}) as Record<string, unknown>;
  const url = String(data.image_url || data.url || "");
  if (!url) throw new BiliError("platform", "图片上传成功但没有返回地址，接口可能已改版");
  return {
    url,
    width: Number(data.image_width || 0),
    height: Number(data.image_height || 0),
  };
}

/** 创建图文动态，返回 dynamic_id。 */
export async function createDynamic(
  cookieHeader: string,
  input: { title: string; content: string; pics: Array<{ url: string; width: number; height: number }> },
  proxy = ""
): Promise<string> {
  const csrf = cookieValue(cookieHeader, "bili_jct");
  if (!csrf) throw new BiliError("auth", "哔哩哔哩登录态缺少 bili_jct，请重新扫码登录");
  const content = JSON.stringify({
    title: input.title,
    content: input.content,
    pics: input.pics.map((pic) => ({
      img_src: pic.url,
      img_width: pic.width,
      img_height: pic.height,
    })),
  });
  const form = new URLSearchParams();
  form.set("dynamic_id", "0");
  form.set("type", "1");
  form.set("rid", "0");
  form.set("content", content);
  form.set("csrf", csrf);
  const result = await call(
    "https://api.vc.bilibili.com/dynamic_svr/v1/dynamic_svr/create",
    {
      method: "POST",
      headers: {
        cookie: cookieHeader,
        "user-agent": UA,
        referer: "https://t.bilibili.com/",
        "content-type": "application/x-www-form-urlencoded",
      },
      body: form.toString(),
    },
    proxy
  );
  if (Number(result.json?.code || -1) !== 0) {
    const message = String(result.json?.message || "动态发布失败，接口可能已改版");
    const kind = /登录|csrf|未登录|账号/.test(message) ? "auth" : "platform";
    throw new BiliError(kind, `哔哩哔哩动态发布失败：${message}`);
  }
  const data = (result.json?.data || {}) as Record<string, unknown>;
  return String(data.dynamic_id || data.dynamic_id_str || "");
}

/** 解析稿件 aid：纯数字直接使用，BV 号通过 view 接口换算。 */
export async function resolveAid(
  cookieHeader: string,
  idOrBvid: string,
  proxy = ""
): Promise<number> {
  const value = String(idOrBvid || "").trim();
  if (/^\d+$/.test(value)) return Number(value);
  if (!value) throw new BiliError("content", "缺少哔哩哔哩稿件 ID");
  const result = await call(
    `https://api.bilibili.com/x/web-interface/view?bvid=${encodeURIComponent(value)}`,
    {
      method: "GET",
      headers: { cookie: cookieHeader, "user-agent": UA, referer: "https://www.bilibili.com/" },
    },
    proxy
  );
  const data = (result.json?.data || {}) as Record<string, unknown>;
  const aid = Math.trunc(Number(data.aid || 0));
  if (Number(result.json?.code ?? -1) !== 0 || !aid) {
    throw new BiliError(
      "platform",
      `无法解析稿件 ID（${value}）：${String(result.json?.message || "接口可能已改版")}`
    );
  }
  return aid;
}

/** 删除视频稿件：POST member.bilibili.com/x/vu/web/delete。 */
export async function deleteArchive(
  cookieHeader: string,
  idOrBvid: string,
  proxy = ""
): Promise<{ ok: boolean; message: string; aid: number }> {
  const csrf = cookieValue(cookieHeader, "bili_jct");
  if (!csrf) throw new BiliError("auth", "哔哩哔哩登录态缺少 bili_jct，请重新扫码登录");
  const aid = await resolveAid(cookieHeader, idOrBvid, proxy);
  const form = new URLSearchParams();
  form.set("aid", String(aid));
  form.set("csrf", csrf);
  const result = await call(
    `https://member.bilibili.com/x/vu/web/delete?aid=${aid}&csrf=${encodeURIComponent(csrf)}`,
    {
      method: "POST",
      headers: {
        cookie: cookieHeader,
        "user-agent": UA,
        referer: "https://member.bilibili.com/platform/upload-manager/article",
        "content-type": "application/x-www-form-urlencoded",
      },
      body: form.toString(),
    },
    proxy
  );
  const code = Number(result.json?.code ?? -1);
  if (code === 0) return { ok: true, message: "哔哩哔哩稿件已删除", aid };
  const message = String(result.json?.message || result.json?.msg || `HTTP ${result.status}`);
  if (code === -404 || /不存在|已删除/.test(message)) {
    return { ok: true, message: "稿件已不存在（可能已删除）", aid };
  }
  const kind = /登录|csrf|未登录|账号/.test(message) ? "auth" : "platform";
  throw new BiliError(kind, `哔哩哔哩删除稿件失败：${message || "接口可能已改版"}`);
}

export interface ArchiveDetail {
  aid: number;
  archive: Record<string, unknown>;
  videos: Record<string, unknown>[];
}

/** 读取稿件详情（编辑前需要原始字段与 filename）。 */
export async function fetchArchive(
  cookieHeader: string,
  idOrBvid: string,
  proxy = ""
): Promise<ArchiveDetail> {
  const raw = String(idOrBvid || "").trim();
  const aid = await resolveAid(cookieHeader, raw, proxy);
  const query = /^\d+$/.test(raw) ? `aid=${aid}` : `bvid=${encodeURIComponent(raw)}`;
  const result = await call(
    `https://member.bilibili.com/x/web/archive/view?${query}`,
    {
      method: "GET",
      headers: {
        cookie: cookieHeader,
        "user-agent": UA,
        referer: "https://member.bilibili.com/platform/upload/video/frame",
      },
    },
    proxy
  );
  const data = (result.json?.data || {}) as Record<string, unknown>;
  const archive = (data.archive || {}) as Record<string, unknown>;
  const videos = Array.isArray(data.videos) ? (data.videos as Record<string, unknown>[]) : [];
  if (Number(result.json?.code ?? -1) !== 0 || !archive.title || !videos.length) {
    throw new BiliError(
      "platform",
      `读取稿件详情失败：${String(result.json?.message || "接口可能已改版")}`
    );
  }
  return { aid, archive, videos };
}

export interface ArchiveEditPatch {
  title?: string;
  desc?: string;
  tag?: string;
}

/** 编辑视频稿件描述信息：POST member.bilibili.com/x/vu/web/edit。 */
export async function editArchive(
  cookieHeader: string,
  idOrBvid: string,
  patch: ArchiveEditPatch,
  proxy = ""
): Promise<{ aid: number; message: string }> {
  const csrf = cookieValue(cookieHeader, "bili_jct");
  if (!csrf) throw new BiliError("auth", "哔哩哔哩登录态缺少 bili_jct，请重新扫码登录");
  const { aid, archive, videos } = await fetchArchive(cookieHeader, idOrBvid, proxy);
  const title = String(patch.title ?? "").trim() || String(archive.title || "");
  const desc = patch.desc !== undefined ? String(patch.desc) : String(archive.desc || "");
  const tag = String(patch.tag ?? "").trim() || String(archive.tag || "");
  const body = {
    aid,
    copyright: Math.trunc(Number(archive.copyright ?? 1)),
    tid: Math.trunc(Number(archive.tid ?? 21)),
    cover: String(archive.cover || ""),
    title,
    tag,
    desc,
    source: String(archive.source || ""),
    dynamic: String(archive.dynamic || ""),
    desc_format_id: Math.trunc(Number(archive.desc_format_id ?? 0)),
    subtitle: archive.subtitle || { open: 0, lan: "" },
    handle_staff: false,
    videos: videos.map((video) => ({
      filename: String(video.filename || ""),
      title: String(video.title || title),
      desc: String(video.desc || ""),
    })),
  };
  const result = await call(
    `https://member.bilibili.com/x/vu/web/edit?csrf=${encodeURIComponent(csrf)}`,
    {
      method: "POST",
      headers: {
        cookie: cookieHeader,
        "user-agent": UA,
        referer: "https://member.bilibili.com/platform/upload/video/frame",
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    },
    proxy
  );
  const code = Number(result.json?.code ?? -1);
  if (code !== 0) {
    const message = String(result.json?.message || result.json?.msg || "接口可能已改版");
    const kind = /登录|csrf|未登录|账号/.test(message) ? "auth" : "platform";
    throw new BiliError(kind, `哔哩哔哩编辑稿件失败：${message}`);
  }
  return { aid, message: "哔哩哔哩稿件信息已更新，需重新审核" };
}

/** 删除图文动态：优先新版创作中心接口，失败回退旧版 rm_dynamic。 */
export async function deleteDynamic(
  cookieHeader: string,
  dynamicId: string,
  proxy = ""
): Promise<{ ok: boolean; message: string }> {
  const csrf = cookieValue(cookieHeader, "bili_jct");
  if (!csrf) throw new BiliError("auth", "哔哩哔哩登录态缺少 bili_jct，请重新扫码登录");
  const id = String(dynamicId || "").trim();
  if (!id) throw new BiliError("content", "缺少哔哩哔哩动态 ID");

  const modern = await call(
    `https://api.bilibili.com/x/dynamic/feed/operate/remove?csrf=${encodeURIComponent(csrf)}&platform=web`,
    {
      method: "POST",
      headers: {
        cookie: cookieHeader,
        "user-agent": UA,
        referer: "https://t.bilibili.com/",
        "content-type": "application/json",
      },
      body: JSON.stringify({ dyn_id_str: id }),
    },
    proxy
  );
  const modernCode = Number(modern.json?.code ?? -1);
  if (modernCode === 0) return { ok: true, message: "哔哩哔哩动态已删除" };
  if (modernCode === 4101144) {
    throw new BiliError("platform", "只能删除自己账号发布的动态");
  }

  const form = new URLSearchParams();
  form.set("dynamic_id", id);
  form.set("csrf", csrf);
  form.set("csrf_token", csrf);
  const legacy = await call(
    "https://api.vc.bilibili.com/dynamic_svr/v1/dynamic_svr/rm_dynamic",
    {
      method: "POST",
      headers: {
        cookie: cookieHeader,
        "user-agent": UA,
        referer: "https://t.bilibili.com/",
        "content-type": "application/x-www-form-urlencoded",
      },
      body: form.toString(),
    },
    proxy
  );
  const legacyCode = Number(legacy.json?.code ?? -1);
  if (legacyCode === 0) return { ok: true, message: "哔哩哔哩动态已删除" };
  if (legacyCode === 500404) return { ok: true, message: "动态已不存在（可能已删除）" };
  const message = String(
    legacy.json?.message ||
      legacy.json?.msg ||
      modern.json?.message ||
      modern.json?.msg ||
      "接口可能已改版"
  );
  const kind = /登录|csrf|未登录|账号/.test(message) ? "auth" : "platform";
  throw new BiliError(kind, `哔哩哔哩删除动态失败：${message}`);
}
