/**
 * 已发布指标的纯规则：不依赖数据库，便于单元测试与复用。
 *
 * 指标语义与 Python 版保持一致：null 表示平台未返回，不能当成 0。
 */

export interface NoteMetrics {
  views: number | null;
  likes: number | null;
  comments: number | null;
  collects: number | null;
  /** 抖音等平台会返回分享数；旧平台没有该字段时为 undefined。 */
  shares?: number | null;
}

export function hasAnyMetric(metrics: NoteMetrics): boolean {
  return [metrics.views, metrics.likes, metrics.comments, metrics.collects, metrics.shares].some(
    (value) => value !== null && value !== undefined
  );
}

/** 本地日期（YYYY-MM-DD），趋势表按抓取当天归档。 */
export function localDay(stampSeconds = Math.floor(Date.now() / 1000)): string {
  const date = new Date(stampSeconds * 1000);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export interface HealthResult {
  state: "unknown" | "zero_views" | "normal";
  note: string;
}

/**
 * health_state 规则：
 * - 四项指标全为 null：unknown（平台没返回，或还没同步过）
 * - 有指标但浏览量为 0 且互动全为 0：zero_views（发布成功但无人看到）
 * - 其余有数据的情况：normal
 */
export function computeHealthState(metrics: NoteMetrics): HealthResult {
  if (!hasAnyMetric(metrics)) {
    return { state: "unknown", note: "平台未返回浏览/互动指标" };
  }
  const views = metrics.views ?? 0;
  const engagement =
    (metrics.likes ?? 0) +
    (metrics.comments ?? 0) +
    (metrics.collects ?? 0) +
    (metrics.shares ?? 0);
  if (views === 0 && engagement === 0) {
    return { state: "zero_views", note: "有指标但浏览量与互动均为 0" };
  }
  return { state: "normal", note: "" };
}
