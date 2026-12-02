// @ts-nocheck — 出图引擎（媒材风格 × 自适应排版），由沙箱原型移植；类型检查豁免，业务封装见 media.ts
"use strict";
/**
 * 出图排版沙箱（独立原型，不引用产品源码）
 * 规律来源：小红书图文设计规律调研 + design-lab/docs/design-system.md
 *  - 字少字大、字多字小：字号由每页内容量反推，撑满版心（消灭死白）
 *  - 图上不出现模板名/构图号/SECTION/页码等内部信息
 *  - 封面：两层信息（标题+一句话），关键词强调，核心信息进上2/3，无目录
 *  - 尾页：只留收尾问句 + 标签
 *  - 正文字号 ≥36px 底线
 */
// 彩色 emoji 回退：主标题也必须用彩色 emoji，不能落到黑白符号字形（? 方块）
const EMOJI_FONTS = '"Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji"';
const SANS = `"Microsoft YaHei","PingFang SC",${EMOJI_FONTS},sans-serif`;
const nodePath = require("node:path");
const nodeFs = require("node:fs");
const { pathToFileURL } = require("node:url");
// 字体目录：兼容 dist/render、src/render 与沙箱布局
const FONT_DIR = [
  nodePath.join(__dirname, "fonts"),
  nodePath.join(__dirname, "../../assets/fonts"),
  nodePath.join(__dirname, "../../../assets/fonts"),
].find((d) => nodeFs.existsSync(d)) || nodePath.join(__dirname, "fonts");

/* 开源字体本地加载（SIL OFL，下载后离线渲染） */
const FONT_FILES = {
  "ZCOOL QingKe HuangYou": "ZCOOLQingKeHuangYou-Regular.ttf", // 站酷庆科黄油体：马克笔厚圆
  "Ma Shan Zheng": "MaShanZheng-Regular.ttf",                  // 马善政毛笔楷书：手写笔触
};
function fontFaces(st) {
  return (st.fonts || []).map((f) => {
    const file = FONT_FILES[f];
    if (!file) return "";
    return `@font-face{font-family:"${f}";src:url("${pathToFileURL(nodePath.join(FONT_DIR, file)).href}") format("truetype");font-display:block;}`;
  }).join("\n");
}

/* --------------------------- 风格体系 ---------------------------
 * Style × Layout 正交（baoyu-xhs-images）：视觉风格与信息密度解耦
 * 媒材笔触规则（anidoodle）：手绘抖动按标题种子可复现
 * 反 AI slop（huashu-design）：衬线 display、细线规则线、拒绝通用圆角卡
 */
const PALETTES = {
  paper:     { bg: "#f7f4ee", ink: "#22262b", soft: "#6b7280", accent: "#e8503a", chip: "#22262b", mark: "#ffd400", motif: "", theme: "flat" },
  ink:       { bg: "#221c17", ink: "#f6efe2", soft: "#b3a58e", accent: "#f2b544", chip: "#f6efe2", mark: "#8a6d1f", motif: "star", theme: "flat" },
  doodle:    { bg: "#f6efdf", ink: "#33302b", soft: "#7a6f5d", accent: "#e2573f", chip: "#33302b", mark: "#ffd85e", motif: "hand-star", theme: "wobble",
    fonts: ["ZCOOL QingKe HuangYou", "Ma Shan Zheng"],
    display: '"ZCOOL QingKe HuangYou","KaiTi","楷体",sans-serif',
    bodyFont: '"ZCOOL QingKe HuangYou","KaiTi","楷体",sans-serif' },
  collage:   { bg: "#e9e0cd", ink: "#2f2b26", soft: "#6d6250", accent: "#d94f36", chip: "#2f2b26", mark: "#f6e27a", motif: "triangle", theme: "torn", itemPad: 64 },
  chalk:     { bg: "#28352b", ink: "#f2efe4", soft: "#b3bfae", accent: "#f2c14e", chip: "#f2efe4", mark: "#f2c14e", motif: "hand-arrow", theme: "chalk",
    fonts: ["Ma Shan Zheng"],
    glyphW: 1.15,
    display: '"Ma Shan Zheng","KaiTi","楷体",serif',
    bodyFont: '"Ma Shan Zheng","KaiTi","楷体",serif' },
  editorial: { bg: "#faf8f3", ink: "#1c1b19", soft: "#6f6a61", accent: "#b0413e", chip: "#1c1b19", mark: "#f3d9a4", motif: "arrow", theme: "editorial", display: '"Source Han Serif SC","Noto Serif SC","SimSun",serif', bodyFont: '"Source Han Serif SC","Noto Serif SC","SimSun",serif' },
  /* 插画风格独立媒材：单线雕刻 / 水彩笔（不能和排版模板共用主题） */
  engrave:   { bg: "#F3EDE0", ink: "#2C2620", soft: "#6F6250", accent: "#8A6A45", chip: "#2C2620", mark: "#D9C7A8", motif: "", theme: "engrave",
    display: '"Source Han Serif SC","Noto Serif SC","SimSun",serif', bodyFont: '"Source Han Serif SC","Noto Serif SC","SimSun",serif' },
  aquarelle: { bg: "#FBF7EE", ink: "#2E2B28", soft: "#6F675C", accent: "#4E7FA6", chip: "#2E2B28", mark: "#F2C879", motif: "", theme: "aquarelle" },
  /* —— 产品四系列 × 新规范转换（各取一个代表模板） —— */
  "v-papernote": { bg: "#FAF4E2", ink: "#33302B", soft: "#7A6F5D", accent: "#C0492B", chip: "#33302B", mark: "#F9D65C", motif: "", theme: "note",
    fonts: ["Ma Shan Zheng"], glyphW: 1.12,
    display: '"Ma Shan Zheng","KaiTi",serif', bodyFont: '"Ma Shan Zheng","KaiTi",serif' },
  "v-knowledge": { bg: "#E9E5DB", ink: "#2E2B26", soft: "#6F6A61", accent: "#D6453D", chip: "#2E2B26", mark: "#F7E27A", motif: "", theme: "card" },
  "v-watercolor": { bg: "#FBF7F0", ink: "#2B2A28", soft: "#6F675C", accent: "#4E7FA6", chip: "#2B2A28", mark: "#F6E2A0", motif: "", theme: "wash" },
  "v-sketch": { bg: "#F4EFE6", ink: "#33302A", soft: "#7A7263", accent: "#D06A46", chip: "#33302A", mark: "#F7DC8C", motif: "hand-star", theme: "sketch" },
};

