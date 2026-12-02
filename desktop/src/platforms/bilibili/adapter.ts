/**
 * 哔哩哔哩适配器：登录态检查 + 视频投稿 / 图文动态。
 *
 * 视频：ffmpeg 抽封面 → 上传封面 → upos 上传视频 → /x/vu/web/add/v3 投稿。
 * 图文：逐张上传动态图片 → dynamic_svr 创建图文动态。
 * 失败返回中文原因，不写伪造记录。
 */
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { ASSETS_DIR, DATA_DIR, DESIGN_DIR, TMP_DIR, UPLOAD_DIR } from "../../core/config";
import { log } from "../../core/log";
import { validateDraft } from "../../core/platform";
import { ffmpegPath } from "../../render/ffmpeg";
import { captureTextEvidence } from "../../services/evidence";
import {
  BiliError,
  addVideo,
  createDynamic,
  deleteArchive,
  deleteDynamic,
  editArchive,
  nav,
  uploadCover,
  uploadDynamicImage,
  uploadVideoFile,
} from "./api";

const execFileAsync = promisify(execFile);

export interface BiliPublishOutcome {
  ok: boolean;
  message: string;
  result: Record<string, unknown>;
  kind?: string;
}

function withinDataDir(file: string): boolean {
  const base = path.resolve(DATA_DIR);
  const target = path.resolve(file);
  return target === base || target.startsWith(base + path.sep);
}

/** 把 /assets、/designs、/uploads 路径映射回本地文件。 */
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

function cookieHeaderOf(session: Record<string, unknown>): string {
  const header = String(session.cookie_header || "").trim();
  if (header) return header;
  const cookies = Array.isArray(session.cookies) ? session.cookies : [];
  return cookies
    .map((item) => {
      const row = item as { name?: string; value?: string };
      return row.name ? `${row.name}=${row.value ?? ""}` : "";
    })
    .filter(Boolean)
    .join("; ");
}

export async function checkSession(
  session: Record<string, unknown>,
  proxy = ""
): Promise<{ ok: boolean; message: string; nickname?: string; red_id?: string; user_id?: string; avatar?: string }> {
  const cookieHeader = cookieHeaderOf(session);
  if (!cookieHeader) return { ok: false, message: "哔哩哔哩登录态不存在，请重新扫码登录" };
  try {
    const profile = await nav(cookieHeader, proxy);
    if (!profile.ok) return { ok: false, message: profile.message };
    return {
      ok: true,
      message: "登录态正常",
      nickname: profile.nickname,
      red_id: profile.user_id,
      user_id: profile.user_id,
      avatar: profile.avatar,
    };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof BiliError ? error.message : "哔哩哔哩登录态检查失败，请稍后重试",
    };
  }
}

/** ffmpeg 抽首帧作为投稿封面（B站投稿必需）。 */
async function extractCover(videoPath: string): Promise<string> {
  fs.mkdirSync(TMP_DIR, { recursive: true });
  const out = path.join(
    TMP_DIR,
    `bili-cover-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`
  );
  try {
    await execFileAsync(ffmpegPath(), [
      "-y",
      "-ss",
      "0",
      "-i",
      videoPath,
      "-frames:v",
      "1",
      "-q:v",
      "2",
      out,
    ]);
  } catch (error) {
    throw new BiliError(
      "content",
      `视频封面截取失败：${error instanceof Error ? error.message : String(error)}`
    );
  }
  if (!fs.existsSync(out) || fs.statSync(out).size === 0) {
    throw new BiliError("content", "视频封面截取失败，请确认视频文件可用");
  }
  return out;
}

