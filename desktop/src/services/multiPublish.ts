/**
 * 多平台分发：一篇内容按账号所在平台拆分入队。
 *
 * 同平台直接入队；跨平台先复制一份目标平台草稿再入队，worker 才能按目标平台
 * 选适配器，而不是被「草稿属于 X，账号属于 Y」拦住。公众号副本默认只存草稿箱。
 */
import { now } from "../core/config";
import { execute, queryOne } from "../core/db";
import { normalizePlatform, specForMedia } from "../core/platform";
import { createManual, getDraft, updateDraft } from "./drafts";
import { enqueueTargets } from "./queue";

/** 账号按平台分组。 */
function groupAccountsByPlatform(accountIds: number[]): Map<string, number[]> {
  const groups = new Map<string, number[]>();
  const ids = [...new Set(accountIds.filter((item) => Number.isFinite(item) && item > 0))];
  for (const id of ids) {
    const row = queryOne<{ platform: string }>("SELECT platform FROM accounts WHERE id = ?", id);
    if (!row) throw Object.assign(new Error(`账号不存在: ${id}`), { status: 400 });
    const platform = normalizePlatform(row.platform || "xiaohongshu");
    const list = groups.get(platform) || [];
    list.push(id);
    groups.set(platform, list);
  }
  return groups;
}

/** 同一份内容分发到其它平台时只保留一个副本，重复发布先更新内容再入队。 */
function platformCopyDraftId(source: Record<string, unknown>, target: string): number {
  const marker = `多平台分发自草稿 #${Number(source.id)}`;
  const spec = specForMedia(target, String(source.media_type || "image"));
  const fields = {
    title: String(source.title || ""),
    desc: String(source.desc || ""),
    topics: source.topics,
    images: Array.isArray(source.images) ? source.images : [],
    body_md: String(source.body_md || ""),
    body_html: String(source.body_html || ""),
    wx_theme: String(source.wx_theme || ""),
  };
  const existing = queryOne<{ id: number; status: string }>(
    "SELECT id, status FROM drafts WHERE platform = ? AND source_note = ? ORDER BY id DESC LIMIT 1",
    target,
    marker
  );
  if (existing && existing.status !== "published") {
    /* content_type 不在 updateDraft 的白名单里，先按目标内容类型落库再更新正文。 */
    execute("UPDATE drafts SET content_type = ?, updated_at = ? WHERE id = ?", spec.key, now(), existing.id);
    updateDraft(existing.id, fields);
    return existing.id;
  }
  const created = createManual({
    ...fields,
    visibility: Number(source.visibility || 0),
    media_type: String(source.media_type || "image"),
    topic_id: source.topic_id ? Number(source.topic_id) : null,
    source_note: marker,
    platform: target,
    content_type: spec.key,
  });
  return Number(created.id);
}

export function enqueueAcrossPlatforms(
  draftId: number,
  accountIds: number[],
  scheduledAt: unknown,
  action = ""
): Record<string, unknown>[] {
  const source = getDraft(draftId);
  const platform = normalizePlatform(String(source.platform || ""));
  const plans: Array<{ draftId: number; ids: number[]; action: string }> = [];
  for (const [target, ids] of groupAccountsByPlatform(accountIds)) {
    if (target === platform) {
      plans.push({ draftId, ids, action });
      continue;
    }
    plans.push({
      draftId: platformCopyDraftId(source, target),
      ids,
      action: target === "wechat_mp" ? action || "draft" : action,
    });
  }
  const jobs: Record<string, unknown>[] = [];
  for (const plan of plans) {
    jobs.push(...enqueueTargets(plan.draftId, plan.ids, scheduledAt, plan.action));
  }
  /* 原草稿平台没有对应账号时，任务都落在副本上：源草稿也标成已入队，
     避免内容库里同一篇内容看起来「没发布」。 */
  if (!plans.some((plan) => plan.draftId === draftId)) {
    execute(
      "UPDATE drafts SET status='queued', updated_at=? WHERE id=? AND status != 'published'",
      now(),
      draftId
    );
  }
  return jobs;
}
