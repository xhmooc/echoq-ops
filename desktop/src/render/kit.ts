/**
 * M2.5 三端适配层：把 design-lab/kit（adapt.js + profiles.json）的设计规则
 * 移植进 Next 版出图管线。
 *
 * 三条硬原则（design-lab/docs/design-system.md「美育系统 v1.1」）：
 *  - 一稿多版，不裁切：每个比例单独起版；
 *  - 一页一个主角：图、标题、数字只选一个；
 *  - 先有内容，再有版式：页数由内容量决定。
 *
 * 平台政策：
 *  - 封面标题不按平台字数裁切（那是发布标题的限制）；封面按画布容量排
 *    「主标题 + 副标题」，超出用 {@link titleLimitWarning} 在草稿页提示；
 *  - 封面不塞目录/页码回顾；
 *  - 标签数量按平台收敛（小红书 8 / 公众号 3 / 抖音 3）；
 *  - 抖音图文 3:4 画布，安全区顶/底各 40px 内不放文字。
 */
import type { CardPage } from "./templates";
import { platformLabel, specOf } from "../core/platform";

export interface PlatformProfile {
  key: string;
  name: string;
  /** 主画布（一稿多版：公众号另有方图 extraCanvas） */
  canvas: { width: number; height: number };
  extraCanvas?: { width: number; height: number };
  titleMax: number;
  perPage: number;
  tagsMax: number;
  /** 文字禁入区（设计 px，画布宽 1080） */
  safe: { top: number; bottom: number };
}

export const PLATFORM_PROFILES: Record<string, PlatformProfile> = {
  xiaohongshu: {
    key: "xiaohongshu",
    name: "小红书",
    canvas: { width: 1080, height: 1440 },
    titleMax: 10,
    perPage: 3,
    tagsMax: 8,
    safe: { top: 0, bottom: 0 },
  },
  wechat_mp: {
    key: "wechat_mp",
    name: "公众号",
    canvas: { width: 1080, height: 460 },
    extraCanvas: { width: 1080, height: 1080 },
    titleMax: 14,
    perPage: 3,
    tagsMax: 3,
    safe: { top: 0, bottom: 0 },
  },
  douyin: {
    key: "douyin",
    name: "抖音",
    // 抖音图文与小红书同为 3:4（1080×1440）；9:16 只用于沉浸式开屏，不作为图文画布。
    canvas: { width: 1080, height: 1440 },
    titleMax: 12,
    perPage: 3,
    tagsMax: 3,
    safe: { top: 40, bottom: 40 },
  },
  bilibili: {
    key: "bilibili",
    name: "哔哩哔哩",
    // 图文动态竖版 3:4，与小红书一致；视频投稿不使用图文画布。
    canvas: { width: 1080, height: 1440 },
    titleMax: 14,
    perPage: 3,
    tagsMax: 6,
    safe: { top: 0, bottom: 0 },
  },
  wechat_channels: {
    key: "wechat_channels",
    name: "微信视频号",
    // 视频号以视频为主，画布仅用于封面预览，沿用竖版。
    canvas: { width: 1080, height: 1440 },
    titleMax: 12,
    perPage: 3,
    tagsMax: 3,
    safe: { top: 0, bottom: 0 },
  },
};

export function platformProfile(platform: unknown): PlatformProfile {
  return PLATFORM_PROFILES[String(platform || "").trim()] || PLATFORM_PROFILES.xiaohongshu;
}

/** 主画布尺寸（按平台自动适配）。 */
export function platformCanvas(platform: unknown): { width: number; height: number } {
  return platformProfile(platform).canvas;
}

/**
 * 平台化精简 pass：封面去目录、标签收敛。
 *
 * 封面标题不再按平台字数上限裁切——平台上限只约束「发布用正文标题」，
 * 封面是视觉排版，按画布容量排（主标题 + 副标题拆行在 media-engine 里完成）。
 * 需要提醒用户时用 {@link titleLimitWarning} 在草稿页提示，绝不砍图上的字。
 */
export function applyPlatformPolicy(pages: CardPage[], platform: unknown): CardPage[] {
  const profile = platformProfile(platform);
  return pages.map((page) => {
    const next: CardPage = { ...page };
    if (next.kind === "cover") {
      // 封面只留主角：不塞目录、不放页码回顾
      next.toc = [];
    }
    next.tags = next.tags.slice(0, profile.tagsMax);
    return next;
  });
}

/** 发布标题超平台规格上限的提示（给草稿页/配图步用，不影响封面排版）。
 *  上限取发布规格 `spec.title_max`（小红书 20 / 抖音 55 / 公众号 64），不是封面容量。 */
export function titleLimitWarning(raw: unknown, platform: unknown): string {
  const spec = specOf(platform);
  const limit = Number(spec.title_max) || 0;
  const chars = Array.from(String(raw || "").trim().replace(/\|/g, ""));
  if (!limit || chars.length <= limit) return "";
  return `标题 ${chars.length} 字超过${platformLabel(platform)}发布上限 ${limit} 字，发布时会被平台截断；封面按画布容量完整排版`;
}

/** 公众号「一稿多版」：横幅 + 方图；其余平台单画布。 */
export function platformCanvasList(platform: unknown): Array<{ width: number; height: number }> {
  const profile = platformProfile(platform);
  return profile.extraCanvas ? [profile.canvas, profile.extraCanvas] : [profile.canvas];
}

/** 一次生成固定覆盖三端（大部分内容要同发三端）。 */
export const ALL_PLATFORMS = ["xiaohongshu", "douyin", "wechat_mp"] as const;

/* --------------------------- M3 动效/视频画幅档案 --------------------------- */

export interface MotionCanvasSpec {
  width: number;
  height: number;
  label: string;
}

/** 动效/图组视频支持的画幅（motion/slideshow API 的 canvas 参数同源维护）。 */
export const MOTION_CANVASES: Record<string, MotionCanvasSpec> = {
  portrait: { width: 1080, height: 1440, label: "竖版 3:4" },
  square: { width: 1080, height: 1080, label: "方图 1:1" },
  wide: { width: 1080, height: 460, label: "公众号头图 2.35:1" },
  landscape: { width: 1920, height: 1080, label: "横版 16:9" },
  story: { width: 1080, height: 1920, label: "抖音竖版 9:16" },
};

export type MotionCanvasKey = keyof typeof MOTION_CANVASES;

/**
 * 每端内容页上限（张数收紧：封面 + 内容页 + 尾页，不把全部文字都摊成图）。
 * 小红书 ≤4 张、抖音 ≤3 张、公众号横幅+方图 2 张，三端一次共 ≤9 张。
 */
export function platformContentLimit(platform: string): number {
  if (platform === "douyin") return 1;
  if (platform === "wechat_mp") return 0;
  return 2;
}
