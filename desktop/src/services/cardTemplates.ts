/**
 * 定时任务配图模板选择。
 *
 * 每轮任务选一次模板，该轮所有草稿共用同一套模板：同一篇里的多页天然一致，
 * 不同轮次之间会变化。支持 fixed（固定模板）与 random（每次随机，默认）两种模式。
 *
 * 回退绝不静默：任何「配置的 key 不在池内」都会在 fallback / fallback_reason
 * / ignored 里显式标注，用户和运行记录都能看到自己选错了。
 */
import { V2_STYLES } from "../render/v2templates";
import { CARD_STYLES } from "../render/templates";
import { SKETCH_STYLES } from "../render/sketch";

export type TemplateMode = "random" | "fixed";

export interface TemplateChoice {
  mode: TemplateMode;
  style: string;
  /** 本次实际可选的池子，便于运行记录回看 */
  pool: string[];
  /** 是否发生了回退（配置的模板不可用时为 true） */
  fallback: boolean;
  /** 回退原因（人话）；未回退时为空字符串 */
  fallback_reason: string;
  /** 被忽略的非法配置项（拼错的 key / 不在池内的池成员），用于提示用户 */
  ignored: string[];
}

/** 可用模板池：v2 信息流 + 排版模板 + 手绘风格。 */
export const TEMPLATE_POOL: string[] = [
  ...V2_STYLES.map((item) => item.key),
  ...CARD_STYLES.map((item) => item.key),
  ...SKETCH_STYLES.map((item) => item.key),
];

export const DEFAULT_TEMPLATE = TEMPLATE_POOL[0] || "paper";

function normalizeMode(value: unknown): TemplateMode {
  return String(value ?? "").trim().toLowerCase() === "fixed" ? "fixed" : "random";
}

/**
 * 决定本次任务使用哪个模板。
 *
 * - mode=fixed：用 `style`，未指定或不在池内时回落默认模板（并给出 fallback 原因）；
 * - mode=random（默认）：从 `pool`（缺省为全部可用模板）里随机取一个。
 *
 * `pick` 可注入，便于测试避免随机性。
 */
export function chooseTemplate(
  config: Record<string, unknown>,
  pick: (size: number) => number = (size) => Math.floor(Math.random() * size)
): TemplateChoice {
  const mode = normalizeMode(config.card_style_mode);
  const rawPool = ((config.card_style_pool as unknown[]) || [])
    .map((item) => String(item || "").trim())
    .filter(Boolean);
  const validPool = rawPool.filter((item) => TEMPLATE_POOL.includes(item));
  const ignored = rawPool.filter((item) => !TEMPLATE_POOL.includes(item));
  const pool = validPool.length ? validPool : TEMPLATE_POOL;

  if (mode === "fixed") {
    const style = String(config.card_style || "").trim();
    if (style && TEMPLATE_POOL.includes(style)) {
      return {
        mode,
        style,
        pool,
        fallback: false,
        fallback_reason: "",
        ignored,
      };
    }
    const reason = style
      ? `模板「${style}」不在可用模板池内，已回退到默认模板「${DEFAULT_TEMPLATE}」`
      : `未配置固定模板，已回退到默认模板「${DEFAULT_TEMPLATE}」`;
    return {
      mode,
      style: DEFAULT_TEMPLATE,
      pool,
      fallback: true,
      fallback_reason: reason,
      ignored: style ? [...ignored, style] : ignored,
    };
  }
  // 池内条目全被过滤：明确告知回退，而不是静默从默认池里抽。
  if (rawPool.length && !validPool.length) {
    return {
      mode,
      style: DEFAULT_TEMPLATE,
      pool,
      fallback: true,
      fallback_reason: `配置的模板池没有可用模板，已回退到默认模板「${DEFAULT_TEMPLATE}」`,
      ignored,
    };
  }
  const index = Math.min(pool.length - 1, Math.max(0, Math.trunc(pick(pool.length))));
  return {
    mode,
    style: pool[index],
    pool,
    fallback: ignored.length > 0,
    fallback_reason: ignored.length
      ? `模板池中「${ignored.join("、")}」不在可用模板池内，已忽略`
      : "",
    ignored,
  };
}
