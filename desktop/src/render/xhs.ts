// @ts-nocheck — 小红书图文三款（扁平图表 / 对比测评 / 图注解读），由 design-lab/xhs-proto 原型产品化
"use strict";
/**
 * 出图 2.0 · 小红书图文三款：datachart（扁平图表）、versus（对比测评）、caption（图注解读）。
 * 原型在 design-lab/xhs-proto，本文件把同一套视觉语言换成按 CardPage 动态排版：
 *  - 1080×1440 竖版；每页自带图号与页码，不出现 ECHOQ 页脚。
 *  - 文案全部来自草稿，不写死某篇文章。
 */
import type { CardPage } from "./templates";

const W = 1080;

const esc = (value: unknown): string =>
  String(value ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] || c));

function clean(value: unknown): string {
  // 出图 2.0 三款：正式排版，正文/标题里的 emoji 一律清除
  return String(value ?? "")
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{2300}-\u{23FF}\u{FE0F}\u{200D}]/gu, "")
    .replace(/^[\-\s]+/, "")
    .trim();
}
function clauseOf(value: unknown): string {
  const text = clean(value);
  return text.split(/[，,。！？；：:]|——/)[0] || text;
}
function restOf(value: unknown): string {
  const text = clean(value);
  const head = clauseOf(text);
  if (!head) return text;
  return text.startsWith(head) ? text.slice(head.length).replace(/^[—\-，,。！？；：:、\s]+/, "") : text;
}
/** 短标题：取首句，去掉结尾的破折号/标点，超长再截。 */
function titleOf(value: unknown, max = 22): string {
  let text = clauseOf(value).replace(/[—\-、，,。！？；：:\s]+$/, "");
  if (text.length > max) text = text.slice(0, max).replace(/[—\-、，,。！？；:]+$/, "");
  return text;
}
function isGood(value: unknown): boolean {
  return /[✅✔✓]|正确/.test(String(value || ""));
}
function pad(value: number): string {
  return String(value).padStart(2, "0");
}
function countOf(page: CardPage): number {
  const found = /(\d+)/.exec(String(page.title || ""));
  if (found) return Math.max(2, Math.min(9, parseInt(found[1], 10) || 3));
  return Math.max(2, Math.min(6, (page.items || []).length || 3));
}
/** 按每行字数硬换行，遇到标点优先断行。 */
function wrapTitle(text: string, per: number, maxLines = 3): string[] {
  const chars = Array.from(String(text || "").replace(/\s+/g, " "));
  const lines: string[] = [];
  let cur = "";
  for (let i = 0; i < chars.length; i += 1) {
    cur += chars[i];
    if (cur.length >= per) {
      let j = i + 1;
      if (j < chars.length && /[，。！？、；：,.;:!?]/.test(chars[j])) {
        cur += chars[j];
        i = j;
      }
      lines.push(cur);
      cur = "";
    }
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    return lines.slice(0, maxLines - 1).concat(lines.slice(maxLines - 1).join(""));
  }
  return lines;
}
function fitSize(text: string, base: number, width: number, minimum = 56): number {
  const longest = Math.max(1, ...String(text || "").split("\n").map((line) => Array.from(line).length));
  return Math.max(minimum, Math.min(base, Math.floor(width / longest)));
}
function tagsHTML(tags: string[], cls = "tag"): string {
  return (tags || [])
    .filter(Boolean)
    .slice(0, 4)
    .map((tag) => `<span class="${cls}">#${esc(tag)}</span>`)
    .join("");
}
function root(style: string, inner: string, extra = ""): string {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>${style}${extra}</style></head><body>${inner}</body></html>`;
}

/* ============================================================ 扁平图表 datachart */

const DC = {
  paper: "#F7F6F2", ink: "#211F1C", ink2: "#5C5852", gray: "#7A756C",
  accent: "#FFD447", accent2: "#FFF1BF", accentText: "#4D3E00", line: "#E2DED4", red: "#C2462E",
};

const DC_CSS = `
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:${W}px;height:1440px;overflow:hidden}
body{font-family:"Microsoft YaHei","PingFang SC",sans-serif;-webkit-font-smoothing:antialiased}
.pg{position:relative;width:${W}px;height:1440px;overflow:hidden;background:${DC.paper};color:${DC.ink}}
.dots{background-image:radial-gradient(circle,#D8D6CE 2.2px,transparent 2.7px);background-size:36px 36px;background-position:18px 18px}
.abs{position:absolute}
.num{font-family:"Arial Black","Arial",sans-serif;font-weight:900;letter-spacing:-4px}
.tag{display:inline-block;border:2.5px solid currentColor;border-radius:999px;padding:10px 26px;font-size:30px;font-weight:700;margin:0 12px 14px 0}
`;

function dcHead(kicker: string, idx: string): string {
  return `<div class="abs m-el" style="left:72px;right:72px;top:56px;display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid ${DC.ink};padding-bottom:14px">
    <b style="font-size:36px;letter-spacing:2px">${esc(kicker)}</b>
    <span style="font:700 28px Arial;letter-spacing:3px;color:${DC.ink2}">${esc(idx)}</span></div>`;
}

function dcCover(page: CardPage): string {
  const tags = page.tags || [];
  const count = countOf(page);
  const unit = /坑/.test(page.title) ? "个坑" : "个要点";
  const sources = (page.items && page.items.length ? page.items.map((it) => it.text) : tags).slice(0, 3);
  const bars = (sources.length ? sources : ["要点一", "要点二", "要点三"]).map((text, index) => ({
    n: pad(index + 1),
    label: clauseOf(text).slice(0, 8),
    h: [210, 290, 250][index] || 220,
    ink: index === 1,
  }));
  const per = Math.max(5, Math.min(7, Math.ceil(Array.from(page.title || "").length / 4)));
  const lines = wrapTitle(page.title, per, 4);
  const titleSize = lines.length >= 4 ? 104 : 112;
  const kicker = tags[0] ? `数据拆解 · ${tags[0]}` : "数据拆解";
  const issue = `ISSUE ${pad(page.total || 3)}`;
  return root(DC_CSS, `<div class="pg dots page">
    ${dcHead(kicker, issue)}
    <div class="abs m-el" style="left:72px;top:190px;font-size:32px;letter-spacing:4px;color:${DC.ink2}">${esc(tags.slice(0, 3).join(" · ") || "面试 · 求职 · 避坑")}</div>
    <div class="abs m-el m-title" style="left:72px;top:250px;max-width:680px;font-weight:900;font-size:${titleSize}px;line-height:1.14">
      ${lines.map((line) => `<div>${esc(line)}</div>`).join("")}
    </div>
    <div class="abs num" style="right:60px;top:250px;font-size:430px;line-height:.9;color:${DC.accent}">${count}</div>
    <div class="abs m-el" style="right:96px;top:700px;font-size:44px;font-weight:900;color:${DC.accentText};background:${DC.accent};padding:8px 22px;transform:rotate(-3deg)">${unit}</div>
    <div class="abs m-el" style="left:72px;right:72px;top:900px;display:flex;gap:20px;align-items:flex-end;height:300px">
      ${bars.map((bar) => `<div style="flex:1;display:flex;flex-direction:column;justify-content:flex-end;height:100%">
        <div style="height:${bar.h}px;background:${bar.ink ? DC.ink : DC.accent};position:relative">
          <b class="num" style="position:absolute;left:16px;top:10px;font-size:54px;color:${bar.ink ? "#fff" : DC.accentText}">${bar.n}</b>
        </div>
        <div style="font-size:30px;font-weight:700;margin-top:14px;color:${DC.ink2}">${esc(bar.label)}</div>
      </div>`).join("")}
    </div>
    <div class="abs m-el" style="left:72px;right:72px;top:1268px;border-top:2px solid ${DC.ink};padding-top:22px;display:flex;justify-content:space-between;font-size:30px;color:${DC.ink2}">
      <span>${count} ${unit} · 逐条拆开</span><span class="num" style="color:${DC.ink}">01 / ${pad(page.total || 3)}</span></div>
  </div>`);
}

function dcContent(page: CardPage): string {
  const items = (page.items || []).slice(0, 4);
  const heading = page.section || page.title || "重点";
  const headSize = fitSize(heading, 100, 900, 58);
  const head = dcHead("要点拆解", `${pad(page.index)} / ${pad(page.total)}`);
  const foot = `<div class="abs m-el" style="left:72px;right:72px;top:1300px;border-top:2px solid ${DC.ink};padding-top:20px;display:flex;justify-content:space-between;font-size:30px;color:${DC.ink2}"><span>一条一条对照，别跳</span><span class="num">${pad(page.index)} / ${pad(page.total)}</span></div>`;
  // 单条：巨字陈述撑满版面，避免半页留白
  if (items.length <= 1) {
    const only = items[0] || { text: heading };
    const title = titleOf(only.text, 22);
    const desc = restOf(only.text);
    return root(DC_CSS, `<div class="pg dots page">
      ${head}
      <div class="abs m-el m-title" style="left:72px;top:170px;max-width:900px;font-weight:900;font-size:${headSize}px;line-height:1.18">${esc(heading)}</div>
      <div class="abs m-el" style="left:72px;right:72px;top:470px;border-top:2px solid ${DC.ink};padding-top:40px">
        <div style="display:flex;gap:34px;align-items:flex-start">
          <b class="num" style="flex:0 0 auto;font-size:170px;line-height:.9;color:${DC.accentText};background:${DC.accent};padding:10px 22px">01</b>
          <div style="flex:1;padding-top:12px">
            <div style="font-size:60px;font-weight:900;line-height:1.3">${esc(title)}</div>
            ${desc ? `<div style="font-size:40px;line-height:1.55;color:${DC.ink2};margin-top:24px">${esc(desc)}</div>` : ""}
          </div>
        </div>
        <div style="margin-top:44px;height:16px;background:${DC.line}"><i style="display:block;width:72%;height:16px;background:${DC.ink}"></i></div>
      </div>
      ${foot}
    </div>`);
  }
  const rows = items.map((item, index) => {
    const title = titleOf(item.text, 20);
    const desc = restOf(item.text);
    const width = Math.min(100, 42 + index * 14 + (title.length % 5) * 5);
    return `<div class="m-el" style="border-top:2px solid ${DC.ink};padding:22px 0 22px">
      <div style="display:flex;align-items:baseline;gap:24px">
        <b class="num" style="font-size:60px;color:${DC.accentText};background:${DC.accent};padding:4px 12px">${pad(index + 1)}</b>
        <b style="font-size:${items.length > 3 ? 42 : 48}px;font-weight:900;line-height:1.3">${esc(title)}</b>
      </div>
      ${desc ? `<div style="margin:10px 0 0 116px;font-size:32px;line-height:1.45;color:${DC.ink2}">${esc(desc)}</div>` : ""}
      <div style="margin:18px 0 0 116px;height:10px;background:${DC.line}"><i style="display:block;width:${width}%;height:10px;background:${index === 1 ? DC.accent : DC.ink}"></i></div>
    </div>`;
  }).join("");
  const note = page.subtitle ? `<div class="abs" style="left:72px;right:72px;top:1220px;font-size:26px;color:${DC.gray}">${esc(page.subtitle)}</div>` : "";
  return root(DC_CSS, `<div class="pg dots page">
    ${head}
    <div class="abs m-el m-title" style="left:72px;top:170px;max-width:900px;font-weight:900;font-size:${headSize}px;line-height:1.18">${esc(heading)}</div>
    <div class="abs m-el" style="left:72px;top:340px;right:72px;display:flex;flex-direction:column">${rows}</div>
    ${note}
    ${foot}
  </div>`);
}

function dcEnding(page: CardPage): string {
  const question = page.subtitle || page.title || "换个场景，你会怎么回答？";
  const lines = wrapTitle(question, 9, 3);
  const size = lines.length > 2 ? 88 : 96;
  const tags = page.tags || [];
  return root(DC_CSS, `<div class="pg dots page">
    <div class="abs m-el" style="left:72px;top:110px;font-size:32px;letter-spacing:4px;color:${DC.ink2}">换 个 场 景</div>
    <div class="abs m-el m-title" style="left:72px;top:190px;max-width:920px;font-weight:900;font-size:${size}px;line-height:1.16">
      ${lines.map((line) => `<div>${esc(line)}</div>`).join("")}
    </div>
    <div class="abs m-el" style="left:72px;right:72px;top:720px;background:${DC.ink};color:#fff;padding:36px">
      <b style="font-size:38px;line-height:1.45">${esc(page.title || "先存着，用得上时翻出来")}</b>
      <div style="font-size:30px;line-height:1.55;color:#D8D2C6;margin-top:14px">说事实、讲成长、落到对方岗位；不评价前东家。</div>
    </div>
    <div class="abs m-el" style="left:72px;top:1060px">${tagsHTML(tags)}</div>
    <div class="abs m-el" style="left:72px;right:72px;top:1320px;border-top:2px solid ${DC.ink};padding-top:20px;display:flex;justify-content:space-between;font-size:30px;color:${DC.ink2}"><span>换个场景，你会怎么回答？</span><span class="num">${pad(page.index)} / ${pad(page.total)}</span></div>
  </div>`);
}

function renderDatachart(page: CardPage): string {
  if (page.kind === "cover") return dcCover(page);
  if (page.kind === "ending") return dcEnding(page);
  return dcContent(page);
}

/* ============================================================ 对比测评 versus */

const VS = {
  desk: "#1B1814", card: "#F7F3E8", ink: "#211F1C", cream: "#F3EEDF",
  gold: "#F2C94C", red: "#D14B32", green: "#3F8F5F", gray: "#8C8578",
};

const VS_CSS = `
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:${W}px;height:1440px;overflow:hidden}
body{font-family:"Microsoft YaHei","PingFang SC",sans-serif;-webkit-font-smoothing:antialiased}
.pg{position:relative;width:${W}px;height:1440px;overflow:hidden;background:${VS.desk};color:${VS.cream}}
.abs{position:absolute}
.num{font-family:"Arial Black","Arial",sans-serif;font-weight:900;letter-spacing:-2px}
.tag{display:inline-block;border:2px solid ${VS.cream};border-radius:999px;padding:8px 22px;font-size:27px;font-weight:700;margin:0 10px 12px 0;color:${VS.cream}}
`;

function vsHead(kicker: string, idx: string): string {
  return `<div class="abs m-el" style="left:72px;right:72px;top:56px;display:flex;justify-content:space-between;border-bottom:2px solid #4A4236;padding-bottom:14px">
    <b style="font-size:36px">${esc(kicker)}</b><span class="num" style="font-size:28px;color:${VS.gold}">${esc(idx)}</span></div>`;
}

function vsCover(page: CardPage): string {
  const count = countOf(page);
  const lines = wrapTitle(page.title, 6, 3);
  const size = fitSize(lines.join("\n"), 104, 780, 64);
  const labelTop = Math.min(620, 200 + lines.length * size * 1.12 + 46);
  return root(VS_CSS, `<div class="pg page">
    <div style="position:absolute;left:0;top:0;width:100%;height:100%;background:${VS.card};clip-path:polygon(100% 0,100% 100%,34% 100%)"></div>
    <div class="abs m-el" style="left:72px;top:64px;font-size:30px;letter-spacing:4px;color:${VS.gold}">对比测评 · 同一道题</div>
    <div class="abs m-el m-title" style="left:72px;top:200px;max-width:760px;font-weight:900;font-size:${size}px;line-height:1.12;color:${VS.cream}">
      ${lines.map((line) => `<div>${esc(line)}</div>`).join("")}
    </div>
    <div class="abs m-el" style="left:72px;top:${labelTop}px;font-weight:900;font-size:80px;line-height:1.18;color:${VS.red}">踩坑版</div>
    <div class="abs m-el" style="left:72px;top:${labelTop + 92}px;font-size:30px;line-height:1.4;color:${VS.gray};width:380px">情绪先走，offer 也走</div>
    <div class="abs m-el" style="right:72px;top:${labelTop + 150}px;text-align:right;font-weight:900;font-size:80px;line-height:1.18;color:${VS.green}">正解版</div>
    <div class="abs m-el" style="right:72px;top:${labelTop + 288}px;text-align:right;font-size:30px;line-height:1.4;color:${VS.ink};width:420px">事实 · 成长 · 匹配</div>
    <div class="abs" style="left:50%;top:52%;transform:translate(-50%,-50%);width:190px;height:190px;border-radius:50%;background:${VS.gold};color:#2A2312;display:flex;align-items:center;justify-content:center;font:900 84px Arial;box-shadow:0 24px 40px rgba(0,0,0,.35)">VS</div>
    <div class="abs m-el" style="left:72px;bottom:96px;font-size:34px;color:${VS.cream}">${count} 个坑 · 逐条对照</div>
    <div class="abs m-el" style="right:72px;bottom:96px;font-size:28px;color:${VS.ink};font-weight:700">01 / ${pad(page.total || 3)}</div>
  </div>`);
}

function vsCard(list: string[], label: string, color: string, score: string, top: number, side: "left" | "right"): string {
  const first = list[0] || "";
  const title = titleOf(first, 22);
  const quote = restOf(first) || (list[1] ? titleOf(list[1], 20) : "");
  const desc = list[1] ? restOf(list[1]) : "";
  const pos = side === "left" ? "left:72px" : "right:72px";
  return `<div class="abs m-el" style="${pos};top:${top}px;width:452px;background:${VS.card};color:${VS.ink};border-radius:28px;padding:32px 30px;min-height:600px">
    <div style="display:flex;justify-content:space-between;align-items:center">
      <b style="font-size:32px;background:${color};color:#fff;padding:8px 16px;border-radius:10px">${esc(label)}</b>
      <b class="num" style="font-size:56px;color:${color}">${esc(score)}</b></div>
    <div style="font-size:42px;font-weight:900;line-height:1.3;margin:26px 0 14px">${esc(title || "—")}</div>
    ${quote ? `<div style="font-size:32px;line-height:1.55;opacity:.82">“${esc(quote)}”</div>` : ""}
    ${desc ? `<div style="font-size:29px;line-height:1.55;color:${VS.gray};margin-top:20px">${esc(desc)}</div>` : ""}
  </div>`;
}

function vsContent(page: CardPage): string {
  const items = (page.items || []).slice(0, 6);
  const good = items.filter((it) => isGood(it.text)).map((it) => clean(it.text).replace(/^(正确说法|正解)[：:]\s*/, ""));
  const bad = items.filter((it) => !isGood(it.text)).map((it) => clean(it.text));
  const pair = good.length > 0 && bad.length > 0;
  const heading = pair ? "同一个问题，两种答法" : (page.section || "逐条拆开");
  const verdict = good[0] || (items[0] && items[0].text) || "";
  let cards: string;
  if (pair) {
    cards = vsCard(bad, "✕ 踩坑版", VS.red, "-30", 390, "left") +
      vsCard(good, "✓ 正解版", VS.green, "+20", 430, "right");
  } else {
    const list = (good.length ? good : bad).slice(0, 4);
    const rows = list.map((text, index) => `<div style="display:flex;gap:22px;padding:26px 0;${index ? `border-top:2px solid #E3DECD;` : ""}">
      <b class="num" style="font-size:52px;color:${good.length ? VS.green : VS.red}">${pad(index + 1)}</b>
      <div style="flex:1;font-size:42px;line-height:1.5;font-weight:700">${esc(text)}</div></div>`).join("");
    cards = `<div class="abs m-el" style="left:72px;right:72px;top:400px;min-height:600px;background:${VS.card};color:${VS.ink};border-radius:28px;padding:40px 42px">${rows}</div>`;
  }
  return root(VS_CSS, `<div class="pg page">
    ${vsHead(page.section || heading, `${pad(page.index)} / ${pad(page.total)}`)}
    <div class="abs m-el m-title" style="left:72px;right:72px;top:150px;font-weight:900;font-size:${fitSize(heading, pair ? 84 : 76, 900, 56)}px;line-height:1.15">${pair ? "同一个问题，<br>两种答法" : "逐条拆开，<br>先看这一页"}</div>
    ${cards}
    <div class="abs m-el" style="left:72px;right:72px;bottom:110px;background:${VS.gold};color:#2A2312;padding:24px 30px;font-size:32px;font-weight:900;line-height:1.45">${esc(clauseOf(verdict).slice(0, 34))}</div>
    <div class="abs m-el" style="right:72px;bottom:48px;font-size:26px;color:${VS.gray};letter-spacing:2px">${pad(page.index)} / ${pad(page.total)}</div>
  </div>`);
}

function vsEnding(page: CardPage): string {
  const question = page.subtitle || page.title || "你会怎么回答？";
  const lines = wrapTitle(question, 8, 3);
  const size = lines.length > 2 ? 84 : 94;
  return root(VS_CSS, `<div class="pg page">
    <div class="abs m-el" style="left:72px;top:80px;font-size:32px;letter-spacing:4px;color:${VS.gold}">评分卡</div>
    <div class="abs m-el m-title" style="left:72px;right:72px;top:150px;font-weight:900;font-size:${size}px;line-height:1.15">
      ${lines.map((line) => `<div>${esc(line)}</div>`).join("")}
    </div>
    <div class="abs m-el" style="left:72px;right:72px;top:620px;background:${VS.card};color:${VS.ink};border-radius:28px;padding:34px 38px">
      <div style="font-size:40px;font-weight:900;line-height:1.5">${esc(page.title || "先存着，用得上时翻出来")}</div>
      <div style="font-size:30px;line-height:1.55;color:${VS.gray};margin-top:16px">面试不是辩论，你要赢的是信任，不是道理。</div>
    </div>
    <div class="abs m-el" style="left:72px;right:72px;top:900px;background:${VS.gold};color:#2A2312;padding:30px 34px;font-size:38px;font-weight:900;line-height:1.45">分数不是重点。<br>重点是他回去只记得一句话：这人稳不稳。</div>
    <div class="abs m-el" style="left:72px;top:1160px">${tagsHTML(page.tags || [])}</div>
    <div class="abs m-el" style="left:72px;right:72px;bottom:48px;display:flex;justify-content:space-between;font-size:26px;color:${VS.gray};letter-spacing:2px"><span>评分仅为示意</span><span class="num">${pad(page.index)} / ${pad(page.total)}</span></div>
  </div>`);
}

function renderVersus(page: CardPage): string {
  if (page.kind === "cover") return vsCover(page);
  if (page.kind === "ending") return vsEnding(page);
  return vsContent(page);
}

/* ============================================================ 图注解读 caption */

const C = {
  paper: "#FBF6EA", ink: "#221F1A", ink2: "#5E574B", gray: "#847B6C",
  red: "#C2462E", gold: "#F2C94C", blue: "#4F7D9C", green: "#6E9B6B",
  line: "#E3DBCB", card: "#FFFDF6", dots: "#E4DCCB",
};
const TONE: Record<string, string> = { red: C.red, gold: C.gold, blue: C.blue, green: C.green, ink: C.ink };

const CAP_CSS = `
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:${W}px;height:1440px;overflow:hidden}
body{font-family:"Microsoft YaHei","PingFang SC",sans-serif;-webkit-font-smoothing:antialiased}
.pg{position:relative;width:${W}px;height:1440px;overflow:hidden;background:${C.paper};color:${C.ink}}
.abs{position:absolute}
.num{font-family:"Arial Black","Arial",sans-serif;font-weight:900;letter-spacing:-2px}
.tag{display:inline-block;border:2.5px solid ${C.ink};border-radius:999px;padding:10px 26px;font-size:30px;font-weight:700;margin:0 12px 14px 0}
`;

const I: Record<string, string> = {
  person: `<circle cx="24" cy="15" r="8"/><path d="M8 42c0-9 7-15 16-15s16 6 16 15"/>`,
  chat: `<path d="M6 10h36v24H24l-8 8v-8H6z"/><line x1="14" y1="19" x2="30" y2="19"/><line x1="14" y1="26" x2="24" y2="26"/>`,
  clock: `<circle cx="24" cy="24" r="17"/><path d="M24 13v11l8 6"/>`,
  calendar: `<rect x="7" y="11" width="34" height="31" rx="3"/><line x1="7" y1="21" x2="41" y2="21"/><line x1="16" y1="7" x2="16" y2="15"/><line x1="32" y1="7" x2="32" y2="15"/>`,
  doc: `<rect x="10" y="6" width="28" height="36" rx="3"/><line x1="17" y1="17" x2="31" y2="17"/><line x1="17" y1="25" x2="31" y2="25"/><line x1="17" y1="33" x2="26" y2="33"/>`,
  search: `<circle cx="21" cy="21" r="13"/><line x1="31" y1="31" x2="42" y2="42"/>`,
  shield: `<path d="M24 5l16 6v13c0 10-7 16-16 19-9-3-16-9-16-19V11z"/><path d="M16 24l6 6 10-12"/>`,
  warn: `<path d="M24 6L44 41H4z"/><line x1="24" y1="18" x2="24" y2="29"/><circle cx="24" cy="35" r="1.6"/>`,
  door: `<path d="M12 42V8h22v34"/><circle cx="29" cy="25" r="1.8"/><line x1="6" y1="42" x2="40" y2="42"/>`,
  coffee: `<path d="M8 16h26v14c0 8-6 12-13 12S8 38 8 30z"/><path d="M34 20h5c4 0 6 3 6 6s-2 6-6 6h-5"/><line x1="8" y1="45" x2="41" y2="45"/>`,
  chart: `<line x1="7" y1="41" x2="43" y2="41"/><rect x="11" y="27" width="7" height="14"/><rect x="22" y="18" width="7" height="23"/><rect x="33" y="9" width="7" height="32"/>`,
  money: `<circle cx="24" cy="24" r="17"/><path d="M24 12v24"/><path d="M17 18h14M17 30h14M18 24h12"/>`,
  question: `<path d="M16 15c0-6 4-9 9-9s9 4 9 9c0 6-9 7-9 13"/><circle cx="25" cy="38" r="2"/>`,
};

const ICON_RULES: Array<[string[], string]> = [
  [["面试官", "领导", "老板", "同事", "候选人", "你"], "person"],
  [["吐槽", "沟通", "说法", "回答", "问", "聊", "评价", "说"], "chat"],
  [["时间", "空窗", "在职", "周期", "节奏", "月"], "clock"],
  [["简历", "时间线", "日期", "经历", "年"], "calendar"],
  [["背调", "材料", "附件", "记录", "证明"], "search"],
  [["诚信", "风险", "稳定", "靠谱", "信任"], "shield"],
  [["坑", "错", "减分", "失败", "问题", "存疑"], "warn"],
  [["离职", "裸辞", "跳槽", "走"], "door"],
  [["offer", "薪资", "钱", "收入"], "money"],
  [["数据", "增长", "比例", "指标"], "chart"],
  [["喝", "休息", "准备"], "coffee"],
  [["诉求", "规划", "匹配", "能不能"], "question"],
];

function iconOf(text: unknown): string {
  const value = String(text || "").toLowerCase();
  for (const [keywords, icon] of ICON_RULES) for (const keyword of keywords) if (value.includes(keyword.toLowerCase())) return icon;
  return "doc";
}
function toneOf(text: unknown): string {
  const value = String(text || "");
  if (/坑|错|说谎|吐槽|减分|穿帮|存疑|乱/.test(value)) return "red";
  if (/空窗|时间|月|背调|核对/.test(value)) return "blue";
  if (/正解|成长|匹配|事实|对齐/.test(value)) return "green";
  if (/面试官|诉求|风险/.test(value)) return "gold";
  return "ink";
}

const DICT = [
  "离职原因", "面试官", "空窗期", "空窗", "背调", "时间线", "简历", "offer", "吐槽", "说谎",
  "冲动裸辞", "裸辞", "诉求", "规划", "诚信", "风险", "稳定", "成长", "匹配", "团队方向",
  "前东家", "加班", "裁员", "业务调整", "准备工作", "空椅子",
];
function extract(text: string, n = 4): string[] {
  const source = String(text || "");
  const found: string[] = [];
  for (const term of DICT) {
    if (!source.includes(term)) continue;
    if (found.some((item) => item.includes(term) || term.includes(item))) continue;
    found.push(term);
  }
  return found.slice(0, n);
}

const NODE_W = 320;
const NODE_H = 116;
const CX = 468;
const CY = 310;
const CW = 340;
const CH = 132;

function positions(count: number): Array<[number, number]> {
  if (count <= 1) return [[CX, 520]];
  if (count === 2) return [[206, 300], [730, 300]];
  if (count === 3) return [[206, 148], [730, 148], [468, 508]];
  return [[206, 128], [730, 128], [206, 492], [730, 492]];
}
function wrap2(label: string, per = 9): string[] {
  if (String(label).includes("\n")) return String(label).split("\n");
  if (label.length <= per) return [label];
  return [label.slice(0, per), label.slice(per)];
}
function nodeCard(node: { label: string; icon: string; tone: string }, x: number, y: number, index: number): string {
  const w = NODE_W;
  const h = NODE_H;
  const left = x - w / 2;
  const top = y - h / 2;
  const tone = TONE[node.tone] || C.ink;
  const lines = wrap2(node.label);
  return `<g>
    <rect x="${left}" y="${top}" width="${w}" height="${h}" rx="18" fill="${C.card}" stroke="${C.ink}" stroke-width="3"/>
    <rect x="${left}" y="${top}" width="10" height="${h}" rx="5" fill="${tone}"/>
    <g transform="translate(${left + 24} ${top + h / 2 - 24})" fill="none" stroke="${C.ink}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${I[node.icon] || I.doc}</g>
    <text x="${left + 86}" y="${top + (lines.length === 1 ? 66 : 48)}" font-size="24" font-weight="900" fill="${C.ink}" font-family="Microsoft YaHei">${esc(lines[0])}</text>
    ${lines[1] ? `<text x="${left + 86}" y="${top + 80}" font-size="24" font-weight="900" fill="${C.ink}" font-family="Microsoft YaHei">${esc(lines[1])}</text>` : ""}
    ${index ? `<g><circle cx="${left + w - 6}" cy="${top + 6}" r="24" fill="${C.gold}" stroke="${C.ink}" stroke-width="3"/><text x="${left + w - 6}" y="${top + 16}" text-anchor="middle" font-size="26" font-weight="900" fill="${C.ink}" font-family="Arial">${index}</text></g>` : ""}
  </g>`;
}
function relation(center: string, nodes: Array<{ label: string; icon: string; tone: string }>): string {
  const pos = positions(nodes.length);
  const conns = nodes.map((node, index) => {
    const [x, y] = pos[index];
    return `<path d="M${CX} ${CY} C${CX + (x - CX) * 0.35} ${CY} ${x - (x - CX) * 0.35} ${y} ${x} ${y}" fill="none" stroke="${C.ink}" stroke-width="3" opacity=".85"/>
      <circle cx="${x}" cy="${y}" r="7" fill="${C.ink}"/>`;
  }).join("");
  const centerLines = wrap2(center, 7);
  return `<svg viewBox="0 0 936 620" width="936" height="620" xmlns="http://www.w3.org/2000/svg">
    <defs><pattern id="dg" width="34" height="34" patternUnits="userSpaceOnUse"><circle cx="4" cy="4" r="2" fill="${C.dots}"/></pattern></defs>
    <rect width="936" height="620" fill="${C.paper}"/>
    <rect width="936" height="620" fill="url(#dg)"/>
    ${conns}
    <rect x="${CX - CW / 2}" y="${CY - CH / 2}" width="${CW}" height="${CH}" rx="26" fill="${C.gold}" stroke="${C.ink}" stroke-width="4"/>
    <text x="${CX}" y="${CY - 8}" text-anchor="middle" font-size="46" font-weight="900" fill="#2A2312" font-family="Microsoft YaHei">${esc(centerLines[0])}</text>
    ${centerLines[1] ? `<text x="${CX}" y="${CY + 42}" text-anchor="middle" font-size="46" font-weight="900" fill="#2A2312" font-family="Microsoft YaHei">${esc(centerLines[1])}</text>` : ""}
    ${nodes.map((node, index) => nodeCard(node, pos[index][0], pos[index][1], index + 1)).join("")}
  </svg>`;
}
function asNodes(labels: string[]): Array<{ label: string; icon: string; tone: string }> {
  return labels.map((label) => ({ label, icon: iconOf(label), tone: toneOf(label) }));
}
function keyTerm(text: string): string {
  const found = extract(text, 1)[0];
  if (found) return found;
  const clause = clauseOf(text).replace(/[「」『』“”"]/g, "");
  return clause.slice(0, 6) || "关键词";
}
function shortTerm(section: string): string {
  let text = String(section || "");
  text = text.replace(/^[^：:]{1,6}[：:]\s*/, "").replace(/[？?！!。]+$/, "");
  const cleaned = text.trim() || String(section || "").trim();
  return cleaned.slice(0, 10) || "关键词";
}

function capHead(index: number, label: string): string {
  return `<div class="abs m-el" style="left:72px;top:104px;display:flex;align-items:center;gap:18px">
    <span style="background:${C.red};color:#fff;font:900 28px Arial;padding:6px 14px;border-radius:8px">图 ${pad(index)}</span>
    <b style="font-size:30px;color:${C.ink}">${esc(label)}</b></div>`;
}
function capFrame(svg: string): string {
  return `<div class="abs" style="left:72px;top:158px;width:936px;height:620px;border:3px solid ${C.ink};border-radius:24px;overflow:hidden;background:${C.card}">${svg}</div>`;
}
function capPageNo(page: CardPage): string {
  return `<div class="abs num" style="right:72px;bottom:54px;font-size:26px;color:${C.gray}">${pad(page.index)} / ${pad(page.total)}</div>`;
}
function capRows(list: string[], mark: "num" | "x" = "num"): string {
  return list.map((text, index) => {
    const desc = restOf(text);
    return `<div style="display:flex;gap:22px;padding:14px 0;border-top:2px solid ${C.line}">
      ${mark === "num"
        ? `<span style="flex:0 0 auto;width:48px;height:48px;border-radius:12px;background:${C.red};color:#fff;display:flex;align-items:center;justify-content:center;font:900 28px Arial">${index + 1}</span>`
        : `<span style="flex:0 0 auto;width:48px;height:48px;display:flex;align-items:center;justify-content:center;font:900 40px Arial;color:${C.red}">✕</span>`}
      <div style="flex:1"><b style="font-size:36px;font-weight:900;color:${C.ink}">${esc(titleOf(text, 22))}</b>
        ${desc ? `<div style="font-size:29px;line-height:1.45;color:${C.ink2};margin-top:4px">${esc(desc)}</div>` : ""}</div></div>`;
  }).join("");
}

function capCover(page: CardPage): string {
  const pool = [page.title, ...(page.tags || []), page.subtitle].join(" ");
  let terms = extract(pool, 4);
  const tags = page.tags || [];
  for (const tag of tags) {
    if (terms.length >= 4) break;
    if (!terms.includes(tag)) terms.push(tag);
  }
  if (terms.length < 2) terms = (page.items || []).map((it) => clauseOf(it.text).slice(0, 6)).slice(0, 4);
  const nodes = asNodes(terms.slice(0, 4));
  const lines = wrapTitle(page.title, 10, 3);
  const lead = page.subtitle || "图里的词，就是这篇要讲的全部。下面逐张拆开看。";
  return root(CAP_CSS, `<div class="pg page">
    ${capHead(1, `${keyTerm(page.title)} · 关键词关系图`)}
    ${capFrame(relation(keyTerm(page.title), nodes))}
    <div class="abs m-el" style="left:72px;top:822px">${tagsHTML(tags)}</div>
    <div class="abs m-el m-title" style="left:72px;top:958px;font-weight:900;font-size:92px;line-height:1.18">
      ${lines.map((line) => `<div>${esc(line)}</div>`).join("")}
    </div>
    <div class="abs" style="left:72px;top:1194px;width:936px;height:12px;background:${C.red};border-radius:6px;transform:rotate(-1.2deg)"></div>
    <div class="abs m-el" style="left:72px;top:1236px;width:900px;font-size:31px;line-height:1.5;color:${C.ink2}">${esc(lead.slice(0, 60))}</div>
    ${capPageNo(page)}
  </div>`);
}

function capContent(page: CardPage): string {
  const items = (page.items || []).slice(0, 3);
  const section = page.section || page.title || "重点";
  const pool = items.map((it) => it.text).join(" ") + " " + section;
  let terms = extract(pool, 4);
  if (terms.length < 2) terms = items.map((it) => clauseOf(it.text).slice(0, 6)).slice(0, 4);
  const nodes = asNodes(terms.slice(0, 4));
  const mark: "num" | "x" = items.length && items.every((it) => /坑|错|减分|乱|穿帮/.test(it.text)) ? "x" : "num";
  const noteTop = items.length <= 1 ? 1000 : 1200;
  return root(CAP_CSS, `<div class="pg page">
    ${capHead(page.index, section)}
    ${capFrame(relation(shortTerm(section), nodes))}
    <div class="abs m-el" style="left:72px;right:72px;top:810px">${capRows(items.map((it) => it.text), mark)}</div>
    <div class="abs m-el" style="left:72px;right:72px;top:${noteTop}px;background:${C.gold};color:#3A2E00;padding:20px 28px;font-size:31px;font-weight:700">${esc(clauseOf(items[0] ? items[0].text : section).slice(0, 36))}</div>
    ${capPageNo(page)}
  </div>`);
}

function capEnding(page: CardPage): string {
  const tags = page.tags || [];
  const nodes = asNodes((tags.length ? tags : ["前东家", "时间线", "诉求"]).slice(0, 3));
  const question = page.subtitle || page.title || "换个场景，你会怎么回答？";
  const lines = wrapTitle(question, 9, 2);
  return root(CAP_CSS, `<div class="pg page">
    ${capHead(page.index, "换你回答")}
    ${capFrame(relation("你会怎么\n回答？", nodes))}
    <div class="abs m-el m-title" style="left:72px;top:832px;font-weight:900;font-size:92px;line-height:1.18">
      ${lines.map((line, index) => `<div>${index === lines.length - 1 ? `<span style="background:${C.gold};padding:0 10px">${esc(line)}</span>` : esc(line)}</div>`).join("")}
    </div>
    <div class="abs m-el" style="left:72px;top:1100px">${tagsHTML(tags)}</div>
    <div class="abs m-el" style="left:72px;top:1220px;font-size:32px;line-height:1.55;color:${C.ink2}">${esc(page.title || "说事实、讲成长、落到对方岗位。")}</div>
    ${capPageNo(page)}
  </div>`);
}

function renderCaption(page: CardPage): string {
  if (page.kind === "cover") return capCover(page);
  if (page.kind === "ending") return capEnding(page);
  return capContent(page);
}

/* ============================================================ 入口 */

const XHS_STYLES: Record<string, (page: CardPage) => string> = {
  datachart: renderDatachart,
  versus: renderVersus,
  caption: renderCaption,
};

export function isXhsStyle(styleKey: unknown): boolean {
  return Object.prototype.hasOwnProperty.call(XHS_STYLES, String(styleKey || "").trim());
}

export function renderXhsPage(page: CardPage, styleKey: string): string {
  const render = XHS_STYLES[String(styleKey || "").trim()] || renderDatachart;
  return render(page);
}