/* —— 种子化随机（同稿同种子，逐像素可复现） —— */
function hashSeed(str) {
  let h = 2166136261 >>> 0;
  for (const ch of String(str)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* —— 手绘笔触（anidoodle 式：线条即函数） —— */
function wobblePath(rnd, x1, x2, y, amp, segs) {
  let d = `M ${x1} ${(y + (rnd() - 0.5) * amp).toFixed(1)}`;
  for (let i = 1; i <= segs; i += 1) {
    const x = x1 + ((x2 - x1) * i) / segs;
    d += ` L ${x.toFixed(1)} ${(y + (rnd() - 0.5) * amp).toFixed(1)}`;
  }
  return d;
}
function handStroke(width, st, seed, { h = 28, color, sw = 11, amp = 5 } = {}) {
  const rnd = mulberry32(seed);
  return `<svg width="${width}" height="${h}" style="display:block;"><path d="${wobblePath(rnd, 8, width - 8, h / 2, amp, 9)}" stroke="${color || st.accent}" stroke-width="${sw}" stroke-linecap="round" fill="none"/></svg>`;
}
function handStar(size, st, seed) {
  const rnd = mulberry32(seed + 7);
  const c = size / 2;
  let d = "";
  for (let i = 0; i < 10; i += 1) {
    const r = (i % 2 === 0 ? size * 0.46 : size * 0.18) + (rnd() - 0.5) * size * 0.06;
    const a = (Math.PI * 2 * i) / 10 - Math.PI / 2;
    d += `${i ? "L" : "M"} ${(c + Math.cos(a) * r).toFixed(1)} ${(c + Math.sin(a) * r).toFixed(1)} `;
  }
  return `<svg width="${size}" height="${size}" style="display:block;"><path d="${d}Z" stroke="${st.accent}" stroke-width="${size * 0.07}" stroke-linejoin="round" fill="none"/></svg>`;
}
/* —— 代码原生插画（水彩晕染 + 铅笔线稿，媒材=插画风格/手绘插图） —— */
function illoScene(st, seed, w, h, density = 1, kindOverride) {
  const rnd = mulberry32(seed);
  const rc = (a, b) => a + rnd() * (b - a);
  const s = Math.min(w, h);
  // 媒材调性：平涂=干净色块无排线 / 马克=粗笔浓色 / 水墨=灰调晕染 / 铅笔淡彩=默认
  const med = st.medium || "";
  const isFlat = med === "flat", isMarker = med === "marker", isSumie = med === "sumie";
  const warm = st.theme === "sketch" && !isFlat;
  // 自然色板（水彩/淡彩，冷暖两套；平涂/水墨按媒材改调）
  let sky1 = warm ? "#f5dfc0" : "#cfe4f2";
  let sky2 = warm ? "#faf2e2" : "#eef6f2";
  let sun = "#f6c96b";
  let hill = warm ? "#dbbf94" : "#a9c593";
  let ground = warm ? "#e6d2ab" : "#c1d7a6";
  let leaf1 = warm ? "#c99f6c" : "#7fae72";
  let leaf2 = warm ? "#b7895a" : "#5d8b55";
  let trunk = "#9c7a56";
  let roof = warm ? "#c97f5a" : "#c96f52";
  if (isFlat) { sky1 = "#bfe3f2"; sky2 = "#e9f6ef"; sun = "#ffc93c"; hill = "#83c283"; ground = "#b5dfae"; leaf1 = "#4f9e57"; leaf2 = "#3b7f45"; trunk = "#8a5f3c"; roof = "#e8623f"; }
  if (isSumie) { sky1 = "#e6e2d8"; sky2 = "#f2efe8"; sun = "#cfc9bb"; hill = "#b3ada0"; ground = "#d9d4c8"; leaf1 = "#a29b8c"; leaf2 = "#8b8475"; trunk = "#77705f"; roof = "#98917f"; }
  const stroke = st.ink;
  const sw = isMarker ? Math.max(4.4, s * 0.016) : isSumie ? Math.max(2.6, s * 0.0085) : st.theme === "sketch" ? Math.max(2.4, s * 0.0075) : Math.max(3, s * 0.011);
  const stDraw = (st.theme === "sketch" && !isFlat) ? Object.assign({}, st, { ink: "#57514a" }) : st;
  const uid = `i${(seed % 99991).toString(36)}`;
  const P = [];
  P.push(`<defs>
    <clipPath id="${uid}c"><rect x="0" y="0" width="${w}" height="${h}" rx="${(s * 0.05).toFixed(0)}"/></clipPath>
    <linearGradient id="${uid}sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky1}"/><stop offset="1" stop-color="${sky2}"/></linearGradient>
    <filter id="${uid}p"><feTurbulence type="fractalNoise" baseFrequency="0.028" numOctaves="2" seed="${seed % 71}" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="${isMarker ? 7.6 : isSumie ? 6.2 : 5.2}"/></filter>
    <filter id="${uid}g"><feTurbulence type="fractalNoise" baseFrequency="0.5" numOctaves="2" seed="${seed % 37}"/></filter>
    <filter id="${uid}b"><feGaussianBlur stdDeviation="${Math.round(s * 0.035)}"/></filter>
    <pattern id="${uid}h" width="17" height="17" patternUnits="userSpaceOnUse" patternTransform="rotate(38)"><line x1="0" y1="0" x2="0" y2="17" stroke="#57514a" stroke-width="1.5" opacity="0.30"/></pattern>
    <pattern id="${uid}h2" width="17" height="17" patternUnits="userSpaceOnUse" patternTransform="rotate(-24)"><line x1="0" y1="0" x2="0" y2="17" stroke="#57514a" stroke-width="1.1" opacity="0.16"/></pattern>
  </defs>`);
  P.push(`<g clip-path="url(#${uid}c)"><g${isFlat ? "" : ` filter="url(#${uid}p)"`}>`);
  P.push(`<rect width="${w}" height="${h}" fill="url(#${uid}sky)"/>`);
  // 太阳
  P.push(`<circle cx="${(w * rc(0.72, 0.85)).toFixed(0)}" cy="${(h * rc(0.13, 0.2)).toFixed(0)}" r="${(s * 0.1).toFixed(0)}" fill="${sun}" opacity="0.85"/>`);
  // 远山 + 地面
  P.push(`<path d="M 0 ${(h * 0.62).toFixed(0)} Q ${(w * 0.22).toFixed(0)} ${(h * rc(0.42, 0.5)).toFixed(0)} ${(w * 0.48).toFixed(0)} ${(h * 0.6).toFixed(0)} T ${w} ${(h * rc(0.52, 0.6)).toFixed(0)} V ${h} H 0 Z" fill="${hill}" opacity="0.7"/>`);
  P.push(`<path d="M 0 ${(h * 0.74).toFixed(0)} Q ${(w * 0.3).toFixed(0)} ${(h * 0.68).toFixed(0)} ${(w * 0.62).toFixed(0)} ${(h * 0.75).toFixed(0)} T ${w} ${(h * 0.72).toFixed(0)} V ${h} H 0 Z" fill="${ground}"/>`);
  // 主体（按种子挑题材，与内页拆件同源；可指定题材出样例）
  const subj = kindOverride || scenePick(seed);
  const cx = w * rc(0.42, 0.58), cy = h * rc(0.55, 0.62), t = s * 0.3;
  P.push(subjectDraw(subj, cx, cy, t, stDraw, sw, { sun, roof, trunk, hill, leaf1, leaf2, body: warm ? "#d98f6a" : isSumie ? "#b3ada0" : "#7aa7c7" }));
  // 铅笔质感：主体投影涂抹 + 山丘石墨排线
  P.push(`<ellipse cx="${cx.toFixed(0)}" cy="${(cy + t * 0.66).toFixed(0)}" rx="${(t * 0.85).toFixed(0)}" ry="${(t * 0.16).toFixed(0)}" fill="#5a4a38" opacity="0.10" filter="url(#${uid}b)"/>`);
  const hatch = (x1, y1, len, n, gap, rot) => {
    let g = `<g transform="translate(${x1},${y1}) rotate(${rot})" stroke="${st.ink}" stroke-width="${(sw * 0.55).toFixed(1)}" opacity="0.10">`;
    for (let i = 0; i < n; i += 1) g += `<line x1="${i * gap}" y1="0" x2="${i * gap - len * 0.45}" y2="${len}"/>`;
    return g + `</g>`;
  };
  if (!isFlat && !isMarker) {
    P.push(hatch((w * 0.08).toFixed(0), (h * 0.68).toFixed(0), s * 0.3, 12, s * 0.05, 8));
    P.push(hatch((w * 0.72).toFixed(0), (h * 0.6).toFixed(0), s * 0.26, 10, s * 0.05, 14));
  }
  // 前景灌木群（描边画法：浅填色+内部笔触，避免色块团）
  for (let i = 0; i < 3 + density; i++) {
    const bx = rc(0.08, 0.92) * w;
    const by = h * rc(0.78, 0.9);
    const br = s * rc(0.08, 0.13);
    const col = i % 2 ? leaf1 : leaf2;
    let d = `M ${(bx - br).toFixed(0)} ${by.toFixed(0)}`;
    const n = 5;
    for (let j = 0; j < n; j += 1) {
      const x0 = bx - br + (2 * br * j) / n;
      const x1 = bx - br + (2 * br * (j + 1)) / n;
      d += ` Q ${((x0 + x1) / 2).toFixed(0)} ${(by - br * (0.55 + (j % 2) * 0.3)).toFixed(0)} ${x1.toFixed(0)} ${(by - (j === n - 1 ? 0 : br * 0.12)).toFixed(0)}`;
    }
    d += " Z";
    P.push(`<path d="${d}" fill="${col}" fill-opacity="${isFlat ? 0.92 : isMarker ? 0.72 : 0.5}" stroke="${stroke}" stroke-width="${(sw * 0.8).toFixed(1)}" stroke-opacity="${isFlat ? 0.9 : 0.55}"/>`);
    for (let j = 0; j < 3; j += 1) {
      P.push(`<path d="M ${(bx - br * 0.55 + j * br * 0.5).toFixed(0)} ${(by - br * 0.26).toFixed(0)} q ${(br * 0.16).toFixed(0)} ${(-br * 0.3).toFixed(0)} ${(br * 0.32).toFixed(0)} ${(-br * 0.06).toFixed(0)}" fill="none" stroke="${stroke}" stroke-width="${(sw * 0.5).toFixed(1)}" stroke-opacity="0.35" stroke-linecap="round"/>`);
    }
  }
  // 飞鸟
  for (let i = 0; i < 2 + density; i++) {
    const bx = rc(0.12, 0.78) * w, by = h * rc(0.13, 0.32), bs = s * rc(0.05, 0.09);
    P.push(`<path d="M ${bx.toFixed(0)} ${by.toFixed(0)} q ${(bs * 0.5).toFixed(0)} ${(-bs * 0.55).toFixed(0)} ${bs.toFixed(0)} 0 q ${(bs * 0.5).toFixed(0)} ${(-bs * 0.55).toFixed(0)} ${bs.toFixed(0)} 0" fill="none" stroke="${stroke}" stroke-width="${(sw * 0.9).toFixed(1)}" stroke-linecap="round" opacity="0.6"/>`);
  }
  // 双笔触重影（速写感）+ 全局排线肌理（平涂色块变铅笔排线）+ 纸面颗粒（平涂/马克干净无肌理）
  const sceneParts = P.slice(2);
  P.length = 2;
  if (!isFlat && !isMarker) {
    P.push(`<g opacity="0.38" transform="translate(3,4)">${sceneParts.join("")}</g>${sceneParts.join("")}`);
    P.push(`<rect width="${w}" height="${h}" fill="url(#${uid}h)" style="mix-blend-mode:multiply"/><rect width="${w}" height="${h}" fill="url(#${uid}h2)" style="mix-blend-mode:multiply"/>`);
  } else {
    P.push(sceneParts.join(""));
  }
  P.push(`</g>`);
  if (!isFlat) P.push(`<rect width="${w}" height="${h}" filter="url(#${uid}g)" opacity="${isMarker ? 0.12 : 0.24}" style="mix-blend-mode:multiply"/>`);
  P.push(`</g>`);
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="display:block;">${P.join("")}</svg>`;
}

/* —— 场景题材：封面主体与内页拆件共用同一题材（种子决定） —— */
const SCENE_KINDS = ["bot", "arch", "treehouse", "lighthouse", "balloon", "cat", "house", "windmill"];
function scenePick(seed) {
  return SCENE_KINDS[hashSeed(`subj${seed + 61}`) % SCENE_KINDS.length];
}
/** 场景主体线稿（可缩放，用于封面大图与内页拆件小图） */
function subjectDraw(kind, cx, cy, t, st, sw, colors) {
  const { sun, roof, trunk } = colors;
  const P = [];
  const stroke = st.ink;
  if (kind === "bot") {
    P.push(`<rect x="${(cx - t * 0.5).toFixed(0)}" y="${(cy - t * 0.42).toFixed(0)}" width="${t.toFixed(0)}" height="${(t * 0.85).toFixed(0)}" rx="${(t * 0.18).toFixed(0)}" fill="${colors.body}" stroke="${stroke}" stroke-width="${sw}"/>`);
    P.push(`<rect x="${(cx - t * 0.42).toFixed(0)}" y="${(cy - t * 1.15).toFixed(0)}" width="${(t * 0.84).toFixed(0)}" height="${(t * 0.66).toFixed(0)}" rx="${(t * 0.16).toFixed(0)}" fill="#f4efe4" stroke="${stroke}" stroke-width="${sw}"/>`);
    P.push(`<circle cx="${(cx - t * 0.18).toFixed(0)}" cy="${(cy - t * 0.82).toFixed(0)}" r="${(t * 0.075).toFixed(0)}" fill="${stroke}"/><circle cx="${(cx + t * 0.18).toFixed(0)}" cy="${(cy - t * 0.82).toFixed(0)}" r="${(t * 0.075).toFixed(0)}" fill="${stroke}"/>`);
    P.push(`<line x1="${cx.toFixed(0)}" y1="${(cy - t * 1.15).toFixed(0)}" x2="${(cx + t * 0.1).toFixed(0)}" y2="${(cy - t * 1.4).toFixed(0)}" stroke="${stroke}" stroke-width="${sw}"/><circle cx="${(cx + t * 0.12).toFixed(0)}" cy="${(cy - t * 1.45).toFixed(0)}" r="${(t * 0.08).toFixed(0)}" fill="${sun}"/>`);
    P.push(`<line x1="${(cx - t * 0.5).toFixed(0)}" y1="${(cy - t * 0.15).toFixed(0)}" x2="${(cx - t * 0.8).toFixed(0)}" y2="${(cy + t * 0.12).toFixed(0)}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round"/><line x1="${(cx + t * 0.5).toFixed(0)}" y1="${(cy - t * 0.15).toFixed(0)}" x2="${(cx + t * 0.8).toFixed(0)}" y2="${(cy + t * 0.12).toFixed(0)}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round"/>`);
    P.push(`<line x1="${(cx - t * 0.25).toFixed(0)}" y1="${(cy + t * 0.43).toFixed(0)}" x2="${(cx - t * 0.25).toFixed(0)}" y2="${(cy + t * 0.62).toFixed(0)}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round"/><line x1="${(cx + t * 0.25).toFixed(0)}" y1="${(cy + t * 0.43).toFixed(0)}" x2="${(cx + t * 0.25).toFixed(0)}" y2="${(cy + t * 0.62).toFixed(0)}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round"/>`);
  } else if (kind === "arch") {
    P.push(`<path d="M ${(cx - t * 0.55).toFixed(0)} ${(cy + t * 0.55).toFixed(0)} V ${(cy - t * 0.25).toFixed(0)} A ${(t * 0.55).toFixed(0)} ${(t * 0.55).toFixed(0)} 0 0 1 ${(cx + t * 0.55).toFixed(0)} ${(cy - t * 0.25).toFixed(0)} V ${(cy + t * 0.55).toFixed(0)} Z" fill="#e9d7b4" stroke="${stroke}" stroke-width="${sw}"/>`);
    P.push(`<line x1="${cx.toFixed(0)}" y1="${(cy + t * 0.55).toFixed(0)}" x2="${cx.toFixed(0)}" y2="${(cy - t * 0.5).toFixed(0)}" stroke="${stroke}" stroke-width="${sw}"/><circle cx="${(cx - t * 0.12).toFixed(0)}" cy="${(cy + t * 0.1).toFixed(0)}" r="${(t * 0.05).toFixed(0)}" fill="${stroke}"/>`);
    P.push(`<rect x="${(cx - t * 0.72).toFixed(0)}" y="${(cy + t * 0.55).toFixed(0)}" width="${(t * 1.44).toFixed(0)}" height="${(t * 0.12).toFixed(0)}" fill="${colors.hill}" stroke="${stroke}" stroke-width="${sw * 0.8}"/>`);
  } else if (kind === "treehouse") {
    P.push(`<rect x="${(cx - t * 0.12).toFixed(0)}" y="${(cy - t * 0.2).toFixed(0)}" width="${(t * 0.24).toFixed(0)}" height="${(t * 0.85).toFixed(0)}" fill="${trunk}" stroke="${stroke}" stroke-width="${sw}"/>`);
    for (let i = 0; i < 4; i++) {
      P.push(`<circle cx="${(cx + (i - 1.5) * t * 0.34).toFixed(0)}" cy="${(cy - t * (0.42 + (i % 2) * 0.18)).toFixed(0)}" r="${(t * (i === 1 || i === 2 ? 0.4 : 0.3)).toFixed(0)}" fill="${i % 2 ? colors.leaf1 : colors.leaf2}" stroke="${stroke}" stroke-width="${sw * 0.7}"/>`);
    }
    P.push(`<rect x="${(cx - t * 0.3).toFixed(0)}" y="${(cy - t * 0.62).toFixed(0)}" width="${(t * 0.6).toFixed(0)}" height="${(t * 0.4).toFixed(0)}" fill="#f0e3c8" stroke="${stroke}" stroke-width="${sw}"/>`);
    P.push(`<path d="M ${(cx - t * 0.4).toFixed(0)} ${(cy - t * 0.62).toFixed(0)} L ${cx.toFixed(0)} ${(cy - t * 0.92).toFixed(0)} L ${(cx + t * 0.4).toFixed(0)} ${(cy - t * 0.62).toFixed(0)} Z" fill="${roof}" stroke="${stroke}" stroke-width="${sw}"/>`);
    P.push(`<rect x="${(cx - t * 0.09).toFixed(0)}" y="${(cy - t * 0.5).toFixed(0)}" width="${(t * 0.2).toFixed(0)}" height="${(t * 0.2).toFixed(0)}" fill="${sun}" stroke="${stroke}" stroke-width="${sw * 0.7}"/>`);
  } else if (kind === "balloon") {
    P.push(`<path d="M ${cx} ${(cy - t * 0.5).toFixed(0)} a ${(t * 0.55).toFixed(0)} ${(t * 0.62).toFixed(0)} 0 1 1 ${(t * 0.01).toFixed(0)} 0 Z" fill="${roof}" stroke="${stroke}" stroke-width="${sw}"/>`);
    P.push(`<path d="M ${(cx - t * 0.22).toFixed(0)} ${(cy - t * 0.95).toFixed(0)} q ${(t * 0.22).toFixed(0)} ${(t * 1.3).toFixed(0)} ${(t * 0.1).toFixed(0)} ${(t * 1.35).toFixed(0)}" stroke="${stroke}" stroke-width="${sw * 0.8}" fill="none"/><path d="M ${(cx + t * 0.22).toFixed(0)} ${(cy - t * 0.95).toFixed(0)} q ${(-t * 0.22).toFixed(0)} ${(t * 1.3).toFixed(0)} ${(-t * 0.1).toFixed(0)} ${(t * 1.35).toFixed(0)}" stroke="${stroke}" stroke-width="${sw * 0.8}" fill="none"/>`);
    P.push(`<rect x="${(cx - t * 0.18).toFixed(0)}" y="${(cy + t * 0.38).toFixed(0)}" width="${(t * 0.36).toFixed(0)}" height="${(t * 0.26).toFixed(0)}" rx="${(t * 0.05).toFixed(0)}" fill="${trunk}" stroke="${stroke}" stroke-width="${sw}"/>`);
  } else if (kind === "cat") {
    P.push(`<path d="M ${(cx - t * 0.34).toFixed(0)} ${(cy + t * 0.55).toFixed(0)} q ${(-t * 0.1).toFixed(0)} ${(-t * 0.75).toFixed(0)} ${(t * 0.34).toFixed(0)} ${(-t * 0.75).toFixed(0)} q ${(t * 0.44).toFixed(0)} 0 ${(t * 0.34).toFixed(0)} ${(t * 0.75).toFixed(0)} Z" fill="${colors.body}" stroke="${stroke}" stroke-width="${sw}"/>`);
    P.push(`<circle cx="${cx.toFixed(0)}" cy="${(cy - t * 0.42).toFixed(0)}" r="${(t * 0.3).toFixed(0)}" fill="${colors.body}" stroke="${stroke}" stroke-width="${sw}"/>`);
    P.push(`<path d="M ${(cx - t * 0.26).toFixed(0)} ${(cy - t * 0.6).toFixed(0)} l ${(t * 0.1).toFixed(0)} ${(-t * 0.26).toFixed(0)} l ${(t * 0.16).toFixed(0)} ${(t * 0.12).toFixed(0)} Z M ${(cx + t * 0.26).toFixed(0)} ${(cy - t * 0.6).toFixed(0)} l ${(-t * 0.1).toFixed(0)} ${(-t * 0.26).toFixed(0)} l ${(-t * 0.16).toFixed(0)} ${(t * 0.12).toFixed(0)} Z" fill="${colors.body}" stroke="${stroke}" stroke-width="${sw}"/>`);
    P.push(`<circle cx="${(cx - t * 0.11).toFixed(0)}" cy="${(cy - t * 0.44).toFixed(0)}" r="${(t * 0.045).toFixed(0)}" fill="${stroke}"/><circle cx="${(cx + t * 0.11).toFixed(0)}" cy="${(cy - t * 0.44).toFixed(0)}" r="${(t * 0.045).toFixed(0)}" fill="${stroke}"/>`);
    P.push(`<path d="M ${(cx + t * 0.34).toFixed(0)} ${(cy + t * 0.5).toFixed(0)} q ${(t * 0.42).toFixed(0)} ${(-t * 0.1).toFixed(0)} ${(t * 0.3).toFixed(0)} ${(-t * 0.5).toFixed(0)}" stroke="${stroke}" stroke-width="${sw}" fill="none" stroke-linecap="round"/>`);
  } else if (kind === "house") {
    P.push(`<rect x="${(cx - t * 0.45).toFixed(0)}" y="${(cy - t * 0.25).toFixed(0)}" width="${(t * 0.9).toFixed(0)}" height="${(t * 0.8).toFixed(0)}" fill="#f0e3c8" stroke="${stroke}" stroke-width="${sw}"/>`);
    P.push(`<path d="M ${(cx - t * 0.58).toFixed(0)} ${(cy - t * 0.25).toFixed(0)} L ${cx.toFixed(0)} ${(cy - t * 0.78).toFixed(0)} L ${(cx + t * 0.58).toFixed(0)} ${(cy - t * 0.25).toFixed(0)} Z" fill="${roof}" stroke="${stroke}" stroke-width="${sw}"/>`);
    P.push(`<rect x="${(cx - t * 0.1).toFixed(0)}" y="${(cy + t * 0.12).toFixed(0)}" width="${(t * 0.22).toFixed(0)}" height="${(t * 0.43).toFixed(0)}" fill="${trunk}" stroke="${stroke}" stroke-width="${sw}"/>`);
    P.push(`<rect x="${(cx - t * 0.36).toFixed(0)}" y="${(cy - t * 0.08).toFixed(0)}" width="${(t * 0.18).toFixed(0)}" height="${(t * 0.18).toFixed(0)}" fill="${sun}" stroke="${stroke}" stroke-width="${sw * 0.7}"/>`);
    P.push(`<rect x="${(cx + t * 0.26).toFixed(0)}" y="${(cy - t * 0.52).toFixed(0)}" width="${(t * 0.14).toFixed(0)}" height="${(t * 0.22).toFixed(0)}" fill="${roof}" stroke="${stroke}" stroke-width="${sw * 0.7}"/>`);
  } else {
    // windmill
    P.push(`<path d="M ${(cx - t * 0.28).toFixed(0)} ${(cy + t * 0.6).toFixed(0)} L ${(cx - t * 0.16).toFixed(0)} ${(cy - t * 0.45).toFixed(0)} L ${(cx + t * 0.16).toFixed(0)} ${(cy - t * 0.45).toFixed(0)} L ${(cx + t * 0.28).toFixed(0)} ${(cy + t * 0.6).toFixed(0)} Z" fill="#f0e3c8" stroke="${stroke}" stroke-width="${sw}"/>`);
    P.push(`<circle cx="${cx.toFixed(0)}" cy="${(cy - t * 0.5).toFixed(0)}" r="${(t * 0.08).toFixed(0)}" fill="${stroke}"/>`);
    for (let i = 0; i < 4; i++) {
      const a = (Math.PI / 2) * i + 0.4;
      P.push(`<line x1="${(cx + Math.cos(a) * t * 0.1).toFixed(0)}" y1="${(cy - t * 0.5 + Math.sin(a) * t * 0.1).toFixed(0)}" x2="${(cx + Math.cos(a) * t * 0.62).toFixed(0)}" y2="${(cy - t * 0.5 + Math.sin(a) * t * 0.62).toFixed(0)}" stroke="${stroke}" stroke-width="${sw * 1.2}" stroke-linecap="round"/>`);
    }
    P.push(`<rect x="${(cx - t * 0.08).toFixed(0)}" y="${(cy + t * 0.2).toFixed(0)}" width="${(t * 0.18).toFixed(0)}" height="${(t * 0.4).toFixed(0)}" fill="${roof}" stroke="${stroke}" stroke-width="${sw * 0.7}"/>`);
  }
  return P.join("");
}

/** 剪纸撕边 clip-path（上下缘微锯齿，种子可复现） */
function tornClip(seed) {
  const rnd = mulberry32(seed);
  const pts = [];
  const n = 16;
  for (let i = 0; i <= n; i += 1) pts.push(`${((i / n) * 100).toFixed(1)}% ${(rnd() * 2.4).toFixed(1)}%`);
  for (let i = n; i >= 0; i -= 1) pts.push(`${((i / n) * 100).toFixed(1)}% ${(100 - rnd() * 2.4).toFixed(1)}%`);
  return `polygon(${pts.join(",")})`;
}
/** 手绘抖动滤镜（作用于装饰边框，不作用于文字）；chalkRough 粉笔糙边（作用于文字） */
function wobbleDefs(seed) {
  return `<svg width="0" height="0" style="position:absolute;"><defs>
    <filter id="wob"><feTurbulence type="fractalNoise" baseFrequency="0.014" numOctaves="2" seed="${seed % 977}" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="7"/></filter>
    <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="${seed % 51}"/></filter>
    <filter id="chalkRough"><feTurbulence type="fractalNoise" baseFrequency="0.055" numOctaves="3" seed="${seed % 89}" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="2.6"/></filter>
    <filter id="paperTex"><feTurbulence type="fractalNoise" baseFrequency="0.011" numOctaves="4" seed="${seed % 97}" result="n"/><feDiffuseLighting in="n" lighting-color="#ffffff" surfaceScale="2.4" diffuseConstant="1"><feDistantLight azimuth="55" elevation="62"/></feDiffuseLighting></filter>
  </defs></svg>`;
}
/** 手写抖字（纯文本）：逐字微旋转/微位移，短文本用 */
function jitterText(text, seed, amp = 1.8) {
  return jitterHtml(esc(String(text)), seed, amp);
}
/** 手写抖字（保留内嵌 HTML 标签）：标题逐字微旋转/微位移 */
function jitterHtml(html, seed, amp = 2) {
  const rnd = mulberry32(seed);
  let out = "";
  let i = 0;
  while (i < html.length) {
    const ch = html[i];
    if (ch === "<") {
      const j = html.indexOf(">", i);
      out += html.slice(i, j + 1);
      i = j + 1;
      continue;
    }
    if (ch === "&") {
      const j = html.indexOf(";", i);
      if (j > -1 && j - i < 8) { out += html.slice(i, j + 1); i = j + 1; continue; }
    }
    if (ch.trim() === "") { out += ch; i += 1; continue; }
    out += `<span style="display:inline-block;transform:rotate(${((rnd() - 0.5) * amp * 2).toFixed(2)}deg) translateY(${((rnd() - 0.5) * amp * 3).toFixed(1)}px);">${ch}</span>`;
    i += 1;
  }
  return out;
}
/** 胶带条（剪纸媒材） */
function tape(x, y, rot, color, w = 150) {
  return `<div style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:52px;background:${color};opacity:.72;transform:rotate(${rot}deg);box-shadow:0 2px 5px rgba(0,0,0,.10);"></div>`;
}

/** 水彩手绘元素散布（插画风格：元素在边上，不是贴整体图） */
function edgeElements(st, seed) {
  const rnd = mulberry32(seed + 55);
  const P = [];
  const leaf = (x, y, s, rot, col) => `<g transform="translate(${x},${y}) rotate(${rot})"><ellipse cx="0" cy="0" rx="${s}" ry="${(s * 0.52).toFixed(0)}" fill="${col}" opacity="0.38" stroke="${col}" stroke-width="3" stroke-opacity="0.55"/><path d="M ${-s} 0 Q 0 ${(-s * 0.34).toFixed(0)} ${s} 0" stroke="${st.ink}" stroke-width="3.5" fill="none" opacity="0.55"/></g>`;
  const flower = (x, y, s, col) => {
    let g = "";
    for (let i = 0; i < 5; i += 1) {
      const a = (Math.PI * 2 * i) / 5;
      g += `<ellipse cx="${(x + Math.cos(a) * s * 0.62).toFixed(0)}" cy="${(y + Math.sin(a) * s * 0.62).toFixed(0)}" rx="${(s * 0.52).toFixed(0)}" ry="${(s * 0.36).toFixed(0)}" fill="${col}" opacity="0.40" stroke="${col}" stroke-width="2.5" stroke-opacity="0.5"/>`;
    }
    return g + `<circle cx="${x}" cy="${y}" r="${(s * 0.3).toFixed(0)}" fill="#e8a33d" opacity="0.8"/>`;
  };
  const berry = (x, y, r, col) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${col}" opacity="0.5"/><circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${st.ink}" stroke-width="3" opacity="0.5"/>`;
  const stroke3 = (x, y, rot) => `<g transform="translate(${x},${y}) rotate(${rot})"><path d="M -26 0 Q 0 -10 26 0" stroke="${st.accent}" stroke-width="7" fill="none" stroke-linecap="round" opacity="0.5"/></g>`;
  const feather = (x, y, s, rot) => `<g transform="translate(${x},${y}) rotate(${rot})" opacity="0.5"><path d="M 0 0 Q ${(s * 0.5).toFixed(0)} ${(-s * 0.7).toFixed(0)} ${(s * 1.1).toFixed(0)} ${(-s * 0.2).toFixed(0)}" stroke="${st.ink}" stroke-width="3.5" fill="none" stroke-linecap="round"/><path d="M ${(s * 0.25).toFixed(0)} ${(-s * 0.3).toFixed(0)} l ${(s * 0.14).toFixed(0)} ${(s * 0.2).toFixed(0)} M ${(s * 0.55).toFixed(0)} ${(-s * 0.46).toFixed(0)} l ${(s * 0.14).toFixed(0)} ${(s * 0.2).toFixed(0)} M ${(s * 0.82).toFixed(0)} ${(-s * 0.42).toFixed(0)} l ${(s * 0.12).toFixed(0)} ${(s * 0.18).toFixed(0)}" stroke="${st.ink}" stroke-width="3" stroke-linecap="round"/></g>`;
  const mushroom = (x, y, s) => `<g opacity="0.55"><path d="M ${(x - s * 0.5).toFixed(0)} ${y.toFixed(0)} a ${(s * 0.5).toFixed(0)} ${(s * 0.42).toFixed(0)} 0 0 1 ${s.toFixed(0)} 0 Z" fill="${st.accent}" fill-opacity="0.4" stroke="${st.ink}" stroke-width="3.5"/><rect x="${(x - s * 0.16).toFixed(0)}" y="${y.toFixed(0)}" width="${(s * 0.32).toFixed(0)}" height="${(s * 0.5).toFixed(0)}" rx="${(s * 0.1).toFixed(0)}" fill="#fdfaf2" stroke="${st.ink}" stroke-width="3.5"/></g>`;
  const dotgrp = (x, y, s) => `<g opacity="0.42">${[0, 1, 2, 3, 4, 5].map((i) => `<circle cx="${(x + (i % 3) * s * 0.42).toFixed(0)}" cy="${(y + Math.floor(i / 3) * s * 0.42).toFixed(0)}" r="${(s * 0.08).toFixed(0)}" fill="${st.ink}"/>`).join("")}</g>`;
  const ribbon = (x, y, s, rot) => `<g transform="translate(${x},${y}) rotate(${rot})"><path d="M 0 0 q ${(s * 0.4).toFixed(0)} ${(-s * 0.5).toFixed(0)} ${(s * 0.8).toFixed(0)} 0 q ${(s * 0.4).toFixed(0)} ${(s * 0.5).toFixed(0)} ${(s * 0.8).toFixed(0)} 0" stroke="${st.accent}" stroke-width="6" fill="none" stroke-linecap="round" opacity="0.5"/></g>`;
  const cols = st.medium === "sumie" ? ["#8b8475", "#b3ada0", st.accent] : [st.accent, st.mark, "#8fae86"];
  const make = (x, y) => {
    const k = Math.floor(rnd() * 8);
    const s = 26 + rnd() * 22;
    if (k === 0) return leaf(x, y, s, rnd() * 360, cols[Math.floor(rnd() * 3)]);
    if (k === 1) return flower(x, y, s * 0.9, cols[Math.floor(rnd() * 2)]);
    if (k === 2) return berry(x, y, s * 0.42, cols[Math.floor(rnd() * 3)]);
    if (k === 3) return stroke3(x, y, rnd() * 120 - 60);
    if (k === 4) return feather(x, y, s, rnd() * 360);
    if (k === 5) return mushroom(x, y, s * 0.9);
    if (k === 6) return dotgrp(x, y, s);
    return ribbon(x, y, s, rnd() * 120 - 60);
  };
  // 左带 + 右带 + 右上/左下角小簇
  // 随机散布（数量/位置/大小/旋转全种子化，仅限正文两侧的边缘区）
  const count = 13 + Math.floor(rnd() * 6);
  for (let i = 0; i < count; i += 1) {
    const side = rnd() < 0.5;
    const x = side ? 18 + rnd() * 146 : 916 + rnd() * 146;
    const y = 80 + rnd() * 1280;
    P.push(make(x, y));
  }
  // 角落两簇
  P.push(make(872 + rnd() * 120, 58 + rnd() * 74));
  P.push(make(96 + rnd() * 116, 1300 + rnd() * 66));
  // 水彩质感：颜料形变（晕染边缘）+ 颗粒沉淀
  const body = P.join("");
  return `<svg width="1080" height="1440" viewBox="0 0 1080 1440" style="position:absolute;inset:0;">
    <defs>
      <filter id="wE${seed % 997}"><feTurbulence type="fractalNoise" baseFrequency="0.02" numOctaves="2" seed="${seed % 61}" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="6"/></filter>
      <filter id="wG${seed % 997}"><feTurbulence type="fractalNoise" baseFrequency="0.55" numOctaves="2" seed="${seed % 41}"/></filter>
    </defs>
    <g filter="url(#wE${seed % 997})">${body}</g>
    <rect width="1080" height="1440" filter="url(#wG${seed % 997})" opacity="0.15" style="mix-blend-mode:multiply"/>
  </svg>`;
}
/** 横线纸底（手记：行距对齐正文行高，字写在线上） */
function ruledBg(left, top, width, height, lh, opacity = 0.3) {
  return `<div style="position:absolute;left:${left}px;top:${top}px;width:${width}px;height:${height}px;background:repeating-linear-gradient(0deg, transparent 0 ${Math.round(lh - 3)}px, rgba(154,120,80,${opacity}) ${Math.round(lh - 3)}px ${Math.round(lh - 1)}px);"></div>`;
}

/** 各系列文字版心不同：水彩版文字收窄，给两侧元素让位 */
function widthFactor(st) {
  const zw = (st.theme === "wash" || st.theme === "sketch") ? 168 : M;
  return (st.glyphW || 1) * ((W - M * 2 - 72) / (W - zw * 2 - 72));
}
/** 铅笔拆件元素（手绘插图：把封面场景的主体/太阳/飞鸟拆开铺到内页，同题材） */
function sketchElements(st, seed, baseSeed) {
  const rnd = mulberry32(seed + 77);
  const kind = scenePick((baseSeed ?? seed) + 61);
  const P = [];
  const sw = 4;
  const stDraw = Object.assign({}, st, { ink: "#57514a" }); // 石墨灰
  const warm = true;
  const colors = { sun: "#f6c96b", roof: "#c97f5a", trunk: "#9c7a56", hill: "#dbbf94", leaf1: "#c99f6c", leaf2: "#b7895a", body: "#d98f6a" };
  const sprig = (x, y, s, rot) => `<g transform="translate(${x},${y}) rotate(${rot})" opacity="0.55">
    <path d="M 0 0 Q ${(s * 0.5).toFixed(0)} ${(-s * 0.5).toFixed(0)} ${s} ${(-s * 0.2).toFixed(0)}" stroke="${st.ink}" stroke-width="${sw}" fill="none" stroke-linecap="round"/>
    <path d="M ${(s * 0.3).toFixed(0)} ${(-s * 0.32).toFixed(0)} q ${(s * 0.1).toFixed(0)} ${(-s * 0.3).toFixed(0)} ${(s * 0.38).toFixed(0)} ${(-s * 0.3).toFixed(0)} q ${(-s * 0.06).toFixed(0)} ${(s * 0.3).toFixed(0)} ${(-s * 0.38).toFixed(0)} ${(s * 0.3).toFixed(0)} Z" stroke="${st.ink}" stroke-width="${(sw * 0.8).toFixed(1)}" fill="${st.accent}" fill-opacity="0.16"/>
    <path d="M ${(s * 0.55).toFixed(0)} ${(-s * 0.42).toFixed(0)} q ${(s * 0.1).toFixed(0)} ${(-s * 0.3).toFixed(0)} ${(s * 0.38).toFixed(0)} ${(-s * 0.26).toFixed(0)} q ${(-s * 0.08).toFixed(0)} ${(s * 0.28).toFixed(0)} ${(-s * 0.38).toFixed(0)} ${(s * 0.26).toFixed(0)} Z" stroke="${st.ink}" stroke-width="${(sw * 0.8).toFixed(1)}" fill="${st.accent}" fill-opacity="0.12"/>
  </g>`;
  const star = (x, y, s) => {
    let d = "";
    for (let i = 0; i < 10; i += 1) {
      const r = i % 2 === 0 ? s : s * 0.42;
      const a = (Math.PI * 2 * i) / 10 - Math.PI / 2;
      d += `${i ? "L" : "M"} ${(x + Math.cos(a) * r).toFixed(0)} ${(y + Math.sin(a) * r).toFixed(0)} `;
    }
    return `<path d="${d}Z" stroke="${st.ink}" stroke-width="${sw}" fill="none" stroke-linejoin="round" opacity="0.5"/>`;
  };
  const bird = (x, y, s) => `<path d="M ${x} ${y} q ${(s * 0.5).toFixed(0)} ${(-s * 0.6).toFixed(0)} ${s} 0 q ${(s * 0.5).toFixed(0)} ${(-s * 0.6).toFixed(0)} ${s} 0" stroke="${st.ink}" stroke-width="${sw}" fill="none" opacity="0.45" stroke-linecap="round"/>`;
  const spiral = (x, y, s) => `<path d="M ${x} ${y} c ${(s * 0.5).toFixed(0)} ${(-s * 0.5).toFixed(0)} ${s} 0 ${(s * 0.6).toFixed(0)} ${(s * 0.4).toFixed(0)} c ${(-s * 0.3).toFixed(0)} ${(s * 0.3).toFixed(0)} ${(-s * 0.7).toFixed(0)} ${(-s * 0.1).toFixed(0)} ${(-s * 0.3).toFixed(0)} ${(-s * 0.35).toFixed(0)}" stroke="${st.ink}" stroke-width="${sw}" fill="none" opacity="0.42" stroke-linecap="round"/>`;
  const heart = (x, y, s) => `<path d="M ${x} ${(y + s * 0.6).toFixed(0)} c ${(-s * 0.9).toFixed(0)} ${(-s * 0.6).toFixed(0)} ${(-s * 0.35).toFixed(0)} ${(-s * 1.1).toFixed(0)} 0 ${(-s * 0.5).toFixed(0)} c ${(s * 0.35).toFixed(0)} ${(-s * 0.6).toFixed(0)} ${(s * 0.9).toFixed(0)} ${(-s * 0.1).toFixed(0)} 0 ${(s * 0.5).toFixed(0)} Z" stroke="${st.ink}" stroke-width="${sw}" fill="none" opacity="0.48" stroke-linejoin="round"/>`;
  const cloud = (x, y, s) => `<path d="M ${x} ${y} a ${(s * 0.32).toFixed(0)} ${(s * 0.32).toFixed(0)} 0 0 1 ${(s * 0.32).toFixed(0)} ${(-s * 0.32).toFixed(0)} a ${(s * 0.4).toFixed(0)} ${(s * 0.4).toFixed(0)} 0 0 1 ${(s * 0.62).toFixed(0)} ${(s * 0.16).toFixed(0)} a ${(s * 0.28).toFixed(0)} ${(s * 0.28).toFixed(0)} 0 0 1 ${(-s * 0.2).toFixed(0)} ${(s * 0.36).toFixed(0)} Z" stroke="${st.ink}" stroke-width="${sw}" fill="none" opacity="0.42"/>`;
  const moon = (x, y, s) => `<path d="M ${(x + s * 0.4).toFixed(0)} ${(y - s * 0.55).toFixed(0)} a ${(s * 0.6).toFixed(0)} ${(s * 0.6).toFixed(0)} 0 1 0 ${(s * 0.34).toFixed(0)} ${(s * 1.02).toFixed(0)} a ${(s * 0.52).toFixed(0)} ${(s * 0.52).toFixed(0)} 0 1 1 ${(-s * 0.34).toFixed(0)} ${(-s * 1.02).toFixed(0)} Z" stroke="${st.ink}" stroke-width="${sw}" fill="none" opacity="0.45"/>`;
  const note = (x, y, s) => `<g opacity="0.45"><circle cx="${x}" cy="${(y + s * 0.8).toFixed(0)}" r="${(s * 0.26).toFixed(0)}" stroke="${st.ink}" stroke-width="${sw}" fill="none"/><line x1="${(x + s * 0.26).toFixed(0)}" y1="${(y + s * 0.8).toFixed(0)}" x2="${(x + s * 0.26).toFixed(0)}" y2="${(y - s * 0.5).toFixed(0)}" stroke="${st.ink}" stroke-width="${sw}"/><path d="M ${(x + s * 0.26).toFixed(0)} ${(y - s * 0.5).toFixed(0)} q ${(s * 0.5).toFixed(0)} ${(s * 0.1).toFixed(0)} ${(s * 0.42).toFixed(0)} ${(s * 0.4).toFixed(0)}" stroke="${st.ink}" stroke-width="${sw}" fill="none"/></g>`;
  const dots = (x, y, s) => `<g opacity="0.4">${[0, 1, 2, 3, 4].map((i) => `<circle cx="${(x + (i % 3) * s * 0.5).toFixed(0)}" cy="${(y + Math.floor(i / 3) * s * 0.5).toFixed(0)}" r="${(s * 0.09).toFixed(0)}" fill="${st.ink}"/>`).join("")}</g>`;
  // 封面场景主体拆件：1-2 个小主体线稿 + 配套小元素
  const subject = (x, y, s) => `<g opacity="0.6">${subjectDraw(kind, x, y, s, stDraw, sw * 0.9, colors)}</g>`;
  const makers = [sprig, star, bird, spiral, heart, cloud, moon, note, dots];
  const place = (x, y) => {
    const m = makers[Math.floor(rnd() * makers.length)];
    return m(x, y, 40 + rnd() * 34, rnd() * 360);
  };
  // 小灌木（描边扇贝，与封面灌木同画法）
  const shrub = (x, y, br, col) => {
    let d = `M ${(x - br).toFixed(0)} ${y.toFixed(0)}`;
    for (let j = 0; j < 4; j += 1) {
      const x0 = x - br + (2 * br * j) / 4;
      const x1 = x - br + (2 * br * (j + 1)) / 4;
      d += ` Q ${((x0 + x1) / 2).toFixed(0)} ${(y - br * (0.6 + (j % 2) * 0.3)).toFixed(0)} ${x1.toFixed(0)} ${(y - (j === 3 ? 0 : br * 0.12)).toFixed(0)}`;
    }
    return `<path d="${d} Z" fill="${col}" fill-opacity="0.5" stroke="#57514a" stroke-width="3.4" stroke-opacity="0.55"/>`;
  };
  // 角落构图（簇位置/大小/成员按页种子随机）：左下小景 · 右上飞鸟星 · 右下点缀；正文区不放元素
  const cAx = 62 + rnd() * 66, cAy = 1160 + rnd() * 100, sc = 68 + rnd() * 26;
  P.push(`<path d="M ${(cAx - 105).toFixed(0)} ${(cAy + sc * 0.78).toFixed(0)} Q ${(cAx - 8).toFixed(0)} ${(cAy + sc * 0.62).toFixed(0)} ${(cAx + 110).toFixed(0)} ${(cAy + sc * 0.76).toFixed(0)}" stroke="#57514a" stroke-width="3.6" fill="none" stroke-opacity="0.5" stroke-linecap="round"/>`);
  P.push(subject(cAx, cAy, sc));
  P.push(shrub(cAx - 66 - rnd() * 24, cAy + sc * 0.76, 30 + rnd() * 18, colors.leaf1));
  P.push(shrub(cAx + 72 + rnd() * 22, cAy + sc * 0.78, 34 + rnd() * 18, colors.leaf2));
  const cBx = 908 + rnd() * 66, cBy = 92 + rnd() * 84;
  P.push(`<circle cx="${(cBx + 70 + rnd() * 30).toFixed(0)}" cy="${(cBy - 22).toFixed(0)}" r="${(26 + rnd() * 12).toFixed(0)}" fill="${colors.sun}" opacity="0.5"/>`);
  P.push(bird(cBx - 34, cBy + 60 + rnd() * 30, 38 + rnd() * 16));
  P.push(bird(cBx + 26, cBy + 122 + rnd() * 30, 28 + rnd() * 14));
  P.push(star(cBx + 74, cBy + 66 + rnd() * 26, 22 + rnd() * 12));
  const cCx = 928 + rnd() * 60, cCy = 1230 + rnd() * 82;
  P.push(spiral(cCx, cCy, 40 + rnd() * 20));
  P.push(dots(cCx + 44 + rnd() * 24, cCy + 74 + rnd() * 26, 28 + rnd() * 12));
  if (rnd() > 0.45) P.push(place(46 + rnd() * 100, 300 + rnd() * 700));
  const body = P.join("");
  return `<svg width="1080" height="1440" viewBox="0 0 1080 1440" style="position:absolute;inset:0;">
    <defs><filter id="pR${seed % 997}"><feTurbulence type="fractalNoise" baseFrequency="0.03" numOctaves="2" seed="${seed % 71}" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="3"/></filter></defs>
    <g filter="url(#pR${seed % 997})"><g opacity="0.42" transform="translate(2.5,3.5)">${body}</g>${body}</g>
  </svg>`;
}
/** 手绘对勾（媒材风格替代 ✅ emoji） */
function handTick(size, color, sw = 6) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 40 40" style="display:block;"><path d="M 8 22 L 17 31 L 33 9" stroke="${color}" stroke-width="${sw}" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}
/** 图标按风格处理：基线版保留 emoji；媒材风格 ✅→手绘对勾，📌🔍 等直接省略 */
function styleIcon(icon, st, seed, kind) {
  if (!icon) return "";
  if (st.theme === "flat") return `<span style="flex:0 0 auto;font-size:inherit;line-height:inherit;">${esc(icon)}</span>`;
  if (kind === "heading") return "";
  if (/✅|✔|✓/.test(icon)) {
    const size = 44;
    switch (st.theme) {
      case "note": case "card": return `<span style="flex:0 0 auto;margin-top:10px;">${handTick(size, st.accent, 7)}</span>`;
      case "chalk": return `<span style="flex:0 0 auto;margin-top:10px;">${handTick(size, st.ink, 6)}</span>`;
      case "sketch": case "wobble": return `<span style="flex:0 0 auto;margin-top:10px;">${handTick(size, st.ink, 7)}</span>`;
      case "wash": return `<span style="flex:0 0 auto;margin-top:10px;">${handTick(size, st.accent, 6)}</span>`;
      case "torn": return `<span style="flex:0 0 auto;margin-top:10px;">${handTick(size, st.accent, 7)}</span>`;
      case "vector": return `<span style="flex:0 0 auto;margin-top:10px;">${handTick(size, st.accent, 9)}</span>`;
      case "editorial": return `<span style="flex:0 0 auto;margin-top:10px;">${handTick(size, st.accent, 4)}</span>`;
      default: return "";
    }
  }
  return "";
}
/** 风格装饰母题：每个风格自带底部装饰，随风格切换而变化。 */
function motifDecor(st, seed) {
  switch (st.motif) {
    case "hand-star": return `<div style="position:absolute;right:${M}px;bottom:190px;">${handStar(110, st, seed + 3)}</div>`;
    case "hand-arrow": return `<div style="position:absolute;right:${M}px;bottom:200px;">${handStroke(220, st, seed + 5, { h: 90, sw: 9, amp: 22, color: st.accent })}</div>`;
    case "triangle": return `<div style="position:absolute;right:${M}px;bottom:190px;width:0;height:0;border-left:56px solid transparent;border-right:56px solid transparent;border-bottom:96px solid ${st.accent};transform:rotate(14deg);opacity:.9;"></div>`;
    case "star": return `<div style="position:absolute;right:${M}px;bottom:196px;font-size:96px;font-weight:700;color:${st.accent};line-height:1;opacity:.9;">✦</div>`;
    case "arrow": return `<div style="position:absolute;right:${M}px;bottom:196px;font-size:96px;font-weight:700;color:${st.accent};line-height:1;opacity:.9;">→</div>`;
    default: return "";
  }
}

const W = 1080, H = 1440, M = 84;

function esc(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function normalize(s) {
  return String(s || "").replace(/[\s，,。.！!？?；;：:、~～·「」“”"'（）()#\s]/g, "");
}
function shorten(s, n) {
  const t = String(s || "").trim();
  if (t.length <= n) return t;
  const cut = t.slice(0, n);
  // 分句截断：优先停在标点上，避免「你会不」这类词中断裂
  const idx = Math.max(...Array.from(cut).map((ch, i) => ("，。！？、；：,!?;:—…".includes(ch) ? i : -1)));
  if (idx >= Math.floor(n * 0.5)) return cut.slice(0, idx + 1);
  return cut.replace(/[，,、：;；\s]+$/, "");
}

/** 印章短词：优先取话题，其次从正文识别主题，避免固定「干货/避坑」与内容不符。 */
function stampLabel(page, text) {
  const tag = ((page && page.tags) || []).map((t) => String(t).replace(/^#/, "").trim()).find(Boolean);
  if (tag) return shorten(tag, 2);
  const source = `${(page && (page.section || page.heading || page.title)) || ""} ${text || ""}`;
  const rules = [
    [/面试|求职|简历/, "面试"],
    [/离职|跳槽|裸辞/, "离职"],
    [/避坑|踩坑|雷区|减分/, "避坑"],
    [/清单|盘点|合集/, "清单"],
    [/方法|技巧|步骤|流程/, "方法"],
    [/笔记|效率|整理/, "笔记"],
    [/汇报|复盘|总结/, "复盘"],
    [/沟通|表达|说话/, "沟通"],
  ];
  for (const [pattern, label] of rules) if (pattern.test(source)) return label;
  return "重点";
}

/* --------------------------- 解析 --------------------------- */

// 图标识别：emoji 区段 + 任意非中英文符号短前缀（✅ 📌 ⏰ 💰 🎯 ➡ 等）
const ICON_RE = /^((?:[\u{1F000}-\u{1FAFF}\u{2600}-\u{27FF}\u{2B00}-\u{2BFF}\u{2300}-\u{23FF}\u{FE0F}\u{200D}]|[^\w\u4e00-\u9fa5]){1,5})\s+/u;

function parseDraft(draft) {
  const title = String(draft.title || "").trim();
  const raw = String(draft.desc || "").trim();
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const tnorm = normalize(title);
  const doc = { title, lead: "", outro: "", sections: [], tags: [] };
  // 话题标签：draft.topics（数组或逗号串）
  const rawTags = draft.topics;
  (Array.isArray(rawTags) ? rawTags : String(rawTags || "").split(/[,，;；\s#]+/))
    .map((t) => String(t).replace(/^#+/, "").trim())
    .filter((t) => t && t.length <= 12)
    .forEach((t) => { if (!doc.tags.includes(t) && doc.tags.length < 4) doc.tags.push(t); });
  const loose = [];
  for (let rawLine of lines) {
    if (normalize(rawLine) === tnorm) continue; // 与标题重复的行（封面副标题去重）
    if (/^\s*(#[^\s#]+#?\s*)+$/.test(rawLine)) {
      rawLine.split(/\s+/).map((t) => t.replace(/^#/, "")).filter(Boolean).forEach((t) => {
        if (t && !doc.tags.includes(t) && doc.tags.length < 4) doc.tags.push(t);
      });
      continue;
    }
    const line = rawLine.replace(/^#+\s*/, "").replace(/\s*#+$/, "").trim();
    if (!line) continue;
    const m = ICON_RE.exec(line);
    const icon = m ? m[1] : "";
    const rest = line.slice(icon.length).trim();
    const isHeading = (Boolean(icon) || /^#{1,6}\s/.test(rawLine)) && rest.length <= 14 && !/[。！!？?.]$/.test(rest);
    if (isHeading) {
      doc.sections.push({ icon, heading: rest, items: [] });
      continue;
    }
    const item = { icon, text: rest };
    if (doc.sections.length) doc.sections[doc.sections.length - 1].items.push(item);
    else loose.push(item);
  }
  // 尾句：文档最后一个含问号的短句 → 尾页问句（不再拼接第二句固定 cta）
  const lastSec = doc.sections[doc.sections.length - 1];
  const lastLoose = loose[loose.length - 1];
  const lastItem = lastSec ? lastSec.items[lastSec.items.length - 1] : lastLoose;
  if (lastItem && /[？?]\s*$/.test(lastItem.text) && lastItem.text.length <= 30) {
    doc.outro = lastItem.text;
    (lastSec ? lastSec.items : loose).pop();
    if (lastSec && !lastSec.items.length && !lastSec.heading) doc.sections.pop();
  }
  // 开头导语（第一个无图标普通行）→ lead，不进编号列表
  if (loose.length) {
    doc.lead = loose[0].text;
    loose.slice(1).forEach((it) => {
      if (!doc.sections.length) doc.sections.push({ icon: "", heading: "", items: [] });
      doc.sections[0].items.unshift(it);
    });
  }
  if (!doc.sections.length) doc.sections.push({ icon: "", heading: "", items: [] });
  return doc;
}

/* --------------------------- 自适应字号 --------------------------- */

const ZONE_H = 1030; // 内容条目区高度（标题区以下、底边距以上）
const MIN_FS = 36;   // 底线：正文 ≥36

function itemLines(text, size, gw = 1) {
  const cpl = Math.max(6, Math.floor((W - M * 2 - 72) / (size * gw))); // 72：图标列宽
  return Math.max(1, Math.ceil(String(text || "").length / cpl));
}
function lineHeightOf(size) {
  return size >= 70 ? 1.6 : 1.5; // 大字需要更松的呼吸感
}
function itemsHeight(items, size, pad = 0, gw = 1) {
  const lh = size * lineHeightOf(size);
  const gap = size * 1.15;
  return items.reduce((h, it) => h + itemLines(it.text, size, gw) * lh + pad, 0) + (items.length - 1) * gap;
}
/** 字少字大、字多字小：选能撑进版心的最大字号（≥36）；条目越少上限越大。
 *  避免「孤字尾行」：末行只剩 1-2 字时降档，防止「经历。」被拆开。 */
function fitFont(items, pad = 0, gw = 1) {
  const cap = items.length === 1 ? 96 : items.length === 2 ? 84 : 62;
  const target = pad > 0 ? 0.88 : 0.95; // 纸卡内边距更保守，避免裁切
  for (let s = cap; s >= MIN_FS; s -= 2) {
    if (itemsHeight(items, s, pad, gw) > ZONE_H * target) continue;
    let bad = false;
    for (const it of items) {
      const cpl = Math.max(6, Math.floor((W - M * 2 - 72) / (s * gw)));
      const len = String(it.text || "").length;
      const lines = Math.ceil(len / cpl);
      const tail = len - (lines - 1) * cpl;
      if (lines >= 2 && tail > 0 && tail <= 2) { bad = true; break; }
    }
    if (!bad) return s;
  }
  return MIN_FS;
}
/** 单页容量：在 36px 底线字号下能塞下的条目数，超出则分页。 */
function chunkItems(items, pad = 0, gw = 1) {
  const pages = [];
  let cur = [];
  for (let i = 0; i < items.length; i += 1) {
    const it = items[i];
    const test = [...cur, it];
    // ✅/正确说法 条目与上一条成对，不拆到不同页（对比/坑+解法不分离）
    const paired = cur.length > 0 && /✅|✔|✓|正确/.test(String(it.text || ""));
    if (!paired && test.length && itemsHeight(test, MIN_FS, pad, gw) > ZONE_H * 0.92) {
      pages.push(cur);
      cur = [it];
    } else {
      cur = test;
    }
  }
  if (cur.length) pages.push(cur);
  return pages.length ? pages : [[]];
}

/* --------------------------- 标题排版 --------------------------- */

const PUNCT = "，。！？、；：,!?;:";
/** 不能出现在行首的字符：标点与右括号类。 */
const NO_LINE_START = `${PUNCT}」』）)】》”’…`;
/** 适合作为断行落点的字符：标点之后、空格之后（语义断行优先）。 */
const BREAK_AFTER = /[，。！？、；：,!?;:）)」』】》\s]/;

/**
 * 单字符前进宽度（em）。这是「保守上界」而不是估算魔法数：
 * - CJK/全角/emoji 按 1em（绝大多数中文字体的实际 advance）；
 * - ASCII 按粗体无衬线的偏大值，宁可少排几个字，也不要溢出。
 */
export function charAdvance(ch: string): number {
  const code = ch.codePointAt(0) || 0;
  if (/\s/.test(ch)) return 0.34;
  if (code >= 0x1f000 || (code >= 0x2600 && code <= 0x27bf) || code === 0xfe0f) return 1;
  if (code >= 0x2e80) return 1;
  if (/[0-9]/.test(ch)) return 0.64;
  if (/[A-Z]/.test(ch)) return 0.7;
  if (/[a-z]/.test(ch)) return 0.6;
  if (/[，。！？、；：,!?;:]/.test(ch)) return 0.55;
  return 0.46;
}

/** 按字符前进宽度累加的真实行宽（px），含 2px 字距。 */
export function measureWidth(text: string, size: number, spacing = 2): number {
  const chars = [...String(text || "")];
  if (!chars.length) return 0;
  let width = 0;
  for (const ch of chars) width += charAdvance(ch) * size;
  return width + (chars.length - 1) * spacing;
}

/**
 * 按真实宽度逐字换行；优先在标点/空格后断行，右标点绝不落在行首。
 * 不截断——放不下就多一行，交给浏览器端的 autofit 继续缩字号。
 */
function wrapByWidth(text: string, size: number, usable: number): string[] {
  const chars = [...text];
  const lines: string[] = [];
  let cur = "";
  for (const ch of chars) {
    if (measureWidth(cur + ch, size) <= usable) {
      cur += ch;
      continue;
    }
    if (!cur) {
      cur = ch;
      continue;
    }
    // 右标点不放行首：允许该行极轻微超宽（浏览器不做悬挂标点，容差必须很小）。
    if (NO_LINE_START.includes(ch) && measureWidth(cur + ch, size) <= usable + size * 0.15) {
      cur += ch;
      continue;
    }
    // 语义断行优先：这一行后半段出现过标点/空格，就从那里断开，不硬切词。
    let cut = -1;
    for (let i = cur.length - 1; i >= 0; i -= 1) {
      if (BREAK_AFTER.test(cur[i])) {
        cut = i;
        break;
      }
    }
    if (cut >= 0 && cut + 1 >= Math.ceil(cur.length * 0.55)) {
      // 保留断点处的空格（英文单词间必须有它）；行尾空格在 CSS 里不可见。
      lines.push(cur.slice(0, cut + 1));
      cur = cur.slice(cut + 1);
      if (measureWidth(cur + ch, size) <= usable) {
        cur += ch;
      } else {
        if (cur) lines.push(cur);
        cur = ch;
      }
      continue;
    }
    lines.push(cur);
    cur = ch;
  }
  if (cur.trim()) lines.push(cur);
  if (!lines.length) return [text];
  // 断点回并：若新行以右标点开头，把它并回上一行（标点不许出现在行首）。
  const merged: string[] = [];
  for (const line of lines) {
    if (merged.length && NO_LINE_START.includes(line[0])) merged[merged.length - 1] += line;
    else merged.push(line);
  }
  return merged;
}

export function fitTitle(text: string, maxLines = 3, glyphW = 1): { size: number; lines: string[] } {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  const plainLen = [...clean].filter((ch) => !PUNCT.includes(ch) && ch !== " ").length;
  let size = plainLen <= 8 ? 150 : plainLen <= 12 ? 132 : plainLen <= 16 ? 112 : plainLen <= 22 ? 92 : 76;
  // 版心收窄的风格（剪纸/水彩/知识卡）通过 glyphW 缩小可用宽度。
  const usable = (W - M * 2) / Math.max(0.5, Number(glyphW) || 1);
  // 主标题短句优先整行不拆词（「复盘」不能被拆成「复 / 盘」）。
  const preferred = plainLen <= 10 ? 1 : plainLen <= 20 ? 2 : maxLines;
  let lines = wrapByWidth(clean, size, usable);
  // 标点悬挂容差极小：浏览器不会悬挂标点，估算过松会导致实际换行、行数翻倍。
  const overWide = () => lines.some((line) => measureWidth(line, size) > usable + size * 0.15 + 0.5);
  while ((lines.length > preferred || overWide()) && size > 56) {
    size -= 2;
    lines = wrapByWidth(clean, size, usable);
  }
  // 最小字号仍超行数时保留全部文字，绝不 slice 丢弃（宁可多一行，也不吃掉标题）。
  return { size, lines };
}
/* --------------------------- 封面：主标题 + 副标题 --------------------------- */

/** 句末标点：主标题必须在这里收尾（完整语义单元）。 */
const SENTENCE_END = /[。！？!?]/;
/** 分句标点：只允许作为「去掉标点后的分句」边界，绝不把标点留在主标题末尾。 */
const CLAUSE_BREAK = /[：:，,；;、]/;
const COVER_MAIN_CAP = 180; // 极端长句的安全上限（超过则退到最后一个完整分句）

/**
 * 封面标题拆成「主标题 + 副标题」。
 * - 主标题取「第一句」（到第一个句末标点 。！？ 为止，含标点），是完整语义单元；
 *   冒号/逗号只表示句内停顿，不会让主标题停在标点后；
 * - 剩余文字全部进副标题，副标题的截断与省略号由 capSubLines 统一处理；
 * - 没有句末标点的长标题，退到最后一个分句边界（标点归副标题，不挂在主标题末尾）。
 */
export function splitCoverTitle(raw: string, mainCap = COVER_MAIN_CAP): { main: string; sub: string } {
  const text = String(raw || "").replace(/\|/g, " ").replace(/\s+/g, " ").trim();
  if (!text) return { main: "", sub: "" };
  const chars = [...text];
  let sentEnd = -1;
  for (let i = 0; i < chars.length; i += 1) {
    if (SENTENCE_END.test(chars[i])) {
      sentEnd = i + 1;
      break;
    }
  }
  const restAfterSentence = sentEnd > 0 ? chars.slice(sentEnd).join("").trim() : "";
  // 全文只有一句：整句就是主标题，没有副标题
  if (sentEnd <= 0 || !restAfterSentence) {
    const first = sentEnd > 0 ? chars.slice(0, sentEnd).join("").trim() : text;
    if (chars.length <= 26) return { main: first, sub: "" };
    // 没有句末标点的长标题：退到分句边界，标点归副标题（避免主标题悬空收尾）
    let cut = -1;
    for (let i = Math.min(chars.length - 1, 24); i > 8; i -= 1) {
      if (CLAUSE_BREAK.test(chars[i - 1])) {
        cut = i - 1;
        break;
      }
    }
    if (cut > 8) {
      const main = chars.slice(0, cut).join("").trim();
      const sub = chars.slice(cut).join("").replace(/^[：:，,；;、\s]+/, "").trim();
      return { main: main || text, sub };
    }
    return { main: first, sub: "" };
  }
  if ([...chars.slice(0, sentEnd).join("")].length <= mainCap) {
    return { main: chars.slice(0, sentEnd).join("").trim(), sub: restAfterSentence };
  }
  // 极端长句（> mainCap）：退到最后一个完整分句，去掉悬空标点
  let cut = -1;
  for (let i = mainCap; i > 8; i -= 1) {
    if (CLAUSE_BREAK.test(chars[i - 1]) || SENTENCE_END.test(chars[i - 1])) {
      cut = i - 1;
      break;
    }
  }
  if (cut < 8) cut = mainCap;
  const main = chars.slice(0, cut).join("").replace(/[：:，,；;、\s]+$/, "").trim();
  const sub = chars.slice(cut).join("").replace(/^[：:，,；;、\s]+/, "").trim();
  return { main: main || text, sub };
}

/**
 * 副标题按真实宽度排成最多 maxLines 行。
 * 放得下就完整返回；放不下才在最后一行按语义边界收尾并补「…」，绝不静默吞内容。
 */
export function capSubLines(
  text: string,
  size: number,
  usable: number,
  maxLines = 3
): { lines: string[]; truncated: boolean } {
  const all = wrapByWidth(String(text || "").trim(), size, usable);
  if (all.length <= maxLines) return { lines: all, truncated: false };
  const keep = all.slice(0, maxLines);
  let last = keep[maxLines - 1];
  let cut = -1;
  for (let i = last.length - 1; i >= Math.ceil(last.length * 0.5); i -= 1) {
    if (CLAUSE_BREAK.test(last[i])) {
      cut = i;
      break;
    }
  }
  if (cut >= 0) last = last.slice(0, cut + 1);
  keep[maxLines - 1] = last.replace(/[，,、；;：:\s]+$/, "") + "…";
  return { lines: keep, truncated: true };
}

/**
 * 按可用高度选最大字号：字号随画布空间上调（填充版面），整句按真实宽度换行。
 * 只在「整句都放不下」时才降字号，不会为了限制行数把句子剁断。
 */
export function fitTitleMax(
  text: string,
  maxH: number,
  glyphW = 1,
  maxSize = 150,
  minSize = 44
): { size: number; lines: string[] } {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  const usable = (W - M * 2) / Math.max(0.5, Number(glyphW) || 1);
  if (!clean) return { size: 0, lines: [] };
  let size = Math.max(minSize, Math.min(maxSize, Number(maxSize) || 150));
  let lines = wrapByWidth(clean, size, usable);
  while (size > minSize && lines.length * size * 1.32 > maxH) {
    size -= 2;
    lines = wrapByWidth(clean, size, usable);
  }
  return { size, lines };
}

/** 重点标记包装：按媒材选择荧光块/纸片/粉笔块/杂志强调线。
 *  mode="block" 用于封面关键词（短语，可整体旋转）；mode="flow" 用于正文（随行内换行，不拆散排版）。 */
function markWrap(inner, st, mode = "flow") {
  switch (st.theme) {
    case "wobble": {
      const css = mode === "block"
        ? `display:inline-block;transform:rotate(-.6deg);border-radius:16px 42px 14px 38px;padding:0 10px;`
        : `display:inline;box-decoration-break:clone;-webkit-box-decoration-break:clone;border-radius:14px 32px;padding:2px 10px;`;
      return `<mark style="background:${st.mark};color:${st.ink};${css}">${inner}</mark>`;
    }
    case "torn": {
      const css = mode === "block"
        ? `display:inline-block;transform:rotate(-1deg);box-shadow:3px 4px 0 rgba(0,0,0,.12);padding:2px 10px;`
        : `display:inline;box-decoration-break:clone;-webkit-box-decoration-break:clone;box-shadow:2px 3px 0 rgba(0,0,0,.10);padding:2px 10px;`;
      return `<mark style="background:${st.mark};color:${st.ink};${css}">${inner}</mark>`;
    }
    case "chalk":
      // 粉笔重点：黄/红粉笔字加粗（不用色块）
      return `<span style="color:${st.accent};font-weight:700;">${inner}</span>`;
    case "editorial":
      return `<i style="color:${st.accent};border-bottom:4px solid ${st.accent};font-weight:700;">${inner}</i>`;
    case "engrave":
      // 雕刻重点：双线下划（铜版画铭牌感），不用色块
      return `<i style="color:${st.ink};border-bottom:3px double ${st.accent};font-weight:800;letter-spacing:1px;">${inner}</i>`;
    case "aquarelle": {
      const css = mode === "block"
        ? `display:inline-block;transform:rotate(-.8deg);border-radius:44% 56% 50% 50% / 56% 44% 56% 44%;padding:0 12px;`
        : `display:inline;box-decoration-break:clone;-webkit-box-decoration-break:clone;border-radius:40% 60% 55% 45%;padding:2px 8px;`;
      return `<mark style="background:linear-gradient(100deg, ${st.accent}55, ${st.mark}99);color:${st.ink};${css}">${inner}</mark>`;
    }
    default:
      return `<mark style="background:${st.mark};color:${st.ink};padding:0 6px;border-radius:8px;">${inner}</mark>`;
  }
}
/** 关键词强调：首个「数字+量词」短语上标记（量词后带上 1 个名词字）。 */
function highlight(line, st) {
  const m = /[^\s，。！？、]{0,2}\d+[个种条招步项类](?:[^\s，。！？、万千百十])?/.exec(line);
  if (!m) return esc(line);
  const i = m.index;
  return esc(line.slice(0, i)) + markWrap(esc(m[0]), st, "block") + esc(line.slice(i + m[0].length));
}

/* --------------------------- 页面模板 --------------------------- */

function baseCss(st, seed) {
  const display = st.display ? `font-family:${String(st.display).replace(/;\s*$/, "")},${EMOJI_FONTS};` : "";
  const bodyFont = st.bodyFont ? `.item-tx{font-family:${st.bodyFont};}` : "";
  let theme = "";
  if (st.theme === "wobble") {
    theme = `body{background:
        repeating-linear-gradient(0deg, transparent 0 46px, rgba(51,48,43,.06) 46px 48px),
        repeating-linear-gradient(90deg, transparent 0 46px, rgba(51,48,43,.06) 46px 48px),
        ${st.bg};}
      .chip{border-radius:46% 54% 50% 50% / 58% 46% 54% 42%;filter:url(#wob);}
      .noise{position:absolute;inset:0;filter:url(#grain);opacity:.05;pointer-events:none;}
      .decor-c{filter:url(#wob);}
      .frame{position:absolute;inset:32px;border:5px solid ${st.ink};border-radius:18px 42px 22px 36px;filter:url(#wob);opacity:.55;pointer-events:none;}`;
  } else if (st.theme === "torn") {
    theme = `.chip{background:#fdfaf2;color:${st.ink};border:none;border-radius:6px;box-shadow:3px 4px 0 rgba(0,0,0,.10);transform:rotate(-1.2deg);}
      .noise{position:absolute;inset:0;filter:url(#grain);opacity:.07;pointer-events:none;}
      .decor-c{opacity:.10;}`;
  } else if (st.theme === "chalk") {
    theme = `.chip{border-style:dashed;border-width:3px;border-radius:10px;}
      .noise{position:absolute;inset:0;filter:url(#grain);opacity:.05;pointer-events:none;}
      .chalk-tx{filter:url(#chalkRough);text-shadow:0 0 3px rgba(255,255,255,.20);}
      body{border:26px solid #6b4b31;border-radius:10px;box-shadow:inset 0 0 70px rgba(0,0,0,.42), inset 0 0 0 5px rgba(0,0,0,.28);}`;
  } else if (st.theme === "editorial") {
    theme = `.chip{border:none;border-top:2px solid ${st.ink};border-bottom:2px solid ${st.ink};border-radius:0;padding:6px 2px;letter-spacing:8px;font-size:26px;opacity:.8;}
      .rule2{border-top:4px solid ${st.ink};border-bottom:1.5px solid ${st.ink};height:8px;}
      .spine{position:absolute;left:26px;top:330px;transform:rotate(180deg);writing-mode:vertical-rl;letter-spacing:10px;font-size:26px;color:${st.soft};}`;
  } else if (st.theme === "engrave") {
    theme = `.chip{border:none;border-top:1.5px solid ${st.ink};border-bottom:1.5px solid ${st.ink};border-radius:0;padding:6px 4px;letter-spacing:8px;font-size:24px;opacity:.85;}
      .rule2{border-top:2.5px solid ${st.ink};border-bottom:.8px solid ${st.ink};height:6px;}
      .engrave-frame{position:absolute;inset:38px;border:2.5px solid ${st.ink};opacity:.9;pointer-events:none;}
      .engrave-frame:after{content:"";position:absolute;inset:9px;border:.8px solid ${st.ink};opacity:.7;}
      .engrave-hatch{position:absolute;inset:0;background:repeating-linear-gradient(45deg, rgba(44,38,32,.05) 0 1px, transparent 1px 7px);mix-blend-mode:multiply;opacity:.45;pointer-events:none;}`;
  } else if (st.theme === "aquarelle") {
    theme = `.chip{border:2.5px solid ${st.accent};border-radius:46% 54% 52% 48% / 54% 44% 56% 46%;background:rgba(255,255,255,.38);transform:rotate(-.8deg);padding:8px 24px;}
      .aq-grain{position:absolute;inset:0;filter:url(#grain);opacity:.045;mix-blend-mode:multiply;pointer-events:none;}
      .aq-tex{position:absolute;inset:0;background:repeating-linear-gradient(102deg, rgba(78,127,166,.05) 0 5px, transparent 5px 11px);mix-blend-mode:multiply;pointer-events:none;}`;
  } else if (st.theme === "note") {
    theme = `.paper-tex{position:absolute;inset:0;filter:url(#paperTex);opacity:.55;mix-blend-mode:multiply;pointer-events:none;}
      .frame{position:absolute;inset:36px;border:2.5px solid rgba(192,73,43,.28);border-radius:22px;pointer-events:none;}
      .frame2{position:absolute;inset:46px;border:1px solid rgba(51,48,43,.12);border-radius:16px;pointer-events:none;}`;
  } else if (st.theme === "wash") {
    const washBlobs = st.medium === "sumie"
      ? `radial-gradient(62% 44% at 16% 20%, rgba(90,84,74,.17), transparent 72%),
        radial-gradient(56% 40% at 84% 16%, rgba(178,58,46,.11), transparent 72%),
        radial-gradient(70% 52% at 74% 88%, rgba(90,84,74,.13), transparent 72%),
        radial-gradient(52% 38% at 10% 82%, rgba(130,122,108,.12), transparent 72%),`
      : `radial-gradient(62% 44% at 16% 20%, rgba(78,127,166,.20), transparent 72%),
        radial-gradient(56% 40% at 84% 16%, rgba(246,210,120,.32), transparent 72%),
        radial-gradient(70% 52% at 74% 88%, rgba(110,158,192,.18), transparent 72%),
        radial-gradient(52% 38% at 10% 82%, rgba(196,150,96,.14), transparent 72%),`;
    theme = `body{background:
        ${washBlobs}
        ${st.bg};}`;
  } else if (st.theme === "vector") {
    theme = `.chip{border-width:3px;border-radius:12px;}
      .noise{display:none;}`;
  } else if (st.theme === "card") {
    theme = `body{background:#E4DFD3;}
      .card{position:absolute;inset:50px;background:#FFFCF5;border-radius:22px;box-shadow:9px 11px 0 rgba(46,43,38,.13);}
      .card-band{background:${st.accent};color:#fff;border-radius:14px;padding:14px 26px;display:inline-block;}`;
  }
  return `
  ${fontFaces(st)}
  * { margin:0; padding:0; box-sizing:border-box; }
  html,body { width:${W}px; height:${H}px; overflow:hidden; background:${st.bg}; }
  body { ${display || `font-family:${SANS};`} color:${st.ink}; position:relative; }
  .chip { display:inline-block; border:2px solid ${st.chip}; color:${st.ink}; border-radius:999px;
    padding:10px 26px; font-size:30px; margin-right:18px; opacity:.85; }
  ${theme}
  ${bodyFont}
  `;
}
/** 水彩笔：颜料晕染块 + 颜料颗粒（水彩笔不是纯色渐变，要有沉积与不匀） */
function aquarelleWashes(st, seed) {
  const rnd = mulberry32(seed + 77);
  const cols = [st.accent, st.mark, "#E9A6A0", "#9BC4D8", "#B9C9A3"];
  let out = "";
  for (let i = 0; i < 5; i += 1) {
    const w = 360 + rnd() * 420;
    const h = 280 + rnd() * 340;
    const x = rnd() * 760 - 60;
    const y = rnd() * 1180 - 40;
    const c = cols[i % cols.length];
    out += `<div style="position:absolute;left:${x.toFixed(0)}px;top:${y.toFixed(0)}px;width:${w.toFixed(0)}px;height:${h.toFixed(0)}px;border-radius:${(38 + rnd() * 20).toFixed(0)}% ${(38 + rnd() * 20).toFixed(0)}% ${(38 + rnd() * 20).toFixed(0)}% ${(38 + rnd() * 20).toFixed(0)}%;background:radial-gradient(closest-side, ${c}, ${c} 52%, transparent 74%);opacity:${(0.2 + rnd() * 0.18).toFixed(2)};filter:url(#wob) blur(${(10 + rnd() * 14).toFixed(0)}px);mix-blend-mode:multiply;pointer-events:none;"></div>`;
  }
  let dots = "";
  for (let i = 0; i < 70; i += 1) {
    const c = cols[i % cols.length];
    dots += `<div style="position:absolute;left:${(rnd() * 100).toFixed(1)}%;top:${(rnd() * 100).toFixed(1)}%;width:${(2 + rnd() * 4).toFixed(1)}px;height:${(2 + rnd() * 4).toFixed(1)}px;border-radius:50%;background:${c};opacity:${(0.05 + rnd() * 0.12).toFixed(2)};"></div>`;
  }
  return out + dots;
}
/** 水彩笔：宽阔半透明笔刷扫过（像水彩笔刷头，而不是只有背景晕染） */
function aquarelleStrokes(st, seed) {
  const rnd = mulberry32(seed + 91);
  const cols = [st.accent, st.mark, "#E9A6A0"];
  let out = "";
  for (let i = 0; i < 3; i += 1) {
    const x = -40 + rnd() * 130;
    const y = 140 + rnd() * 1160;
    const w = 520 + rnd() * 380;
    const h = 46 + rnd() * 58;
    const c = cols[i % cols.length];
    const a = (rnd() * 10 - 5).toFixed(1);
    out += `<div style="position:absolute;left:${x.toFixed(0)}px;top:${y.toFixed(0)}px;width:${w.toFixed(0)}px;height:${h.toFixed(0)}px;background:linear-gradient(90deg, ${c}00, ${c}70 16%, ${c}5c 84%, ${c}00);border-radius:${(h / 2).toFixed(0)}px;filter:url(#wob) blur(2px);transform:rotate(${a}deg);opacity:.5;mix-blend-mode:multiply;pointer-events:none;"></div>`;
  }
  return out;
}
/** 背景噪点/纸纹层 */
function textureLayer(st) {
  if (st.theme === "note") return `<div class="paper-tex"></div>`;
  if (st.theme === "engrave") return `<div class="noise" style="opacity:.03"></div><div class="engrave-hatch"></div>`;
  if (st.theme === "aquarelle") return `<div class="aq-grain"></div><div class="aq-tex"></div>${aquarelleStrokes(st, 733)}${aquarelleWashes(st, 733)}`;
  return (st.theme === "wobble" || st.theme === "torn" || st.theme === "chalk")
    ? `<div class="noise"></div>` : "";
}
/** 四角装饰（按媒材变化） */
function cornerDecor(st, seed) {
  if (st.theme === "vector") {
    // 平涂矢量：扁平几何色块（圆形/三角/方块），干净无肌理
    return `<div style="position:absolute;right:-70px;top:-70px;width:250px;height:250px;border-radius:50%;background:${st.mark};opacity:.85;"></div>
      <div style="position:absolute;left:-50px;bottom:-50px;width:0;height:0;border-right:170px solid transparent;border-bottom:170px solid ${st.accent};opacity:.8;"></div>
      <div style="position:absolute;right:110px;bottom:84px;width:30px;height:30px;border-radius:50%;background:${st.accent};opacity:.55;"></div>
      <div style="position:absolute;left:150px;top:70px;width:22px;height:22px;background:${st.ink};opacity:.2;transform:rotate(45deg);"></div>`;
  }
  if (st.theme === "torn") {
    return `<div style="position:absolute;left:-90px;bottom:-90px;width:0;height:0;border-right:300px solid transparent;border-bottom:300px solid ${st.ink};opacity:.07;"></div>`;
  }
  if (st.theme === "chalk") {
    // 粉笔灰 + 手绘涂鸦（无圆圈）：角落粉笔小星与波浪线
    const rnd = mulberry32(seed + 21);
    let dust = "";
    for (let i = 0; i < 26; i += 1) {
      dust += `<div style="position:absolute;left:${(rnd() * 100).toFixed(1)}%;top:${(rnd() * 100).toFixed(1)}%;width:${(3 + rnd() * 7).toFixed(1)}px;height:${(3 + rnd() * 7).toFixed(1)}px;border-radius:50%;background:#fff;opacity:${(0.03 + rnd() * 0.05).toFixed(2)};"></div>`;
    }
    return `${dust}
      <div style="position:absolute;right:70px;top:150px;opacity:.4;">${handStar(80, { accent: st.ink }, seed + 2)}</div>
      <div style="position:absolute;left:70px;bottom:150px;opacity:.35;">${handStroke(190, st, seed + 4, { h: 40, sw: 6, amp: 12, color: st.ink })}</div>`;
  }
  if (st.theme === "engrave") {
    // 单线雕刻：铜版画放射线花饰 + 排线角块 + 双线画框
    const c = st.ink;
    let rays = "";
    for (let i = 0; i < 30; i += 1) {
      const a = (Math.PI * 2 * i) / 30;
      rays += `<line x1="${(90 + Math.cos(a) * 20).toFixed(1)}" y1="${(90 + Math.sin(a) * 20).toFixed(1)}" x2="${(90 + Math.cos(a) * 64).toFixed(1)}" y2="${(90 + Math.sin(a) * 64).toFixed(1)}" stroke="${c}" stroke-width="1" opacity=".55"/>`;
    }
    return `<svg width="190" height="190" style="position:absolute;right:34px;top:34px;opacity:.8;">${rays}
        <circle cx="90" cy="90" r="17" fill="none" stroke="${c}" stroke-width="2"/>
        <circle cx="90" cy="90" r="5" fill="${c}"/>
        <circle cx="90" cy="90" r="72" fill="none" stroke="${c}" stroke-width="1" stroke-dasharray="2 7"/></svg>
      <svg width="170" height="170" style="position:absolute;left:34px;bottom:34px;opacity:.55;">
        <defs><pattern id="engH" width="7" height="7" patternUnits="userSpaceOnUse"><path d="M0 7 L7 0" stroke="${c}" stroke-width="1"/></pattern></defs>
        <path d="M0 46 L46 0 H170 V34 L136 170 H0 Z" fill="url(#engH)"/></svg>`;
  }
  if (st.theme === "aquarelle") {
    // 水彩笔：颜料晕染团 + 飞溅点（半透明叠色）
    const rnd = mulberry32(seed + 88);
    const cols = [st.accent, st.mark, "#E9A6A0"];
    let blooms = "";
    const spots = ["right:56px;top:96px", "left:64px;bottom:170px", "right:150px;bottom:66px"];
    for (let i = 0; i < 3; i += 1) {
      const size = 92 + rnd() * 96;
      blooms += `<div style="position:absolute;${spots[i]};width:${size.toFixed(0)}px;height:${(size * 0.8).toFixed(0)}px;border-radius:46% 54% 52% 48% / 55% 45% 58% 42%;background:radial-gradient(closest-side, ${cols[i]}, ${cols[i]} 52%, transparent 74%);opacity:.42;filter:url(#wob) blur(6px);mix-blend-mode:multiply;"></div>`;
    }
    let splat = "";
    for (let i = 0; i < 12; i += 1) {
      splat += `<div style="position:absolute;left:${(rnd() * 100).toFixed(1)}%;top:${(rnd() * 100).toFixed(1)}%;width:${(3 + rnd() * 7).toFixed(1)}px;height:${(3 + rnd() * 7).toFixed(1)}px;border-radius:50%;background:${cols[i % 3]};opacity:${(0.14 + rnd() * 0.2).toFixed(2)};"></div>`;
    }
    return blooms + splat;
  }
  return "";
}

function tagsRow(doc, st) {
  return doc.tags.map((t) => `<span class="m-el chip">#${esc(st.noEmoji ? stripEmoji(t) : t)}</span>`).join("");
}

function coverHtml(doc, st, seed, kindOverride) {
  if (st.noEmoji) {
    doc = { ...doc, title: stripEmoji(doc.title), lead: stripEmoji(doc.lead), tags: (doc.tags || []).map((t) => stripEmoji(t)).filter(Boolean) };
  }
  // 剪纸版标题上纸卡（内边距收窄）；水彩版版心收窄；知识卡标题在卡内收窄——字宽预算同步放大
  const gW = (st.glyphW || 1) * (st.theme === "torn" ? 1.16 : 1) * (st.theme === "wash" ? 1.17 : 1) * (st.theme === "card" ? 1.07 : 1);
  // 主标题 = 第一句（完整语义单元）；整句按真实宽度换行，按可用高度选最大字号。
  const split = splitCoverTitle(doc.title);
  const hookLead = (doc.lead && (/[！？!?]$/.test(String(doc.lead).replace(/\s+/g, "")) || /^(摘要|导语|一句话)/.test(String(doc.lead)))) ? doc.lead : "";
  // 标题剩余文字优先作为副标题，其次是导语钩子句
  const subText = split.sub || hookLead;
  const subUsable = W - M * 2;
  const SUB_FS = 42;
  const sub = subText ? capSubLines(subText, SUB_FS, subUsable, 3) : { lines: [], truncated: false };
  const hasSub = sub.lines.length > 0;
  const subH = hasSub ? sub.lines.length * SUB_FS * 1.6 + 56 : 0;
  // 留给主标题的高度 = 画布 - 上下安全边距 - 标签 - 副标题 - 下划线
  const titleMaxH = Math.max(360, H - 168 - 48 - 40 - subH - 40);
  const { size, lines } = fitTitleMax(split.main || doc.title, titleMaxH, gW);
  const title = lines.map((l) => `<div class="m-el m-title" style="line-height:1.32;">${highlight(l, st)}</div>`).join("");
  // max-h 按「计划行数」精确收紧：浏览器若二次换行撑高，autofit 会继续缩字号。
  const fitAttrs = ` data-fit-title data-max-h="${Math.round(size * 1.32 * lines.length + size * 0.15)}"`;
  const subHtml = sub.lines.map((l) => `<div>${esc(l)}</div>`).join("");
  const subFlow = sub.lines.map((l) => esc(l)).join("<br>");
  // 知识卡版：实体卡 + 红头带（像学生知识卡）
  if (st.theme === "card") {
    return `<!doctype html><html><head><meta charset="utf-8"><style>${baseCss(st, seed)}</style></head><body>
    ${wobbleDefs(seed)}
    <div class="card"></div>
    <div style="position:absolute;left:50px;right:50px;top:50px;height:112px;background:${st.accent};border-radius:22px 22px 0 0;"></div>
    <div style="position:absolute;left:112px;top:50px;height:112px;line-height:112px;color:#fff;font-size:34px;font-weight:700;letter-spacing:10px;">${esc(doc.tags[0] || "知识卡")}</div>
    <div style="position:absolute;left:112px;right:112px;top:50%;transform:translateY(-50%);">
      <div data-fit-title data-max-h="${Math.round(Math.min(size, 112) * 1.32 * lines.length + 40)}" style="font-size:${Math.min(size, 112)}px;font-weight:900;letter-spacing:2px;line-height:1.32;">${title}</div>
      ${hasSub ? `<div style="margin-top:56px;">
        <div style="width:96px;height:8px;background:${st.accent};border-radius:4px;margin-bottom:32px;"></div>
        <div class="m-el m-sub" style="font-size:${SUB_FS}px;color:${st.soft};line-height:1.6;font-weight:600;">${subHtml}</div>
      </div>` : ""}
    </div>
    </body></html>`;
  }
  // 手绘插图版：大插画 + 底部手写标题（sketch 形态）
  if (st.theme === "sketch") {
    const skSub = subText ? capSubLines(subText, 34, subUsable, 2) : { lines: [], truncated: false };
    const skTitle = Math.min(size, 104);
    return `<!doctype html><html><head><meta charset="utf-8"><style>${baseCss(st, seed)}</style></head><body>
    ${wobbleDefs(seed)}
    <div style="position:absolute;left:64px;right:64px;top:104px;height:730px;">${illoScene(st, seed + 61, 952, 730, 2, kindOverride)}</div>
    <div style="position:absolute;left:${M}px;right:${M}px;top:870px;">
      <div>${tagsRow(doc, st)}</div>
      <div data-fit-title data-max-h="${Math.round(skTitle * 1.32 * lines.length + 30)}" style="margin-top:40px;font-size:${skTitle}px;font-weight:900;letter-spacing:2px;">${title}</div>
      <div style="margin-top:18px;">${handStroke(460, st, seed + 31, { h: 32, sw: 11, amp: 6 })}</div>
      ${skSub.lines.length ? `<div class="m-el m-sub" style="margin-top:16px;font-size:34px;color:${st.soft};line-height:1.5;font-weight:600;">${skSub.lines.map((l) => `<div>${esc(l)}</div>`).join("")}</div>` : ""}
    </div>
    ${motifDecor(st, seed)}
    </body></html>`;
  }
  // 插画风格版：水彩元素打底（不放框图），标题压在水彩晕染上
  if (st.theme === "wash") {
    const wasSub = subText ? capSubLines(subText, 40, W - 300, 3) : { lines: [], truncated: false };
    const wr = mulberry32(seed + 31); // 水彩色块位置随机
    return `<!doctype html><html><head><meta charset="utf-8"><style>${baseCss(st, seed)}</style></head><body>
    ${wobbleDefs(seed)}
    ${edgeElements(st, seed)}
    <div style="position:absolute;left:${Math.round(50 + wr() * 120)}px;right:${Math.round(50 + wr() * 120)}px;top:${Math.round(100 + wr() * 150)}px;height:${Math.round(480 + wr() * 180)}px;opacity:.55;filter:url(#wob) blur(24px);background:radial-gradient(${Math.round(42 + wr() * 12)}% ${Math.round(46 + wr() * 12)}% at ${Math.round(26 + wr() * 18)}% ${Math.round(34 + wr() * 16)}%, ${st.accent}, transparent 72%),radial-gradient(42% 48% at ${Math.round(64 + wr() * 16)}% ${Math.round(58 + wr() * 16)}%, ${st.mark}, transparent 72%);border-radius:${Math.round(42 + wr() * 14)}% ${Math.round(42 + wr() * 14)}% ${Math.round(42 + wr() * 14)}% ${Math.round(42 + wr() * 14)}%;"></div>
    <div style="position:absolute;left:${Math.round(40 + wr() * 100)}px;right:${Math.round(40 + wr() * 100)}px;top:${Math.round(680 + wr() * 140)}px;height:${Math.round(360 + wr() * 140)}px;opacity:.45;filter:url(#wob) blur(22px);background:radial-gradient(${Math.round(46 + wr() * 14)}% ${Math.round(50 + wr() * 12)}% at ${Math.round(58 + wr() * 22)}% ${Math.round(40 + wr() * 18)}%, ${st.accent}, transparent 72%);border-radius:${Math.round(46 + wr() * 12)}% ${Math.round(46 + wr() * 12)}% ${Math.round(46 + wr() * 12)}% ${Math.round(46 + wr() * 12)}%;"></div>
    <div style="position:absolute;left:150px;right:150px;top:0;bottom:0;display:flex;flex-direction:column;justify-content:center;text-align:center;">
      <div>${tagsRow(doc, st)}</div>
      <div data-fit-title data-max-h="${Math.round(Math.min(size, 112) * 1.32 * lines.length + 30)}" style="margin-top:64px;font-size:${Math.min(size, 112)}px;font-weight:900;letter-spacing:2px;line-height:1.32;">${title}</div>
      <div style="margin-top:28px;">${handStroke(420, st, seed + 33, { h: 30, sw: 15, amp: 5, color: st.accent })}</div>
      ${wasSub.lines.length ? `<div class="m-el m-sub" style="margin-top:44px;font-size:40px;color:${st.ink};line-height:1.6;font-weight:600;">${wasSub.lines.map((l) => `<div>${esc(l)}</div>`).join("")}</div>` : ""}
    </div>
    ${motifDecor(st, seed)}
    </body></html>`;
  }
  // 副标题：优先用标题剩余文字（拆标题时必然存在），否则用导语钩子句；最多 3 行。
  const frameDiv = st.theme === "wobble" ? `<div class="frame"></div>`
    : st.theme === "note" ? `<div class="frame"></div><div class="frame2"></div>`
    : st.theme === "engrave" ? `<div class="engrave-frame"></div>`
    : st.theme === "card" ? `<div class="card"></div>` : "";
  const spine = st.theme === "editorial" && doc.tags.length
    ? `<div class="spine">${esc(doc.tags[0])} · NOTES</div>` : "";
  const headRule = st.theme === "editorial" ? `<div class="rule2" style="margin-bottom:48px;"></div>` : "";
  const titleCls = st.theme === "chalk" ? " chalk-tx" : "";
  // —— 手绘版：标题逐字手写抖动 + 标题下手绘线 + 涂鸦点缀 ——
  let titleInner = title;
  let titleAfter = "";
  if (st.theme === "wobble") {
    titleInner = jitterHtml(title, seed + 9, 2.4);
    titleAfter = `<div style="margin-top:14px;">${handStroke(560, st, seed + 31, { h: 36, sw: 12, amp: 7 })}</div>
      <div style="position:absolute;right:-30px;top:-90px;opacity:.85;">${handStar(64, st, seed + 41)}</div>
      <div style="position:absolute;right:120px;top:40px;opacity:.75;">${handStroke(130, st, seed + 43, { h: 44, sw: 9, amp: 16, color: st.ink })}</div>`;
  } else if (st.theme === "note") {
    titleAfter = `<div style="margin-top:16px;">${handStroke(420, st, seed + 35, { h: 30, sw: 10, amp: 5 })}</div>`;
  } else if (st.theme === "engrave") {
    titleAfter = `<div class="rule2" style="margin-top:24px;width:440px;"></div>
      <div style="margin-top:14px;font-size:26px;letter-spacing:10px;color:${st.soft};">PLATE · ${esc(String(doc.tags[0] || "ENGRAVING")).toUpperCase()}</div>`;
  } else if (st.theme === "aquarelle") {
    titleAfter = `<div style="margin-top:26px;">${handStroke(500, st, seed + 37, { h: 34, sw: 18, amp: 6, color: st.accent })}</div>
      <div style="margin-top:12px;">${handStroke(300, st, seed + 39, { h: 24, sw: 10, amp: 5, color: st.mark })}</div>`;
  }
  // —— 剪纸版：标题上撕边纸卡 + 胶带 ——
  const titleSpacing = st.theme === "engrave" ? "5px" : "2px";
  const titleWrap = st.theme === "torn"
    ? `<div${fitAttrs} style="position:relative;display:inline-block;margin-top:72px;">
        <div style="clip-path:${tornClip(seed + 5)};background:#fdfaf2;box-shadow:7px 10px 0 rgba(0,0,0,.11);padding:52px 60px;transform:rotate(-0.8deg);font-size:${size}px;font-weight:900;letter-spacing:2px;">${title}</div>
        ${tape(-40, -26, -32, "rgba(217,79,54,.55)", 170)}
        ${tape(180, -34, 18, "rgba(246,226,122,.8)", 150)}
        ${tape(560, -22, -14, "rgba(157,184,160,.75)", 160)}
      </div>`
    : `<div${fitAttrs} class="${titleCls}" style="margin-top:72px;font-size:${size}px;font-weight:900;letter-spacing:${titleSpacing};">${titleInner}</div>${titleAfter}`;
  // 水彩笔：标题下方压一块浓缩晕染，避免整页只有浅底
  const washBehind = st.theme === "aquarelle"
    ? `<div style="position:absolute;left:${M - 26}px;right:${M - 26}px;top:200px;height:430px;opacity:.55;filter:url(#wob) blur(24px);mix-blend-mode:multiply;background:radial-gradient(52% 58% at 28% 48%, ${st.accent}, transparent 72%),radial-gradient(48% 56% at 72% 44%, ${st.mark}, transparent 74%),radial-gradient(40% 44% at 54% 78%, #E9A6A0, transparent 76%);border-radius:44% 56% 52% 48% / 52% 48% 56% 44%;"></div>`
    : "";
  const leadBlock = !hasSub ? "" : (st.theme === "editorial"
    ? `<div style="margin-top:56px;max-width:760px;font-size:44px;color:${st.ink};line-height:1.65;font-style:italic;font-weight:600;">
        <span style="color:${st.accent};font-size:84px;vertical-align:-16px;line-height:0;">「</span>${subFlow}<span style="color:${st.accent};font-size:84px;vertical-align:-16px;line-height:0;">」</span>
       </div>`
    : st.theme === "torn"
    ? `<div style="margin-top:56px;">
        <div style="position:relative;display:inline-block;">
          <div style="clip-path:${tornClip(seed + 7)};background:#fdfaf2;box-shadow:5px 7px 0 rgba(0,0,0,.10);padding:28px 38px;transform:rotate(.6deg);font-size:40px;color:${st.ink};line-height:1.6;font-weight:600;">${subHtml}</div>
          ${tape(-28, -18, -28, "rgba(246,226,122,.8)", 120)}
        </div>
       </div>`
    : `<div style="margin-top:56px;">
        ${(st.theme === "wobble" || st.theme === "note" || st.theme === "aquarelle") ? `<div style="margin-bottom:30px;">${handStroke(150, st, seed + 51, st.theme === "aquarelle" ? { h: 26, sw: 14, color: st.accent } : {})}</div>`
          : st.theme === "engrave" ? `<div class="rule2" style="width:250px;margin-bottom:30px;"></div>`
          : `<div style="width:96px;height:8px;background:${st.accent};border-radius:4px;margin-bottom:32px;"></div>`}
        <div class="m-el m-sub" style="font-size:${SUB_FS}px;color:${st.soft};line-height:1.6;font-weight:600;">${subHtml}</div>
       </div>`);
  return `<!doctype html><html><head><meta charset="utf-8"><style>${baseCss(st, seed)}</style></head><body>
  ${wobbleDefs(seed)}
  ${textureLayer(st)}
  ${washBehind}
  ${cornerDecor(st, seed)}
  ${frameDiv}
  ${st.theme === "note" ? ruledBg(M - 26, 96, W - (M - 26) * 2, H - 192, 82, 0.25) : ""}
  ${spine}
  <!-- 标题区按内容高度自适应并垂直居中：短标题大字撑满、长标题「主标题 + 副标题」不留大洞 -->
  <div style="position:absolute;left:${M}px;right:${M}px;top:50%;transform:translateY(-50%);">
    ${headRule}
    <div>${tagsRow(doc, st)}</div>
    ${titleWrap}
    ${leadBlock}
  </div>
  ${motifDecor(st, seed)}
  </body></html>`;
}

/** 重点标记：「」引用句上标记、短标签（≤6字）着强调色，纯文字页也有层次。 */
function decorate(text, st) {
  let out = esc(text);
  out = out.replace(/「([^」]+)」/g, (_m, inner) => `「${markWrap(inner, st)}」`);
  out = out.replace(/^([^「，。、：:]{2,6})(：)/, (_m, label, colon) => {
    const labelColor = st.theme === "chalk" ? "#e8674f" : st.accent; // 黑板上标签用红粉笔
    return `<span style="color:${labelColor};font-weight:800;">${label}</span>${colon}`;
  });
  return out;
}
/** 标题下划线（按媒材） */
function headingRule(st, seed) {
  switch (st.theme) {
    case "wobble": case "note": return `<div style="margin-top:26px;">${handStroke(300, st, seed + 11)}</div>`;
    case "torn": return `<div style="margin-top:30px;width:190px;height:18px;background:${st.accent};clip-path:${tornClip(seed + 13)};"></div>`;
    case "chalk": return `<div style="margin-top:26px;">${handStroke(300, st, seed + 17, { sw: 9, color: st.ink, amp: 4 })}</div>`;
    case "wash": return `<div style="margin:28px auto 0;width:180px;height:16px;background:${st.accent};opacity:.55;border-radius:10px 22px 12px 20px;"></div>`;
    case "sketch": return `<div style="margin-top:26px;">${handStroke(300, st, seed + 19, { sw: 10, amp: 6 })}</div>`;
    case "vector": return `<div style="margin-top:28px;display:flex;gap:10px;"><div style="width:120px;height:12px;background:${st.accent};"></div><div style="width:44px;height:12px;background:${st.mark};"></div></div>`;
    case "editorial": return `<div class="rule2" style="margin-top:30px;width:320px;"></div>`;
    case "engrave": return `<div style="margin-top:26px;display:flex;align-items:center;gap:14px;width:380px;"><i style="flex:1;height:2px;background:${st.ink};"></i><i style="width:10px;height:10px;border:1.5px solid ${st.ink};transform:rotate(45deg);"></i><i style="flex:1;height:1px;background:${st.ink};"></i></div>`;
    case "aquarelle": return `<div style="margin-top:26px;">${handStroke(320, st, seed + 23, { sw: 16, amp: 6, color: st.accent })}</div>`;
    default: return `<div style="width:96px;height:8px;background:${st.accent};border-radius:4px;margin-top:30px;"></div>`;
  }
}
/** 条目起始标记（无图标时） */
function bulletMark(st, fs, lh) {
  switch (st.theme) {
    case "wobble": return `<span style="flex:0 0 auto;margin-top:${Math.round(fs * 0.32)}px;">${handStroke(64, st, fs * 17, { h: 30, sw: 9, amp: 3 })}</span>`;
    case "note": return `<span style="flex:0 0 auto;width:${Math.round(fs * 0.36)}px;height:${Math.round(fs * 0.36)}px;border:4px solid ${st.accent};border-radius:50%;background:${st.mark};margin-top:${Math.round(fs * 0.42)}px;"></span>`;
    case "torn": return `<span style="flex:0 0 auto;width:22px;height:22px;background:${st.accent};margin-top:${Math.round(fs * 0.5)}px;transform:rotate(45deg);"></span>`;
    case "chalk": return `<span style="flex:0 0 auto;margin-top:${Math.round(fs * 0.34)}px;">${handStroke(56, st, fs * 23, { h: 26, sw: 8, amp: 3, color: st.ink })}</span>`;
    case "wash": case "sketch": return `<span style="flex:0 0 auto;margin-top:${Math.round(fs * 0.32)}px;">${handStroke(56, st, fs * 19, { h: 28, sw: 8, amp: 3 })}</span>`;
    case "vector": return `<span style="flex:0 0 auto;width:${Math.round(fs * 0.38)}px;height:${Math.round(fs * 0.38)}px;background:${st.accent};margin-top:${Math.round(fs * 0.34)}px;"></span>`;
    case "editorial": return `<span style="flex:0 0 auto;width:3px;height:${Math.round(fs * 0.9)}px;background:${st.ink};margin-top:${Math.round(fs * 0.22)}px;"></span>`;
    case "engrave": return `<span style="flex:0 0 auto;width:${Math.round(fs * 0.26)}px;height:${Math.round(fs * 0.26)}px;border:2px solid ${st.ink};transform:rotate(45deg);margin-top:${Math.round(fs * 0.46)}px;"></span>`;
    case "aquarelle": return `<span style="flex:0 0 auto;width:${Math.round(fs * 0.36)}px;height:${Math.round(fs * 0.36)}px;border-radius:50%;background:${st.accent};opacity:.45;filter:blur(1.6px);margin-top:${Math.round(fs * 0.4)}px;"></span>`;
    default: return `<span style="flex:0 0 auto;width:14px;height:${Math.round(fs * 0.62)}px;background:${st.accent};border-radius:7px;margin-top:${Math.round(fs * 0.42)}px;"></span>`;
  }
}

/** 去掉 emoji 图标（✅/✔/✓ 保留，供手绘勾使用）：正式版式不再混入表情符号 */
function stripEmoji(text) {
  return String(text || "")
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{2300}-\u{23FF}\u{FE0F}\u{200D}]/gu, (ch) => (/[✅✔✓]/.test(ch) ? ch : ""))
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

function contentHtml(page, st, seed, baseSeed = seed) {
  const items = page.items;
  const pad = st.itemPad || 0;
  const fs = fitFont(items, pad, widthFactor(st));
  const lh = lineHeightOf(fs);
  const zl = (st.theme === "wash" || st.theme === "sketch") ? 168 : M;
  const rawHeading = page.heading || "";
  const headingText = st.noEmoji ? stripEmoji(rawHeading) : rawHeading;
  const headingSize = headingText.length <= 8 ? 62 : headingText.length <= 14 ? 52 : 44;
  // 单条：巨字垂直居中；多条：条目分布撑满版心（消灭上下空白）
  const justify = items.length === 1 ? "center" : "space-between";
  const rows = items.map((it, i) => {
    // 正式媒材自动清理 emoji；✅/✔/✓ 保留给手绘勾
    const allowTick = /[✅✔✓]/.test(it.icon || "");
    const rowIcon = st.noEmoji && !allowTick ? "" : it.icon;
    const rawText = st.noEmoji ? stripEmoji(it.text) : it.text;
    // 杂志版：首条首字下沉（drop cap）
    let textHtml = decorate(rawText, st);
    if (st.theme === "editorial" && i === 0 && rawText.length > 20) {
      textHtml = `<span style="float:left;font-size:${Math.round(fs * 1.95)}px;line-height:.92;font-weight:800;color:${st.accent};margin:6px 16px 0 0;">${esc(rawText[0])}</span>${decorate(rawText.slice(1), st)}`;
    }
    const row = `
    <div style="display:flex;gap:28px;align-items:flex-start;">
      ${st.theme === "flat"
        ? (rowIcon ? `<span style="flex:0 0 auto;font-size:${Math.round(fs * 0.92)}px;line-height:${lh};">${esc(rowIcon)}</span>` : bulletMark(st, fs, lh))
        : (styleIcon(rowIcon, st, seed + i, "item") || bulletMark(st, fs, lh))}
      <span class="m-el item-tx${st.theme === "chalk" ? " chalk-tx" : ""}" style="flex:1;font-size:${fs}px;line-height:${lh};font-weight:600;">${textHtml}</span>
    </div>`;
    if (st.theme !== "torn") return row;
    // 剪纸媒材：条目装进撕边纸卡，微角度错落
    return `<div style="clip-path:${tornClip(seed + i * 31)};background:#fdfaf2;padding:26px 30px;box-shadow:4px 6px 0 rgba(0,0,0,.10);transform:rotate(${i % 2 ? 0.7 : -0.7}deg);">${row}</div>`;
  }).join("");
  return `<!doctype html><html><head><meta charset="utf-8"><style>${baseCss(st, seed)}</style></head><body>
  ${wobbleDefs(seed)}
  ${textureLayer(st)}
  ${cornerDecor(st, seed)}
  ${st.theme === "note" ? `<div class="frame"></div><div class="frame2"></div>${ruledBg(M - 26, 306, W - (M - 26) * 2, ZONE_H, lh * fs)}` : ""}
  ${st.theme === "card" ? `<div class="card"></div>` : ""}
  ${st.theme === "wash" ? edgeElements(st, seed) : ""}
  ${st.theme === "sketch" ? sketchElements(st, seed, baseSeed) : ""}
  ${page.heading ? (st.theme === "card"
    ? `<div style="position:absolute;left:${M}px;right:${M}px;top:104px;"><span class="m-el m-sec card-band" style="font-size:${headingSize}px;font-weight:800;">${st.theme === "flat" && page.icon && !st.noEmoji ? `<span style="margin-right:16px;">${esc(page.icon)}</span>` : ""}${esc(headingText)}</span></div>`
    : `<div class="m-el m-sec" style="position:absolute;left:${zl}px;right:${zl}px;top:104px;font-size:${headingSize}px;font-weight:800;line-height:1.3;${st.theme === "wash" ? "text-align:center;" : ""}">
    ${st.theme === "flat" && page.icon && !st.noEmoji ? `<span style="margin-right:18px;">${esc(page.icon)}</span>` : ""}${st.theme === "chalk" ? `<span class="chalk-tx">${jitterText(headingText, seed + 3)}</span>` : esc(headingText)}
    ${headingRule(st, seed)}
  </div>`) : ""}
  <div style="position:absolute;left:${zl}px;right:${zl}px;top:306px;height:${ZONE_H}px;display:flex;flex-direction:column;justify-content:${justify};">
    ${rows}
  </div>
  </body></html>`;
}

function endingHtml(doc, st, seed) {
  const gW = (st.glyphW || 1) * ((st.theme === "wash" || st.theme === "sketch") ? 1.23 : 1);
  const outro = st.noEmoji ? stripEmoji(doc.outro || doc.title) : (doc.outro || doc.title);
  const { size, lines } = fitTitle(outro, 2, gW);
  const q = lines.map((l) => `<div class="m-el" style="line-height:1.35;">${esc(l)}</div>`).join("");
  const frameDiv = st.theme === "wobble" ? `<div class="frame"></div>`
    : st.theme === "note" ? `<div class="frame"></div><div class="frame2"></div>`
    : st.theme === "engrave" ? `<div class="engrave-frame"></div>`
    : st.theme === "card" ? `<div class="card"></div>` : "";
  const qCls = st.theme === "chalk" ? " chalk-tx" : "";
  const quoteDeco = st.theme === "editorial"
    ? `<div style="color:${st.accent};font-size:120px;line-height:.6;font-family:${st.display};margin-bottom:26px;">「</div>`
    : st.theme === "engrave"
    ? `<div style="display:flex;align-items:center;gap:14px;width:360px;margin-bottom:40px;"><i style="flex:1;height:2px;background:${st.ink};"></i><i style="width:10px;height:10px;border:1.5px solid ${st.ink};transform:rotate(45deg);"></i><i style="flex:1;height:1px;background:${st.ink};"></i></div>`
    : "";
  return `<!doctype html><html><head><meta charset="utf-8"><style>${baseCss(st, seed)}</style></head><body>
  ${wobbleDefs(seed)}
  ${textureLayer(st)}
  ${cornerDecor(st, seed)}
  ${frameDiv}
  ${st.theme === "note" ? ruledBg(M - 26, 96, W - (M - 26) * 2, H - 192, 82, 0.25) : ""}
  ${st.theme === "wash" ? edgeElements(st, seed) : ""}
  ${st.theme === "sketch" ? sketchElements(st, seed + 73, seed) : ""}
  <div style="position:absolute;left:${(st.theme === "wash" || st.theme === "sketch" || st.theme === "aquarelle") ? 168 : M}px;right:${(st.theme === "wash" || st.theme === "sketch" || st.theme === "aquarelle") ? 168 : M}px;top:480px;${(st.theme === "wash" || st.theme === "aquarelle") ? "text-align:center;" : ""}">
    ${"" /* 手绘插图尾页同样用元素点缀，不放整图 */}
    ${st.theme === "engrave" ? `<div class="rule2" style="width:260px;margin-bottom:54px;"></div>`
      : st.theme === "aquarelle" ? `<div style="margin-bottom:54px;">${handStroke(300, st, seed + 53, { h: 30, sw: 16, color: st.accent })}</div>`
      : `<div style="width:96px;height:8px;background:${st.accent};border-radius:4px;margin-bottom:72px;${st.theme === "wash" ? "margin-left:auto;margin-right:auto;" : ""}"></div>`}
    ${quoteDeco}
    <div class="m-el m-title${qCls}" data-fit-title data-max-h="${Math.round(size * 1.35 * 3 + 30)}" style="font-size:${size}px;font-weight:800;line-height:1.35;">${q}</div>
  </div>
  </body></html>`;
}

/* --------------------------- 出图计划 --------------------------- */

function buildPages(draft, style, opts = {}) {
  const st = Object.assign({}, PALETTES[style] || PALETTES.paper, opts.tint || {}, opts.noEmoji ? { noEmoji: true } : {});
  const doc = parseDraft(draft);
  const seed = hashSeed(doc.title) + (opts.seedShift || 0);
  const pages = [];
  pages.push({ name: "cover", html: coverHtml(doc, st, seed, opts.kind) });
  let pageNo = 0;
  for (const sec of doc.sections) {
    const chunks = chunkItems(sec.items, st.itemPad || 0, widthFactor(st));
    chunks.forEach((items, i) => {
      pageNo += 1;
      pages.push({
        name: `content${pageNo}`,
        html: contentHtml(
          { icon: sec.icon, heading: i === 0 ? sec.heading : `${sec.heading}`.trim(), items },
          st,
          seed + pageNo * 101,
          seed
        ),
      });
    });
  }
  pages.push({ name: "ending", html: endingHtml(doc, st, seed) });
  return pages;
}

/* --------------------------- 页面级 API（media.ts 按 CardPage 单页渲染用） --------------------------- */
function pageDocFromCard(page) {
  return {
    title: page.title || "",
    lead: page.subtitle || "",
    tags: Array.isArray(page.tags) ? page.tags : [],
    outro: page.kind === "ending" ? (page.subtitle || page.title || "") : (page.outro || ""),
  };
}
/** 封面变体装饰：序列带 / 迷你图表 / VS+星级 / 印章（同材质内区分封面身份） */
function coverDecor(variant, st, seed, doc) {
  if (variant === "numbers") {
    return `<div class="m-el" style="position:absolute;left:84px;bottom:170px;display:flex;align-items:center;gap:26px;font-size:52px;font-weight:900;color:${st.accent};">
      <span>01</span><span style="opacity:.4;">—</span><span>02</span><span style="opacity:.4;">—</span><span>03</span>
      <span style="font-size:30px;font-weight:600;opacity:.65;color:${st.ink};">→ 按顺序来</span></div>`;
  }
  if (variant === "chart") {
    return `<div style="position:absolute;right:84px;bottom:150px;display:flex;align-items:flex-end;gap:30px;">
      <div style="width:56px;height:120px;background:${st.accent};border-radius:10px;opacity:.85;"></div>
      <div style="width:56px;height:190px;background:${st.accent};border-radius:10px;opacity:.65;"></div>
      <div style="width:56px;height:92px;background:${st.accent};border-radius:10px;opacity:.45;"></div>
    </div>`;
  }
  if (variant === "vs") {
    const stars = (n) => {
      let s = "";
      for (let i = 0; i < 5; i += 1) {
        s += `<svg width="30" height="30" viewBox="0 0 24 24" style="display:inline-block;"><path d="M 12 2 L 14.9 8.6 L 22 9.3 L 16.6 14.1 L 18.2 21 L 12 17.3 L 5.8 21 L 7.4 14.1 L 2 9.3 L 9.1 8.6 Z" fill="${i < n ? st.accent : "none"}" stroke="${st.accent}" stroke-width="1.6" opacity="${i < n ? 1 : 0.35}"/></svg>`;
      }
      return s;
    };
    return `<div class="m-el" style="position:absolute;right:96px;top:130px;width:150px;height:150px;border-radius:50%;border:6px solid ${st.accent};color:${st.accent};font-size:52px;font-weight:900;display:flex;align-items:center;justify-content:center;transform:rotate(9deg);">VS</div>
      <svg style="position:absolute;inset:0;" width="${W}" height="${H}"><line x1="${W * 0.12}" y1="${H * 0.52}" x2="${W * 0.88}" y2="${H * 0.46}" stroke="${st.accent}" stroke-width="5" stroke-dasharray="26 18" opacity="0.45"/></svg>
      <div style="position:absolute;left:84px;bottom:180px;"><div style="font-size:30px;opacity:.7;margin-bottom:8px;">常见做法</div>${stars(2)}</div>
      <div style="position:absolute;right:84px;bottom:180px;text-align:right;"><div style="font-size:30px;opacity:.7;margin-bottom:8px;">推荐做法</div>${stars(5)}</div>`;
  }
  if (variant === "stamp") {
    const word = stampLabel(doc, (doc && doc.title) || "");
    return `<div class="m-el" style="position:absolute;right:76px;top:116px;width:196px;height:196px;border:7px solid ${st.accent};border-radius:50%;color:${st.accent};font-size:56px;font-weight:900;display:flex;align-items:center;justify-content:center;transform:rotate(11deg);opacity:.88;">${word}</div>`;
  }
  if (variant === "seal") {
    return `<div class="m-el" style="position:absolute;right:96px;bottom:190px;width:150px;height:150px;background:#B23A2E;color:#F7F2E8;font-size:58px;font-weight:900;display:flex;align-items:center;justify-content:center;border-radius:12px;transform:rotate(-7deg);opacity:.9;font-family:${st.display || st.font};">墨</div>`;
  }
  if (variant === "flat") {
    return `<div style="position:absolute;right:0;bottom:0;">
      <svg width="360" height="300" viewBox="0 0 360 300">
        <circle cx="270" cy="230" r="110" fill="${st.accent}" opacity="0.9"/>
        <rect x="120" y="180" width="120" height="120" rx="18" fill="${st.ink}" opacity="0.12"/>
        <path d="M40 300 L140 170 L240 300 Z" fill="${st.accent}" opacity="0.35"/>
      </svg></div>`;
  }
  if (variant === "burst") {
    return `<div class="m-el" style="position:absolute;right:70px;top:110px;">
      <svg width="230" height="230" viewBox="0 0 230 230">
        ${Array.from({ length: 12 }, (_, i) => {
          const a = (i / 12) * Math.PI * 2;
          return `<line x1="115" y1="115" x2="${115 + Math.cos(a) * 108}" y2="${115 + Math.sin(a) * 108}" stroke="${st.accent}" stroke-width="14" stroke-linecap="round" opacity="0.9"/>`;
        }).join("")}
      </svg></div>`;
  }
  if (variant === "cream") {
    return `<div style="position:absolute;left:84px;right:84px;top:92px;height:5px;background:${st.accent};opacity:.85;"></div>
      <div style="position:absolute;left:84px;right:84px;top:110px;height:2px;background:${st.ink};opacity:.35;"></div>
      <div class="m-el" style="position:absolute;left:84px;top:130px;font-size:28px;letter-spacing:.42em;opacity:.55;">CREAM MAGAZINE</div>`;
  }
  return "";
}
/** 配图封面（图注解读 / 手绘插画系列）：上图下题。 */
function coverPhotoHtml(doc, st, seed, kindOverride) {
  const gW = (st.glyphW || 1) * 1.04;
  const split = splitCoverTitle(doc.title);
  // 上图下题：图占 84..784，标题区剩余约 560px，副标题最多 2 行
  const sub = split.sub ? capSubLines(split.sub, 34, W - 168, 2) : { lines: [], truncated: false };
  const subH = sub.lines.length ? sub.lines.length * 34 * 1.5 + 26 : 0;
  const { size, lines } = fitTitleMax(split.main || doc.title, Math.max(160, 560 - 48 - 40 - subH - 40), gW);
  const title = lines.map((l) => `<div class="m-el m-title" style="line-height:1.32;">${highlight(l, st)}</div>`).join("");
  const hasSub = sub.lines.length > 0;
  const titleBlock = `<div data-fit-title data-max-h="${Math.round(size * 1.32 * lines.length + 12)}" style="margin-top:52px;font-size:${size}px;font-weight:900;">${title}</div>`;
  const subBlock = hasSub
    ? `<div class="m-el m-sub" style="margin-top:26px;font-size:34px;line-height:1.5;color:${st.soft};font-weight:600;">${sub.lines.map((l) => `<div>${esc(l)}</div>`).join("")}</div>`
    : "";
  const inner = `
    <div style="position:absolute;left:64px;right:64px;top:84px;height:700px;overflow:hidden;border-radius:18px;filter:${st.medium === "sumie" ? "grayscale(0.92) contrast(1.1)" : st.medium === "marker" ? "saturate(1.55) contrast(1.12)" : st.medium === "flat" ? "saturate(1.3) contrast(1.05)" : "none"};">${illoScene(st, seed + 9, 952, 700, 1, kindOverride)}</div>
    <div style="position:absolute;left:84px;right:84px;top:${hasSub ? 826 : 842}px;">
      ${tagsRow(doc, st)}
      ${titleBlock}
      ${subBlock}
      <div style="width:140px;height:8px;background:${st.accent};border-radius:4px;margin-top:22px;"></div>
    </div>`;
  return pageShell(st, seed, inner);
}
/** 便签纸：黄色便签卡 + 胶带 + 点阵（memo 主题专用） */
function memoTape(x, y, rot) {
  return `<div style="position:absolute;left:${x}px;top:${y}px;width:230px;height:66px;background:rgba(255,255,255,0.6);border-left:3px dashed rgba(0,0,0,0.1);border-right:3px dashed rgba(0,0,0,0.1);transform:rotate(${rot}deg);"></div>`;
}
function coverMemoHtml(doc, st, seed) {
  const gW = (st.glyphW || 1) * 1.17; // 标题区收窄（156 边距），字宽预算同步放大
  const split = splitCoverTitle(doc.title);
  const subText = split.sub || doc.lead || "";
  const sub = subText ? capSubLines(subText, 38, W - 312, 3) : { lines: [], truncated: false };
  const subH = sub.lines.length ? sub.lines.length * 38 * 1.55 + 48 : 0;
  const { size, lines } = fitTitleMax(split.main || doc.title, Math.max(260, 880 - 58 - subH - 80), gW);
  const title = lines.map((l) => `<div class="m-el m-title" style="line-height:1.3;">${highlight(l, st)}</div>`).join("");
  const inner = `
    ${memoTape(428, 52, -7)}
    <div style="position:absolute;left:96px;right:96px;top:170px;height:880px;background:${st.note};border-radius:10px;transform:rotate(-1.1deg);box-shadow:0 24px 48px rgba(0,0,0,.18);"></div>
    ${memoTape(432, 142, 5)}
    <div style="position:absolute;left:156px;right:156px;top:50%;transform:translateY(-50%);">
      ${tagsRow(doc, st)}
      <div data-fit-title data-max-h="${Math.round(size * 1.3 * lines.length + 16)}" style="margin-top:58px;font-size:${size}px;font-weight:900;">${title}</div>
      ${sub.lines.length ? `<div class="m-el m-sub" style="margin-top:48px;font-size:38px;line-height:1.55;opacity:.82;">${sub.lines.map((l) => `<div>${esc(l)}</div>`).join("")}</div>` : ""}
    </div>`;
  return pageShell(st, seed, inner);
}
function contentMemoHtml(page, st, seed) {
  const items = (page.items || []).slice(0, 5);
  const fs = items.length <= 1 ? 62 : items.length <= 2 ? 52 : items.length <= 3 ? 46 : 40;
  const cards = items.map((it, i) => `
    <div class="m-el" style="background:${st.note};border-radius:10px;padding:30px 34px;transform:rotate(${(i % 2 ? 0.8 : -0.8)}deg);box-shadow:0 14px 30px rgba(0,0,0,.13);font-size:${fs}px;line-height:1.5;font-weight:600;">
      ${decorate(it.text, st)}
    </div>`).join(`<div style="height:34px;"></div>`);
  const inner = `${structHeading(page, st, seed, M, 54, false)}
    <div style="position:absolute;left:${M + 16}px;right:${M + 16}px;top:300px;bottom:150px;display:flex;flex-direction:column;justify-content:space-evenly;">${cards}</div>`;
  return pageShell(st, seed, inner);
}
function renderCoverHtml(page, style, opts = {}) {
  const st = Object.assign({}, PALETTES[style] || PALETTES.paper, opts.tint || {}, opts.noEmoji ? { noEmoji: true } : {});
  const seed = hashSeed(page.title || "cover") + (opts.seedShift || 0);
  const doc = pageDocFromCard(page);
  const variant = String(opts.variant || "");
  if (st.theme === "memo") return coverMemoHtml(doc, st, seed);
  const parts = variant.split("+").map((p) => p.trim()).filter(Boolean);
  const isPhoto = parts.includes("photo");
  const html = isPhoto
    ? coverPhotoHtml(doc, st, seed, opts.kind)
    : coverHtml(doc, st, seed, opts.kind);
  const deco = parts.filter((p) => p !== "photo").map((p) => coverDecor(p, st, seed, doc)).join("");
  return deco ? html.replace("</body>", `${deco}</body>`) : html;
}
/* --------------------------- 模板结构层（页面结构必须与模板名字相符） --------------------------- */
function pageShell(st, seed, inner) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>${baseCss(st, seed)}</style></head><body>
  ${wobbleDefs(seed)}
  ${textureLayer(st)}
  ${cornerDecor(st, seed)}
  ${st.theme === "note" ? ruledBg(M - 26, 96, W - (M - 26) * 2, H - 192, 82, 0.25) : ""}
  ${st.theme === "wash" ? edgeElements(st, seed) : ""}
  ${st.theme === "sketch" ? sketchElements(st, seed + 73, seed) : ""}
  ${inner}
  </body></html>`;
}
function structHeading(page, st, seed, zl, headingSize, centered) {
  if (!page.heading) return "";
  return `<div class="m-el m-sec" style="position:absolute;left:${zl}px;right:${zl}px;top:104px;font-size:${headingSize}px;font-weight:800;line-height:1.3;${centered ? "text-align:center;" : ""}">
    ${st.theme === "chalk" ? `<span class="chalk-tx">${jitterText(page.heading, seed + 3)}</span>` : esc(page.heading)}
    ${headingRule(st, seed)}
  </div>`;
}
/** 步骤清单：编号步骤流（大编号 + 标题：说明 + 连线） */
function structSteps(page, st, seed) {
  const items = (page.items || []).slice(0, 6);
  const zl = (st.theme === "wash" || st.theme === "sketch") ? 168 : M + 24;
  const fs = items.length <= 2 ? 46 : 40;
  const lh = 1.55;
  // 正文本身没有序号时，不再硬加 01/02，改用圆点标记。
  const showNum = page.numbered === true;
  const rows = items.map((it, i) => {
    const m = /^(.{1,28}?)[：:]\s*(.*)$/.exec(it.text.trim());
    let title = "";
    let desc = "";
    if (m) {
      title = m[1];
      desc = m[2];
    } else {
      // 无「标题：说明」结构时按分句拆，正文不丢
      const cm = /^([^，。！？；]{1,14})[，,。！？；]?\s*(.*)$/.exec(it.text.trim());
      title = cm && cm[2] ? cm[1] : "";
      desc = cm && cm[2] ? cm[2] : it.text.trim();
    }
    const num = String(i + 1).padStart(2, "0");
    return `<div class="m-el" style="display:flex;gap:34px;align-items:flex-start;">
      <div style="flex:0 0 auto;position:relative;width:128px;text-align:center;">
        ${showNum
          ? `<div style="font-size:92px;font-weight:900;color:${st.accent};line-height:1;">${num}</div>
             <div style="height:7px;width:72px;background:${st.accent};border-radius:4px;margin:12px auto 0;opacity:.85;"></div>
             ${i < items.length - 1 ? `<div style="position:absolute;left:61px;top:122px;bottom:-52px;width:4px;background:repeating-linear-gradient(180deg,${st.ink} 0 10px,transparent 10px 22px);opacity:.22;"></div>` : ""}`
          : `<div style="width:20px;height:20px;border-radius:50%;background:${st.accent};margin:30px auto 0;"></div>`}
      </div>
      <div style="flex:1;padding-top:8px;">
        <div style="font-size:${Math.round(fs * 1.05)}px;font-weight:800;line-height:1.35;">${highlight(title, st)}</div>
        ${desc ? `<div style="margin-top:14px;font-size:${fs}px;line-height:${lh};opacity:.86;">${decorate(desc, st)}</div>` : ""}
      </div>
    </div>`;
  }).join(`<div style="height:56px;"></div>`);
  const inner = `${structHeading(page, st, seed, M, 56, false)}
    <div style="position:absolute;left:${zl}px;right:${M}px;top:320px;bottom:150px;display:flex;flex-direction:column;justify-content:space-between;">${rows}</div>`;
  return pageShell(st, seed, inner);
}
/** 图注解读：配图 + 图注 + 解读（图在上、注在中、解读在下） */
function structCaption(page, st, seed) {
  const items = (page.items || []).slice(0, 3);
  const first = items[0] || { text: page.heading || page.title || "" };
  const qm = /[「『“"]([^」』”"]+)[」』”"]/.exec(first.text);
  const capText = qm ? qm[1] : shorten(first.text.replace(/^[✅✔✓📌🔍⏰\s]+/, ""), 28);
  // 解读 = 图注之外的剩余内容，不与图注重复
  const firstRest = qm
    ? first.text.replace(qm[0], "").replace(/^[：:，,\s]+/, "")
    : first.text.replace(/^[✅✔✓📌🔍⏰\s]+/, "").replace(capText, "").replace(/^[，,。：:、\s]+/, "");
  const notes = [firstRest, ...items.slice(1).map((it) => it.text.replace(/^[✅✔✓📌🔍⏰\s]+/, ""))]
    .filter(Boolean)
    .slice(0, 3);
  const inner = `
    <div style="position:absolute;left:${M}px;right:${M}px;top:96px;height:620px;overflow:hidden;border-radius:18px;">${illoScene(st, seed + 5, W - M * 2, 620, 1)}</div>
    <div style="position:absolute;left:${M}px;right:${M}px;top:772px;">
      <div class="m-el m-title" data-fit-title data-max-h="${Math.round(50 * 1.42 * 3 + 30)}" style="font-size:50px;font-weight:800;line-height:1.42;">「${highlight(capText, st)}」</div>
      <div style="width:120px;height:6px;background:${st.accent};border-radius:3px;margin:38px 0 42px;"></div>
      ${notes.map((n) => `<div class="m-el" style="display:flex;gap:18px;font-size:38px;line-height:1.55;margin-bottom:28px;"><span style="color:${st.accent};font-weight:900;flex:0 0 auto;">—</span><span>${decorate(n, st)}</span></div>`).join("")}
    </div>`;
  return pageShell(st, seed, inner);
}
/** 大字公告：公告体（巨字标题 + 公告正文 + 印章） */
function structPoster(page, st, seed) {
  const items = (page.items || []);
  const raw = items.length ? items.map((it) => it.text).join(" ") : (page.heading || page.title || "");
  const clean = raw.replace(/^[✅✔✓📌🔍⏰\s]+/, "");
  const headline = shorten(clean.split(/[，,。！？；：:]/)[0] || clean, 20);
  const support = shorten(clean.slice(headline.length).replace(/^[，,。！？；：:\s]+/, ""), 42);
  // 大字公告：强制均分行 + 字号按行宽反推（字少字大，占版心 94%，上限 158px）
  const nLines = headline.length <= 6 ? 1 : headline.length <= 11 ? 2 : 3;
  const perLine = Math.ceil(headline.length / nLines);
  const lines = [];
  for (let i = 0; i < headline.length; i += perLine) lines.push(headline.slice(i, i + perLine));
  const size = Math.min(158, Math.floor(((W - M * 2) * 0.94) / Math.max(5, ...lines.map((l) => l.length)) / (st.glyphW || 1)));
  const body = lines.map((l) => `<div class="m-el m-title" style="line-height:1.28;">${highlight(l, st)}</div>`).join("");
  // 印章词跟着正文走：优先取话题/小标题，没有再取标题前几字，避免固定「干货/避坑」和内容不符。
  const stampWord = stampLabel(page, `${headline} ${support}`);
  const inner = `
    <div class="m-el" style="position:absolute;right:72px;top:112px;width:196px;height:196px;border:7px solid ${st.accent};border-radius:50%;color:${st.accent};font-size:56px;font-weight:900;display:flex;align-items:center;justify-content:center;transform:rotate(11deg);opacity:.88;">${stampWord}</div>
    <div style="position:absolute;left:${M}px;right:${M}px;top:${34 - (lines.length - 2) * 8}%;">
      <div data-fit-title data-max-h="${Math.round(size * 1.28 * lines.length + 24)}" style="font-size:${size}px;font-weight:900;">${body}</div>
      ${support ? `<div class="m-el" style="margin-top:52px;font-size:42px;line-height:1.55;opacity:.85;">${decorate(support, st)}</div>` : ""}
    </div>`;
  return pageShell(st, seed, inner);
}
/** 对比测评：测评体（A/B 卡 + 星级 + 结论条） */
function structVersus(page, st, seed) {
  const items = (page.items || []).slice(0, 8);
  const good = items.filter((it) => /✅|✔|✓|正确/.test(it.text));
  const bad = items.filter((it) => !/✅|✔|✓|正确/.test(it.text));
  const colW = 428, gap = 32;
  const stars = (n) => {
    let s = "";
    for (let i = 0; i < 5; i += 1) {
      const d = i < n
        ? "M 12 2 L 14.9 8.6 L 22 9.3 L 16.6 14.1 L 18.2 21 L 12 17.3 L 5.8 21 L 7.4 14.1 L 2 9.3 L 9.1 8.6 Z"
        : "M 12 2 L 14.9 8.6 L 22 9.3 L 16.6 14.1 L 18.2 21 L 12 17.3 L 5.8 21 L 7.4 14.1 L 2 9.3 L 9.1 8.6 Z";
      s += `<svg width="30" height="30" viewBox="0 0 24 24" style="display:inline-block;"><path d="${d}" fill="${i < n ? st.accent : "none"}" stroke="${st.accent}" stroke-width="1.6" opacity="${i < n ? 1 : 0.35}"/></svg>`;
    }
    return s;
  };
  const mk = (list, label, labelColor, mark, n) => `
    <div style="width:${colW}px;background:${st.ink}0a;border-radius:20px;padding:30px 28px;">
      <div class="m-el" style="font-size:42px;font-weight:900;color:${labelColor};">${mark} ${label}</div>
      <div class="m-el" style="margin:16px 0 24px;">${stars(n)}</div>
      ${list.length
        ? list.map((it) => `<div class="m-el" style="font-size:36px;line-height:1.5;margin-bottom:20px;padding-left:20px;border-left:5px solid ${labelColor};">${decorate(it.text.replace(/^[✅✔✓⚠️\-\s]+/, ""), st)}</div>`).join("")
        : `<div class="m-el" style="font-size:34px;opacity:.5;">—</div>`}
    </div>`;
  const verdict = good.length ? shorten((good[0].text || "").replace(/^[✅✔✓\s]*(正确说法)?[：:]\s*/, ""), 30) : shorten((items[0] || { text: "" }).text, 30);
  const inner = `${structHeading(page, st, seed, M, 56, true)}
    <div style="position:absolute;left:${M}px;right:${M}px;top:300px;display:flex;gap:${gap}px;align-items:stretch;">
      ${mk(bad, "常见做法", "#c0392b", "✕", 2)}
      ${mk(good, "推荐做法", st.accent, "✓", 5)}
    </div>
    <div class="m-el" style="position:absolute;left:${M}px;right:${M}px;bottom:170px;background:${st.accent};color:${st.bg};border-radius:18px;padding:28px 34px;font-size:40px;font-weight:800;">测评结论：${esc(verdict)}</div>`;
  return pageShell(st, seed, inner);
}
/** 数据信息图：大数字 + 条形图行（无数字内容走序号大字，正文一字不丢） */
function structData(page, st, seed) {
  const items = (page.items || []).slice(0, 5);
  const statOf = (t) => /(\d+(?:\.\d+)?)\s*(%|成|倍|个|件|条|天|月|年|次|分|秒|万|元)?/.exec(t);
  const fs = items.length <= 2 ? 44 : items.length <= 3 ? 40 : 36;
  const rows = items.map((it, i) => {
    const m = statOf(it.text);
    const text = it.text.replace(/^[✅✔✓⚠️📌🔍⏰\-\s]+/, "");
    const num = m ? esc(m[1]) : String(i + 1).padStart(2, "0");
    const unit = m && m[2] ? esc(m[2]) : "";
    const w = m && m[2] === "%" ? Math.min(100, parseFloat(m[1])) : 30 + (hashSeed(it.text) % 55);
    return `<div class="m-el">
      <div style="display:flex;gap:30px;align-items:flex-start;">
        <div style="flex:0 0 auto;min-width:158px;text-align:center;">
          <span style="font-size:${m ? 100 : 74}px;font-weight:900;color:${st.accent};line-height:1.05;">${num}</span><span style="font-size:38px;font-weight:800;color:${st.accent};">${unit}</span>
        </div>
        <div style="flex:1;font-size:${fs}px;line-height:1.5;">${decorate(text, st)}</div>
      </div>
      <div style="height:22px;background:${st.ink}14;border-radius:11px;overflow:hidden;margin-top:18px;"><div style="height:100%;width:${w}%;background:${st.accent};border-radius:11px;opacity:${0.55 + i * 0.12};"></div></div>
    </div>`;
  }).join("");
  const inner = `${structHeading(page, st, seed, M, 56, true)}
    <div style="position:absolute;left:${M}px;right:${M}px;top:300px;bottom:150px;display:flex;flex-direction:column;justify-content:space-evenly;">${rows}</div>`;
  return pageShell(st, seed, inner);
}
const STRUCTURES = {
  steps: structSteps, versus: structVersus, datachart: structData, poster: structPoster, caption: structCaption,
};

function renderContentHtml(page, style, opts = {}) {
  const st = Object.assign({}, PALETTES[style] || PALETTES.paper, opts.tint || {}, opts.noEmoji ? { noEmoji: true } : {});
  const base = hashSeed(page.title || page.heading || page.section || "c") + (opts.seedShift || 0);
  const seed = base + (page.index || 0) * 101;
  const spec = STRUCTURES[opts.structure];
  if (spec) {
    // CardPage 的小节名在 section 字段：统一映射到 heading 供结构层使用
    return spec({ ...page, heading: page.heading || page.section }, st, seed);
  }
  if (st.theme === "memo") {
    return contentMemoHtml({ ...page, heading: page.heading || page.section }, st, seed);
  }
  return contentHtml(
    { icon: page.sectionIcon || page.icon, heading: page.section || page.heading, items: page.items || [] },
    st,
    seed,
    base
  );
}
function renderEndingHtml(page, style, opts = {}) {
  const st = Object.assign({}, PALETTES[style] || PALETTES.paper, opts.tint || {}, opts.noEmoji ? { noEmoji: true } : {});
  const seed = hashSeed(page.title || "end") + (opts.seedShift || 0);
  const doc = {
    title: page.title || "",
    outro: page.subtitle || page.title || "",
    tags: Array.isArray(page.tags) ? page.tags : [],
    lead: "",
  };
  return endingHtml(doc, st, seed);
}
function renderPageHtml(page, style, opts = {}) {
  if (page.kind === "cover") return renderCoverHtml(page, style, opts);
  if (page.kind === "ending") return renderEndingHtml(page, style, opts);
  return renderContentHtml(page, style, opts);
}
/** 非 3:4 画布封面（宽幅 2.35:1 / 方图 1:1 / 横版 16:9）：同一媒材语言的横向构图。 */
function renderCoverFlexHtml(page, style, opts = {}, width = 1080, height = 460) {
  const st = Object.assign({}, PALETTES[style] || PALETTES.paper, opts.tint || {}, opts.noEmoji ? { noEmoji: true } : {});
  const seed = hashSeed(page.title || "w") + (opts.seedShift || 0);
  const doc = pageDocFromCard(page);
  const landscape = width > height;
  const pad = Math.round(Math.min(width, height) * 0.08);
  // 宽幅/方图同样拆「主标题 + 副标题」：主标题是第一句，不与平台发布字数上限挂钩。
  const split = splitCoverTitle(doc.title);
  const title = split.main || doc.title;
  const maxTitleW = landscape ? width * 0.62 : width * 0.82;
  let size = Math.round(Math.min(landscape ? height * 0.16 : height * 0.12, (maxTitleW / Math.max(4, title.length)) * 1.85));
  size = Math.max(30, Math.min(112, size));
  const subText = split.sub || doc.lead || "";
  const subFs = Math.max(20, Math.round(size * 0.4));
  const sub = subText ? capSubLines(subText, subFs, maxTitleW, landscape ? 2 : 3) : { lines: [], truncated: false };
  const tagFs = Math.round(size * 0.3);
  const tags = doc.tags
    .slice(0, 3)
    .map((t) => `<span class="m-el" style="border:2px solid ${st.ink};border-radius:999px;padding:${Math.round(tagFs * 0.28)}px ${tagFs}px;font-size:${tagFs}px;opacity:.75;">#${esc(t)}</span>`)
    .join(" ");
  const hasSub = sub.lines.length > 0;
  return `<div style="position:relative;width:${width}px;height:${height}px;overflow:hidden;background:${st.bg};color:${st.ink};">
    ${textureLayer(st)}
    ${cornerDecor(st, seed)}
    <div style="position:absolute;left:${pad}px;top:50%;transform:translateY(-50%);max-width:${Math.round(landscape ? width * 0.66 : width - pad * 2)}px;">
      <div class="m-el m-title" data-fit-title data-max-h="${Math.round(height * (hasSub ? (landscape ? 0.42 : 0.46) : landscape ? 0.62 : 0.72))}" data-min-size="22" style="font-size:${size}px;font-weight:900;line-height:1.22;">${highlight(title, st)}</div>
      ${hasSub ? `<div class="m-el m-sub" style="margin-top:${Math.round(size * 0.34)}px;font-size:${subFs}px;line-height:1.45;opacity:.82;">${sub.lines.map((l) => `<div>${esc(l)}</div>`).join("")}</div>` : ""}
      <div class="m-el" style="margin-top:${Math.round(size * 0.46)}px;display:flex;gap:14px;">${tags}</div>
    </div>
  </div>`;
}
/** 黑板粉笔场景：黑板面上粉笔线稿（白/黄/粉/绿粉笔勾线 + 粉笔灰） */
function chalkScene(st, seed, w, h, kindOverride) {
  const rnd = mulberry32(seed + 31);
  const rc = (a, b) => a + rnd() * (b - a);
  const s = Math.min(w, h);
  const white = "#f2efe4", yellow = "#f2c14e", pink = "#e88f7a", green = "#a9d6b8";
  const kind = kindOverride || scenePick(seed);
  const sw = Math.max(4, s * 0.012);
  const uid = `k${(seed % 99991).toString(36)}`;
  const P = [];
  P.push(`<defs>
    <filter id="${uid}r"><feTurbulence type="fractalNoise" baseFrequency="0.05" numOctaves="3" seed="${seed % 89}" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="3.6"/></filter>
    <filter id="${uid}g"><feTurbulence type="fractalNoise" baseFrequency="0.72" numOctaves="2" seed="${seed % 37}"/></filter>
  </defs>`);
  P.push(`<g filter="url(#${uid}r)">`);
  // 黄粉笔太阳 + 射线
  const sx = w * rc(0.7, 0.84), sy = h * rc(0.14, 0.22), sr = s * 0.1;
  P.push(`<circle cx="${sx.toFixed(0)}" cy="${sy.toFixed(0)}" r="${sr.toFixed(0)}" fill="none" stroke="${yellow}" stroke-width="${sw}" stroke-linecap="round"/>`);
  for (let i = 0; i < 8; i += 1) {
    const a = (Math.PI * 2 * i) / 8 + 0.2;
    P.push(`<line x1="${(sx + Math.cos(a) * sr * 1.28).toFixed(0)}" y1="${(sy + Math.sin(a) * sr * 1.28).toFixed(0)}" x2="${(sx + Math.cos(a) * sr * 1.75).toFixed(0)}" y2="${(sy + Math.sin(a) * sr * 1.75).toFixed(0)}" stroke="${yellow}" stroke-width="${(sw * 0.8).toFixed(1)}" stroke-linecap="round"/>`);
  }
  // 远山（白粉笔波浪）+ 地面线
  const wave = (y0, amp, col, sw2) => {
    let d = `M 0 ${y0.toFixed(0)}`;
    for (let x = 1; x <= 4; x += 1) d += ` Q ${(w * (x - 0.5) / 4).toFixed(0)} ${(y0 - amp * (x % 2 ? 1.3 : 0.7)).toFixed(0)} ${(w * x / 4).toFixed(0)} ${y0.toFixed(0)}`;
    return `<path d="${d}" fill="none" stroke="${col}" stroke-width="${sw2.toFixed(1)}" stroke-linecap="round" opacity="0.8"/>`;
  };
  P.push(wave(h * 0.6, s * 0.09, white, sw * 0.9));
  P.push(`<path d="M 0 ${(h * 0.82).toFixed(0)} Q ${(w * 0.3).toFixed(0)} ${(h * 0.77).toFixed(0)} ${(w * 0.65).toFixed(0)} ${(h * 0.83).toFixed(0)} T ${w} ${(h * 0.8).toFixed(0)}" fill="none" stroke="${white}" stroke-width="${(sw * 0.8).toFixed(1)}" stroke-linecap="round" opacity="0.75"/>`);
  // 主体（粉笔淡填色 + 白粉笔勾线）
  const cx = w * rc(0.42, 0.56), cy = h * rc(0.56, 0.63), t = s * 0.34;
  P.push(`<g opacity="0.92">${subjectDraw(kind, cx, cy, t, { ink: white }, sw, { sun: yellow, roof: pink, trunk: "#d8c49a", hill: green, leaf1: green, leaf2: "#8fc4a0", body: "#e8a33d" })}</g>`);
  // 粉笔灌木（圈线）
  for (let i = 0; i < 3; i += 1) {
    const bx = rc(0.1, 0.9) * w, by = h * rc(0.84, 0.92), br = s * rc(0.06, 0.1);
    P.push(`<path d="M ${(bx - br).toFixed(0)} ${by.toFixed(0)} a ${br.toFixed(0)} ${(br * 0.8).toFixed(0)} 0 0 1 ${(br * 2).toFixed(0)} 0" fill="none" stroke="${green}" stroke-width="${(sw * 0.8).toFixed(1)}" stroke-linecap="round" opacity="0.85"/>`);
  }
  // 飞鸟（白粉笔）
  for (let i = 0; i < 2; i += 1) {
    const bx = rc(0.12, 0.5) * w, by = h * rc(0.12, 0.26), bs = s * rc(0.05, 0.08);
    P.push(`<path d="M ${bx.toFixed(0)} ${by.toFixed(0)} q ${(bs * 0.5).toFixed(0)} ${(-bs * 0.55).toFixed(0)} ${bs.toFixed(0)} 0 q ${(bs * 0.5).toFixed(0)} ${(-bs * 0.55).toFixed(0)} ${bs.toFixed(0)} 0" fill="none" stroke="${white}" stroke-width="${(sw * 0.8).toFixed(1)}" stroke-linecap="round" opacity="0.7"/>`);
  }
  P.push(`</g>`);
  P.push(`<rect width="${w}" height="${h}" filter="url(#${uid}g)" opacity="0.10" style="mix-blend-mode:screen"/>`);
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="display:block;">${P.join("")}</svg>`;
}
/** 正文插画（art-* 入口用）：新插画语言的种子场景，全幅无文字。 */
function renderArtworkHtml(style, opts = {}, width = 1080, height = 680) {
  const st = Object.assign({}, PALETTES[style] || PALETTES.paper, opts.tint || {}, opts.noEmoji ? { noEmoji: true } : {});
  const seed = (opts.seedShift || 0) + hashSeed(String(opts.key || "art"));
  if (st.theme === "chalk") {
    // 黑板粉笔：木框黑板 + 粉笔线稿场景 + 粉笔灰
    return `<!doctype html><html><head><meta charset="utf-8"><style>${baseCss(st, seed)}</style></head><body>
    ${wobbleDefs(seed)}
    <div style="position:absolute;inset:0;background:${st.bg};"></div>
    <div style="position:absolute;inset:26px;border:18px solid #8A5A33;border-radius:12px;box-shadow:inset 0 0 60px rgba(0,0,0,.35);overflow:hidden;background:${st.bg};">
      ${chalkScene(st, seed, width - 100, height - 100, opts.kind)}
    </div>
    <div style="position:absolute;inset:26px;border:18px solid transparent;border-radius:12px;background:radial-gradient(ellipse at 30% 20%,rgba(255,255,255,0.10),transparent 55%),radial-gradient(ellipse at 75% 80%,rgba(255,255,255,0.08),transparent 50%);"></div>
    </body></html>`;
  }
  return `<!doctype html><html><head><meta charset="utf-8"><style>${baseCss(st, seed)}</style></head><body>
  ${wobbleDefs(seed)}
  <div style="position:absolute;inset:0;">${illoScene(st, seed, width, height, 2, opts.kind)}</div>
  </body></html>`;
}
/* 便签纸主题（黄色便签卡）与杂志奶油（奶油底） */
PALETTES.memo = Object.assign({}, PALETTES.paper, {
  theme: "memo", bg: "#EFE6CE", ink: "#4A3B22", accent: "#D99A2B", note: "#F7E9A0",
});
PALETTES.editorial = Object.assign({}, PALETTES.editorial, { bg: "#F8F0DA" });
/* 手绘系列独立媒材：平涂向量（干净几何）/ 马克漫画（浓色粗笔）/ 水墨国风（宣纸灰调+印章红） */
PALETTES["v-flat"] = Object.assign({}, PALETTES["v-sketch"], {
  theme: "vector", bg: "#F2F1EC", ink: "#2B2A26", soft: "#6F6A61", accent: "#E8623F", chip: "#2B2A26", mark: "#FFD400", motif: "", medium: "flat",
});
PALETTES["v-marker"] = Object.assign({}, PALETTES.doodle, {
  bg: "#FFF8E7", ink: "#2E2A22", soft: "#7A6F5D", accent: "#2F7FD5", chip: "#2E2A22", mark: "#FFD85E", motif: "hand-star", medium: "marker",
});
PALETTES["v-sumie"] = Object.assign({}, PALETTES["v-watercolor"], {
  bg: "#F3EFE4", ink: "#3B3730", soft: "#847C6D", accent: "#B23A2E", chip: "#3B3730", mark: "#C9C2B2", medium: "sumie",
  fonts: ["Ma Shan Zheng"], glyphW: 1.12,
  display: '"Ma Shan Zheng","KaiTi","楷体",serif', bodyFont: '"Ma Shan Zheng","KaiTi","楷体",serif',
});

module.exports = {
  parseDraft, buildPages, fitFont, chunkItems, PALETTES, hashSeed,
  // 标题排版纯函数：供单元测试直接校验换行宽度（不依赖 Electron）
  fitTitle, measureWidth, charAdvance, splitCoverTitle, capSubLines, fitTitleMax,
  renderPageHtml, renderCoverHtml, renderContentHtml, renderEndingHtml, renderCoverFlexHtml, renderArtworkHtml,
};
