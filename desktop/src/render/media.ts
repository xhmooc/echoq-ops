/**
 * media.ts — 新出图规范封装：媒材风格 × 自适应排版。
 * 旧模板入口（v2templates / sketch / templates 的 render*Document）统一委托至此，
 * 实现「替换原先的模板」；引擎本体在 media-engine.ts（沙箱原型移植，种子可复现）。
 *
 * 新规范要点：无模板名/页码等内部信息、字少字大字多字小、条目撑满版心、
 * 重点标记、封面钩子（导语仅内容真有钩子句时出现）、尾页单问句、风格化素材。
 */
import type { CardPage } from "./templates";
import { buildMotionScript } from "./motion-scripts";
import { isXhsStyle, renderXhsPage } from "./xhs";
import { isCanvasSketchStyle, renderSketchCanvasPage } from "./sketch-canvas";

/* eslint-disable-next-line @typescript-eslint/no-var-requires */
const engine = require("./media-engine") as {
  renderPageHtml: (page: unknown, style: string, opts?: Record<string, unknown>) => string;
  renderCoverFlexHtml: (
    page: unknown,
    style: string,
    opts: Record<string, unknown>,
    width: number,
    height: number
  ) => string;
  renderArtworkHtml: (
    style: string,
    opts: Record<string, unknown>,
    width: number,
    height: number
  ) => string;
  chunkItems: (items: unknown[], pad?: number, gw?: number) => unknown[][];
  fitFont: (items: unknown[], pad?: number, gw?: number) => number;
  PALETTES: Record<string, unknown>;
};

export type MediaTheme =
  | "paper"
  | "ink"
  | "doodle"
  | "collage"
  | "chalk"
  | "editorial"
  | "v-papernote"
  | "v-knowledge"
  | "v-watercolor"
  | "v-sketch"
  | "memo"
  | "v-flat"
  | "v-marker"
  | "v-sumie"
  | "engrave"
  | "aquarelle";

/** 旧风格键 → 媒材主题（引擎 PALETTES 键）：每个模板独立身份，互不重复。 */
const STYLE_THEME: Record<string, MediaTheme> = {
  // 出图 2.0 六款（结构各按名字走）
  knowledge: "v-knowledge",
  steps: "v-papernote",
  datachart: "paper",
  versus: "ink",
  poster: "doodle",
  caption: "editorial",
  // 旧基线四款
  paper: "v-papernote",
  ink: "ink",
  memo: "memo",
  editorial: "editorial",
  // 手绘系列五款（媒材各自独立）
  "sk-flat": "v-flat",
  "sk-pencil": "v-sketch",
  "sk-marker": "v-marker",
  "sk-sumie": "v-sumie",
  "sk-cutpaper": "collage",
  // 插画风格四款：同样走整页排版（封面/正文/尾页），不再只出一张插画
  "art-chalk": "chalk",
  "art-blueprint": "chalk",
  "art-engrave": "engrave",
  "art-watercolor": "aquarelle",
};

/** 版式 emoji 规范：正式媒材自动清除 emoji；轻松/涂鸦媒材保留。 */
const EMOJI_STRIP = new Set([
  "datachart", "versus", "caption", "memo", "editorial",
  "sk-flat", "sk-pencil", "sk-marker", "sk-sumie", "sk-cutpaper",
  "art-engrave", "art-watercolor",
]);

/** 封面变体：同一材质内进一步区分封面身份（+ 可组合多个变体）。 */
const STYLE_VARIANT: Record<string, string> = {
  steps: "numbers",
  datachart: "chart",
  versus: "vs",
  poster: "stamp",
  caption: "photo",
  editorial: "cream",
  "sk-flat": "photo+flat",
  "sk-pencil": "photo",
  "sk-marker": "photo+burst",
  "sk-sumie": "photo+seal",
  "sk-cutpaper": "",
};

/** 媒材微调：手绘系列各自的画面调性（平涂/马克/水墨）。 */
const STYLE_TINT: Record<string, Record<string, string>> = {
  "sk-flat": { medium: "flat" },
  "sk-pencil": { medium: "pencil" },
  "sk-marker": { medium: "marker" },
  "sk-sumie": { medium: "sumie" },
  // 插画四款沿用既有色系（与单张插画的 ART_THEME 一致）
  "art-chalk": { bg: "#22352C", ink: "#F4F1E4", accent: "#F2D06B" },
  "art-blueprint": { bg: "#1B4F8A", ink: "#F2F6F2", accent: "#BFE0F2" },
  "art-engrave": { bg: "#F3EDE0", ink: "#2C2620", accent: "#8A6A45", mark: "#D9C7A8" },
  "art-watercolor": { bg: "#FBF7EE", ink: "#2E2B28", accent: "#4E7FA6", mark: "#F2C879" },
};

export function mediaThemeForStyle(styleKey: unknown): MediaTheme {
  return STYLE_THEME[String(styleKey || "").trim()] || "paper";
}

