/* 新出图规范 · 全风格出图审阅脚本
 * 用法（desktop 目录）：npx electron scripts/render-review.js
 * 走真实渲染管线（dist/render/* + 隐藏窗口截图），把全部风格各出一遍到
 * design-lab/media-port-review/ 并生成 index.html 画廊。 */
const path = require("node:path");
const fs = require("node:fs");
const { app } = require("electron");

const OUT = path.join(__dirname, "..", "..", "design-lab", "media-port-review");
const W = 1080, H = 1440;

const DRAFT = {
  id: 1,
  title: "面试被问离职原因，这3个坑千万别踩",
  desc:
    "🔍先搞懂：面试官到底在问什么？\n" +
    "面试官不是真想知道你前公司多糟，他只想确认三件事：你会不会也这么说我们、你是不是冲动裸辞、你的诉求我们能不能满足。\n" +
    "📌坑一：疯狂吐槽前公司\n" +
    "「领导PUA、同事甩锅、加班严重」——说爽了，offer也没了。面试官会想：以后你跳槽是不是也这么说我？\n" +
    "✅正确说法：客观陈述事实+向前看。「团队方向和我的规划不太一致，我希望在XX领域深耕，贵司这个岗位更匹配」。\n" +
    "📌坑二：说谎或含糊带过\n" +
    "「被裁员了」说不出口就编「个人原因」——背调一查就穿帮，诚信分直接扣光。\n" +
    "✅正确说法：坦诚但简短。「业务线调整，岗位被撤了。这几个月我在系统补XX能力，已经准备好接手这类项目。」\n" +
    "⏰坑三：时间线别搞乱\n" +
    "空窗3个月说成1个月、在职时间对不上——细节对不上，整段经历都打问号。\n" +
    "✅正确说法：时间线提前对齐简历，主动解释空窗期。「这段时间我在考证/陪家人生病，现在随时能到岗。」\n" +
    "换个场景，你会怎么回答离职原因？",
  topics: ["面试技巧", "离职原因", "求职"],
  angle: "离职原因基本每场面试都会问，答不好直接减分。",
};

const CARD_STYLES = [
  "knowledge", "steps", "datachart", "versus", "poster", "caption",
  "paper", "ink", "memo", "editorial",
  "sk-flat", "sk-pencil", "sk-marker", "sk-sumie", "sk-cutpaper",
];
const ART_STYLES = ["art-chalk", "art-blueprint", "art-engrave", "art-watercolor"];

/* 中文模板名 + 新媒材说明（画廊展示用） */
const STYLE_LABELS = {
  "knowledge": ["知识卡片", "知识卡实体卡 · 实用信息流"],
  "steps": ["步骤清单", "纸感手记横线纸 · 排版模板"],
  "datachart": ["数据信息图", "扁平图表 · 排版模板"],
  "versus": ["对比测评", "墨色测评面板 · 排版模板"],
  "poster": ["大字公告", "手绘马克笔 · 排版模板"],
  "caption": ["图注解读", "杂志配图图注 · 排版模板"],
  "paper": ["纸感手记", "横线纸手记"],
  "ink": ["索引墨", "墨底索引"],
  "memo": ["便签纸", "马克便签"],
  "editorial": ["杂志奶油", "杂志编辑"],
  "sk-flat": ["平涂向量", "平涂插画 · 手绘插图"],
  "sk-pencil": ["铅笔淡彩", "铅笔淡彩 · 手绘插图"],
  "sk-marker": ["马克漫画", "马克笔 · 手绘插图"],
  "sk-sumie": ["水墨国风", "水彩晕染 · 手绘插图"],
  "sk-cutpaper": ["剪纸节日", "剪纸拼贴 · 手绘插图"],
  "art-chalk": ["黑板粉笔", "整页排版 · 插画风格"],
  "art-blueprint": ["蓝图制图", "整页排版 · 插画风格"],
  "art-engrave": ["单线雕刻", "整页排版 · 插画风格"],
  "art-watercolor": ["水彩", "整页排版 · 插画风格"],
};
const styleLabel = (style) => STYLE_LABELS[style] || [style, ""];