export async function publish(
  session: Record<string, unknown>,
  payload: Record<string, unknown>,
  proxy = ""
): Promise<BiliPublishOutcome> {
  const title = String(payload.title || "").trim();
  const desc = String(payload.desc || "").trim();
  const images = Array.isArray(payload.images) ? payload.images.map((item) => String(item)) : [];
  const mediaType = String(payload.media_type || "image");
  const contentType = String(payload.content_type || (mediaType === "video" ? "video" : "image_text"));
  const problems = validateDraft("bilibili", { title, desc, images, media_type: mediaType }, contentType);
  if (problems.length) {
    return { ok: false, message: problems.join("；"), result: { stage: "validate" }, kind: "content" };
  }
  const cookieHeader = cookieHeaderOf(session);
  if (!cookieHeader) {
    return { ok: false, message: "哔哩哔哩登录态不存在，请重新扫码登录", result: { stage: "auth" }, kind: "auth" };
  }
  const topics = (Array.isArray(payload.topics) ? payload.topics : [])
    .map((item) => String(item || "").replace(/^#/, "").trim())
    .filter(Boolean);
  const onlySelf = Number(payload.type ?? 0) === 1;

  try {
    if (contentType === "video") {
      const videoSrc = String(payload.video || images[0] || "");
      const videoPath = resolveLocalAsset(videoSrc);
      if (!videoPath) throw new BiliError("content", `视频文件不存在：${videoSrc || "空路径"}`);
      const coverPath = await extractCover(videoPath);
      let coverUrl = "";
      try {
        coverUrl = await uploadCover(cookieHeader, coverPath, proxy);
      } finally {
        try {
          fs.unlinkSync(coverPath);
        } catch {
          /* 临时封面清理失败不影响后续 */
        }
      }
      if (!coverUrl) throw new BiliError("platform", "封面上传没有返回地址，接口可能已改版");
      const uploaded = await uploadVideoFile(cookieHeader, videoPath, proxy);
      const data = await addVideo(
        cookieHeader,
        {
          title,
          desc,
          tag: topics.slice(0, 10).join(",") || "应声",
          filename: uploaded.filename,
          cover: coverUrl,
          onlySelf,
        },
        proxy
      );
      return {
        ok: true,
        message: "哔哩哔哩投稿已提交，审核通过后可在创作中心查看",
        result: {
          platform: "bilibili",
          stage: "add_video",
          aid: data.aid ?? 0,
          bvid: data.bvid ?? "",
          remote_note_id: String(data.aid || data.bvid || ""),
        },
      };
    }

    // 图文动态
    const files: string[] = [];
    for (const src of images) {
      const file = resolveLocalAsset(src);
      if (!file) throw new BiliError("content", `图片文件不存在：${src || "空路径"}`);
      files.push(file);
    }
    if (!files.length) throw new BiliError("content", "B站图文动态至少需要 1 张图片");
    const pics: Array<{ url: string; width: number; height: number }> = [];
    for (const file of files) {
      pics.push(await uploadDynamicImage(cookieHeader, file, proxy));
    }
    const text = topics.length
      ? `${desc}\n${topics.map((tag) => `#${tag}#`).join(" ")}`
      : desc;
    const dynamicId = await createDynamic(
      cookieHeader,
      { title: title && title !== desc ? title : "", content: text, pics },
      proxy
    );
    return {
      ok: true,
      message: "哔哩哔哩图文动态已发布",
      result: {
        platform: "bilibili",
        stage: "create_dynamic",
        dynamic_id: dynamicId,
        remote_note_id: dynamicId,
      },
    };
  } catch (error) {
    const reason =
      error instanceof BiliError
        ? error
        : new BiliError("platform", "哔哩哔哩发布请求异常，请稍后重试（详见日志）");
    log.error(
      `哔哩哔哩发布失败: ${error instanceof Error ? error.stack : String(error)}`
    );
    const evidence = captureTextEvidence(
      { platform: "bilibili", error: reason.message },
      {
        message: reason.message,
        kind: reason.kind,
        stack: error instanceof Error ? error.stack || "" : String(error),
        content_type: contentType,
      }
    );
    return {
      ok: false,
      message: reason.message,
      result: { stage: "publish", action: contentType, evidence },
      kind: reason.kind,
    };
  }
}

function isDynamicId(value: string, noteType = ""): boolean {
  if (noteType === "image_text" || noteType === "image") return true;
  if (noteType === "video") return false;
  return /^\d{16,}$/.test(String(value || ""));
}

/** 删除已发布内容：视频走稿件删除，图文动态走动态删除。 */
export async function deletePublished(
  session: Record<string, unknown>,
  remoteId: string,
  proxy = "",
  noteType = ""
): Promise<{ ok: boolean; message: string; kind?: string }> {
  const cookieHeader = cookieHeaderOf(session);
  if (!cookieHeader) {
    return { ok: false, message: "哔哩哔哩登录态不存在，请重新扫码登录", kind: "auth" };
  }
  try {
    const outcome = isDynamicId(remoteId, noteType)
      ? await deleteDynamic(cookieHeader, remoteId, proxy)
      : await deleteArchive(cookieHeader, remoteId, proxy);
    return { ok: true, message: outcome.message };
  } catch (error) {
    log.error(`哔哩哔哩删除失败: ${error instanceof Error ? error.stack : String(error)}`);
    return {
      ok: false,
      message:
        error instanceof BiliError ? error.message : "哔哩哔哩删除失败，请稍后重试（详见日志）",
      kind: error instanceof BiliError ? error.kind : "platform",
    };
  }
}

export interface BiliEditInput {
  title?: string;
  desc?: string;
  topics?: string[];
  note_type?: string;
  images?: string[];
}

/**
 * 修改已发布内容。
 * - 视频：调用创作中心稿件编辑接口，只改标题/简介/标签。
 * - 图文动态：旧版动态接口不支持原地编辑，采用「先发新、再删旧」的方式，
 *   任一步失败都会返回真实原因，不写伪造成功。
 */
export async function editPublished(
  session: Record<string, unknown>,
  remoteId: string,
  input: BiliEditInput,
  proxy = ""
): Promise<{
  ok: boolean;
  message: string;
  kind?: string;
  remote_note_id?: string;
  result: Record<string, unknown>;
}> {
  const cookieHeader = cookieHeaderOf(session);
  if (!cookieHeader) {
    return {
      ok: false,
      message: "哔哩哔哩登录态不存在，请重新扫码登录",
      kind: "auth",
      result: { stage: "edit" },
    };
  }
  const topics = (Array.isArray(input.topics) ? input.topics : [])
    .map((item) => String(item || "").replace(/^#/, "").trim())
    .filter(Boolean);
  try {
    if (!isDynamicId(remoteId, String(input.note_type || ""))) {
      const outcome = await editArchive(
        cookieHeader,
        remoteId,
        {
          title: input.title,
          desc: input.desc,
          tag: topics.slice(0, 10).join(",") || undefined,
        },
        proxy
      );
      return {
        ok: true,
        message: outcome.message,
        remote_note_id: remoteId,
        result: { platform: "bilibili", stage: "edit_archive", aid: outcome.aid },
      };
    }

    // 图文动态：需要本地原图才能重发。
    const files: string[] = [];
    for (const src of Array.isArray(input.images) ? input.images : []) {
      const file = resolveLocalAsset(String(src || ""));
      if (file) files.push(file);
    }
    if (!files.length) {
      return {
        ok: false,
        message: "B站图文动态不支持原地修改，且本地缺少原图，请到创作中心修改或删除后重发",
        kind: "content",
        result: { stage: "edit_dynamic" },
      };
    }
    const pics: Array<{ url: string; width: number; height: number }> = [];
    for (const file of files) {
      pics.push(await uploadDynamicImage(cookieHeader, file, proxy));
    }
    const text = topics.length
      ? `${String(input.desc || "")}\n${topics.map((tag) => `#${tag}#`).join(" ")}`
      : String(input.desc || "");
    const title = String(input.title || "").trim();
    const newId = await createDynamic(
      cookieHeader,
      { title: title && title !== input.desc ? title : "", content: text, pics },
      proxy
    );
    if (!newId) {
      throw new BiliError("platform", "新的图文动态没有返回动态 ID，已保留旧动态");
    }
    let warning = "";
    try {
      await deleteDynamic(cookieHeader, remoteId, proxy);
    } catch (error) {
      warning =
        error instanceof BiliError
          ? error.message
          : "旧动态删除失败，请到创作中心手动删除旧动态";
      log.warn(`哔哩哔哩图文动态编辑后删除旧动态失败: ${warning}`);
    }
    return {
      ok: true,
      message: warning
        ? `已发布新的图文动态，但${warning}`
        : "B站图文动态已更新（重新发布并删除旧动态）",
      remote_note_id: newId,
      result: {
        platform: "bilibili",
        stage: "edit_dynamic",
        dynamic_id: newId,
        warning,
      },
    };
  } catch (error) {
    log.error(`哔哩哔哩编辑失败: ${error instanceof Error ? error.stack : String(error)}`);
    return {
      ok: false,
      message:
        error instanceof BiliError ? error.message : "哔哩哔哩编辑失败，请稍后重试（详见日志）",
      kind: error instanceof BiliError ? error.kind : "platform",
      result: { stage: "edit" },
    };
  }
}
