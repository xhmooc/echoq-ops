/**
 * 微信视频号适配器：登录态检查 + 浏览器自动化发布。
 */
import { log } from "../../core/log";
import {
  deleteChannelsPost,
  editChannelsPost,
  publishChannels,
  verifyChannelsLogin,
  type ChannelsEditInput,
  type ChannelsOutcome,
} from "./publish";

export interface ChannelsSessionCheck {
  ok: boolean;
  message: string;
  nickname?: string;
  red_id?: string;
  user_id?: string;
  avatar?: string;
}

export async function checkSession(
  session: Record<string, unknown>,
  proxy = ""
): Promise<ChannelsSessionCheck> {
  const result = await verifyChannelsLogin(session, proxy);
  return {
    ok: result.ok,
    message: result.message,
    nickname: result.nickname || String(session.nickname || ""),
    red_id: String(session.red_id || session.user_id || ""),
    user_id: String(session.user_id || ""),
    avatar: String(session.avatar || ""),
  };
}

export async function publish(
  session: Record<string, unknown>,
  payload: Record<string, unknown>,
  proxy = ""
): Promise<ChannelsOutcome> {
  log.info(`微信视频号：开始自动化发布「${String(payload.title || "").slice(0, 30)}」`);
  const outcome = await publishChannels(session, payload, proxy);
  log.info(`微信视频号发布结果：${outcome.ok ? "成功" : "失败"} / ${outcome.message}`);
  return outcome;
}

export async function deletePublished(
  session: Record<string, unknown>,
  remoteId: string,
  options: { title?: string; desc?: string } = {},
  proxy = ""
): Promise<{ ok: boolean; message: string; kind?: string }> {
  log.info(`微信视频号：开始删除作品「${String(options.title || remoteId).slice(0, 30)}」`);
  const outcome = await deleteChannelsPost(session, remoteId, options, proxy);
  log.info(`微信视频号删除结果：${outcome.ok ? "成功" : "失败"} / ${outcome.message}`);
  return { ok: outcome.ok, message: outcome.message, kind: outcome.kind };
}

export async function editPublished(
  session: Record<string, unknown>,
  remoteId: string,
  patch: ChannelsEditInput,
  options: { title?: string; desc?: string } = {},
  proxy = ""
): Promise<ChannelsOutcome> {
  log.info(`微信视频号：开始修改作品「${String(options.title || remoteId).slice(0, 30)}」`);
  const outcome = await editChannelsPost(session, remoteId, patch, options, proxy);
  log.info(`微信视频号修改结果：${outcome.ok ? "成功" : "失败"} / ${outcome.message}`);
  return outcome;
}