async function main() {
  const { captureHtml } = require("../dist/render/renderer");
  const { renderMediaDocument } = require("../dist/render/media");
  const { buildCardPages } = require("../dist/render/templates");

  const report = [];
  const thumbs = [];
  const galleryOnly = process.argv.includes("--gallery-only");

  if (galleryOnly) {
    for (const style of [...CARD_STYLES, ...ART_STYLES]) {
      const dir = path.join(OUT, style);
      if (!fs.existsSync(dir)) continue;
      for (const name of fs.readdirSync(dir).filter((f) => f.endsWith(".png")).sort()) {
        thumbs.push({ style, name });
      }
    }
  } else {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });

  for (const style of CARD_STYLES) {
    const dir = path.join(OUT, style);
    fs.mkdirSync(dir, { recursive: true });
    const pages = buildCardPages(DRAFT, { layout: "balanced" });
    for (const page of pages) {
      const html = renderMediaDocument(page, style, W, H, { top: 0, bottom: 0 });
      const png = await captureHtml(html, W, H, true);
      const buf = png.png || png;
      const name = `${String(page.index).padStart(2, "0")}-${page.kind}.png`;
      fs.writeFileSync(path.join(dir, name), buf);
      report.push({ style, name, bytes: buf.length, warnings: (png.blocks ? undefined : undefined) });
      thumbs.push({ style, name, kind: page.kind });
    }
  }

  for (const style of ART_STYLES) {
    const dir = path.join(OUT, style);
    fs.mkdirSync(dir, { recursive: true });
    const pages = buildCardPages(DRAFT, { layout: "balanced" });
    for (const page of pages) {
      const html = renderMediaDocument(page, style, W, H, { top: 0, bottom: 0 });
      const png = await captureHtml(html, W, H, true);
      const buf = png.png || png;
      const name = `${String(page.index).padStart(2, "0")}-${page.kind}.png`;
      fs.writeFileSync(path.join(dir, name), buf);
      report.push({ style, name, bytes: buf.length });
      thumbs.push({ style, name, kind: page.kind });
    }
  }
  }

  // 画廊
  const groups = {};
  for (const t of thumbs) (groups[t.style] = groups[t.style] || []).push(t);
  const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>新出图规范 · 全风格出图</title>
<style>
body{margin:0;background:#161616;color:#eee;font:14px/1.6 "Microsoft YaHei",sans-serif;padding:28px}
h1{font-size:22px;margin:0 0 6px} .muted{color:#999;margin-bottom:24px}
.style{margin:0 0 34px}.style h2{font-size:16px;border-left:4px solid #ff2442;padding-left:10px}
.row{display:flex;flex-wrap:wrap;gap:12px}.row img{width:228px;border-radius:8px;background:#222}
</style></head><body>
<h1>新出图规范 · 全风格出图审阅</h1>
<div class="muted">媒材风格 × 自适应排版 · 全部旧模板已替换 · ${new Date().toLocaleString("zh-CN")}</div>
${Object.entries(groups).map(([style, list]) => {
    const [name, sub] = styleLabel(style);
    return `
<div class="style"><h2>${name} <small style="color:#888;font-weight:400;font-size:12px">${sub} · ${style}</small></h2><div class="row">
${list.map((t) => `<img src="${style}/${t.name}" title="${style}/${t.name}">`).join("\n")}
</div></div>`;
  }).join("\n")}
</body></html>`;
  fs.writeFileSync(path.join(OUT, "index.html"), html, "utf8");
  console.log("REVIEW OK", report.length, "images ->", OUT);
}

app.whenReady().then(() => main().then(() => app.quit()).catch((e) => { console.error(e); app.exit(1); }));