/** 页面结构必须与模板名字相符：步骤=编号步骤流 / 数据=大数字信息卡 / 对比=左右分栏 / 大字=巨字宣言 / 图注=引文+解读 */
const STYLE_STRUCTURE: Record<string, string> = {
  steps: "steps",
  datachart: "datachart",
  versus: "versus",
  poster: "poster",
  caption: "caption",
};

export function mediaStructureForStyle(styleKey: unknown): string {
  return STYLE_STRUCTURE[String(styleKey || "").trim()] || "";
}
export interface MediaRenderOptions {
  tint?: Record<string, string>;
  kind?: string;
  seedShift?: number;
  structure?: string;
  variant?: string;
}

const MEDIA_MOTION_CSS = `#motion-bar{position:absolute;left:84px;bottom:max(1.6%,18px);height:6px;width:0;background:rgba(0,0,0,.28);border-radius:3px;z-index:9}`;

/**
 * 单页渲染（与 renderV2Document/renderSketchDocument 同签名语义）。
 * 1080×1440 竖版走完整内页排版；其余画布（宽幅/方图/横版/9:16）走封面横向构图。
 */
export function renderMediaDocument(
  page: CardPage,
  styleKey: string,
  width: number,
  height: number,
  _safe: { top: number; bottom: number } = { top: 0, bottom: 0 },
  motion = false,
  motionDuration = 6,
  motionTemplate = "fade-seq",
  extra: MediaRenderOptions = {}
): string {
  const theme = mediaThemeForStyle(styleKey);
  const key = String(styleKey || "").trim();
  const opts: Record<string, unknown> = {
    tint: { ...(STYLE_TINT[key] || {}), ...(extra.tint || {}) },
    kind: extra.kind,
    seedShift: extra.seedShift,
    structure: extra.structure || mediaStructureForStyle(styleKey),
    variant: extra.variant || STYLE_VARIANT[key] || "",
    noEmoji: EMOJI_STRIP.has(key),
  };
  const portrait = width === 1080 && height === 1440;
  // 小红书图文三款：扁平图表 / 对比测评 / 图注解读（原型产品化，1080×1440）
  if (portrait && isXhsStyle(key)) {
    let html = renderXhsPage(page, key);
    if (motion) {
      const script = buildMotionScript({
        template: motionTemplate,
        duration: motionDuration,
        els: ".m-el",
        title: ".m-title",
        badges: ".chip",
      });
      html = html
        .replace("</head>", `<style>${MEDIA_MOTION_CSS}</style></head>`)
        .replace("</body>", `<div id="motion-bar"></div><script>${script}</script></body>`);
    }
    return html;
  }
  // 手绘五款：canvas 引擎（平涂/铅笔/马克/水墨/剪纸），1080×1440
  if (portrait && isCanvasSketchStyle(key)) {
    return renderSketchCanvasPage(page, key, {
      motion,
      motionDuration,
      motionTemplate,
      seedShift: extra.seedShift,
    });
  }
  let html = portrait
    ? engine.renderPageHtml(page, theme, opts)
    : engine.renderCoverFlexHtml(page, theme, opts, width, height);
  if (motion) {
    const script = buildMotionScript({
      template: motionTemplate,
      duration: motionDuration,
      els: ".m-el",
      title: ".m-title",
      badges: ".chip",
    });
    html = html
      .replace("</head>", `<style>${MEDIA_MOTION_CSS}</style></head>`)
      .replace("</body>", `<div id="motion-bar"></div><script>${script}</script></body>`);
  }
  return html;
}

/** 自适应分页：按内容体积决定每页条数（字多字少自动调整），供 buildCardPages 使用。 */
export function mediaChunkItems<T extends { text?: string }>(items: T[]): T[][] {
  return engine.chunkItems(items, 0, 1) as T[][];
}

/** art-* 正文插画风格 → 新插画语言（种子场景 + 各自色系）。 */
const ART_THEME: Record<string, { theme: MediaTheme; tint?: Record<string, string> }> = {
  "art-chalk": { theme: "chalk", tint: { bg: "#22352C", ink: "#F4F1E4", accent: "#F2D06B" } },
  "art-blueprint": { theme: "chalk", tint: { bg: "#1B4F8A", ink: "#F2F6F2", accent: "#BFE0F2" } },
  "art-engrave": { theme: "editorial", tint: { bg: "#F3EDE0", ink: "#2C2620", accent: "#8A6A45" } },
  "art-watercolor": { theme: "v-watercolor", tint: { bg: "#FBF7EE", ink: "#2E2B28", accent: "#4E7FA6" } },
};

/** 正文插画渲染（art-* 全部改造到新插画语言）。 */
export function renderMediaArtwork(
  styleKey: string,
  width: number,
  height: number,
  variant = 0,
  key = "art"
): string {
  const cfg = ART_THEME[String(styleKey || "").trim()] || ART_THEME["art-watercolor"];
  return engine.renderArtworkHtml(
    cfg.theme,
    { tint: cfg.tint, seedShift: Math.trunc(Number(variant) || 0), key },
    width,
    height
  );
}
