import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const engine = require("../dist/render/media-engine.js");
const kit = require("../dist/render/kit.js");

const W = 1080;
const M = 84;
const USABLE = W - M * 2;

/** 中英文混排 + 数字 + emoji，构造精确字数的标题（20/40/60/80 四档）。 */
const PIECES = ["面", "试", "A", "I", "3", "个", "😀", "，", "模", "板", "缺", "点"];
function makeTitle(n) {
  let text = "";
  let i = 0;
  while ([...text].length < n) {
    text += PIECES[i % PIECES.length];
    i += 1;
  }
  return [...text].slice(0, n).join("");
}

test("charAdvance / measureWidth：CJK、ASCII、数字、emoji 都是真实前进宽度", () => {
  assert.equal(engine.charAdvance("中"), 1);
  assert.equal(engine.charAdvance("5"), 0.64);
  assert.equal(engine.charAdvance("A"), 0.7);
  assert.equal(engine.charAdvance("a"), 0.6);
  assert.equal(engine.charAdvance("😀"), 1);
  assert.equal(engine.measureWidth("中", 100), 100);
  // 两个字 + 默认 2px 字距
  assert.equal(Math.round(engine.measureWidth("中文", 100)), 202);
  assert.ok(engine.measureWidth("😀😀", 100) > engine.measureWidth("aa", 100), "emoji 不能按窄字符估算");
});

for (const size of [20, 40, 60, 80]) {
  test(`${size} 字标题：不丢字、每行不超出版心`, () => {
    const title = makeTitle(size);
    assert.equal([...title].length, size);
    const { size: fontSize, lines } = engine.fitTitle(title, 3, 1);
    assert.ok(fontSize >= 56, `字号不能低于 56：${fontSize}`);
    // 一个字都不能丢
    assert.equal(lines.join(""), title, `换行后丢字：${JSON.stringify(lines)}`);
    assert.ok(lines.length >= 1);
    for (const line of lines) {
      const width = engine.measureWidth(line, fontSize);
      // 标点可以轻微悬挂（≤0.7em），其余必须落在版心内
      assert.ok(
        width <= USABLE + fontSize * 0.7 + 1,
        `第 ${size} 档出现超宽行：${width.toFixed(0)}px > ${USABLE}px（「${line}」@${fontSize}px）`
      );
    }
    // 换行结果必须能真的排下：3 行以内或字号已降到最小再交给浏览器端 autofit
    assert.ok(lines.length <= 3 || fontSize === 56, `行数 ${lines.length} 超限且字号未降到底：${fontSize}`);
  });
}

test("英文长单词不会被按字符粗暴切断之外地丢掉（逐字累加不丢内容）", () => {
  const title = "AI Interview Coach 2026 教你用 STAR 法则回答 behavioral questions";
  const { lines } = engine.fitTitle(title, 3, 1);
  assert.equal(lines.join(""), title);
});

test("emoji 标题：emoji 按全角宽度参与换行，不溢出", () => {
  const title = "😀😀😀 面试 3 个致命错误 😭😭 千万别踩";
  const { size, lines } = engine.fitTitle(title, 3, 1);
  assert.equal(lines.join(""), title);
  for (const line of lines) {
    assert.ok(engine.measureWidth(line, size) <= USABLE + size * 0.7 + 1, `emoji 行溢出：「${line}」`);
  }
});

test("主标题取完整第一句（T4 51 字原文）：不悬空在冒号/逗号上", () => {
  const raw = "入职第一周复盘：我把这七件事都做错了。现在知道问题出在哪了，希望你别再踩同样的坑，早点看懂少吃点亏真的";
  const split = engine.splitCoverTitle(raw);
  // 第一句以「。」收尾，冒号只是句内停顿
  assert.equal(split.main, "入职第一周复盘：我把这七件事都做错了。");
  assert.ok(split.sub.startsWith("现在知道"), split.sub);
  assert.ok(!/[：:，,；;、]$/.test(split.main), `主标题不能在标点后戛然而止：${split.main}`);
});

test("没有句末标点（T3 52 字原文）：退到完整分句，标点归副标题", () => {
  const raw = "入职第一周复盘：我把这七天踩过的坑全写下来了，包括三个高频问题、我当时的真实回答，以及后来总结的三条经验";
  const split = engine.splitCoverTitle(raw);
  assert.ok(split.main.length >= 10 && split.main.length <= 24, split.main);
  assert.ok(!/[：:，,；;、]$/.test(split.main), `主标题不能以标点收尾：${split.main}`);
  assert.ok(split.sub.length > 0, "剩余内容必须进副标题");
  assert.ok(!/^[：:，,；;、]/.test(split.sub), `副标题不能以标点开头：${split.sub}`);
});

test("副标题超容量：在语义边界补省略号；放得下则完整无省略号", () => {
  const long = engine.capSubLines("我把这七件事都做错了，".repeat(8), 42, USABLE, 3);
  assert.equal(long.lines.length, 3);
  assert.ok(long.lines[2].endsWith("…"), "超容量必须补省略号");
  assert.equal(long.truncated, true);

  const short = engine.capSubLines("现在知道问题出在哪了，希望你别再踩同样的坑", 42, USABLE, 3);
  assert.equal(short.truncated, false);
  assert.ok(!short.lines.join("").includes("…"), "放得下时不允许出现省略号");
  assert.equal(short.lines.join(""), "现在知道问题出在哪了，希望你别再踩同样的坑");
});

test("主标题字号随可用空间上调，填充版面且不剁句", () => {
  const { size, lines } = engine.fitTitleMax("入职第一周复盘：我把这七件事都做错了。", 880);
  assert.ok(size >= 60, `字号应随空间放大：${size}`);
  assert.equal(lines.join(""), "入职第一周复盘：我把这七件事都做错了。");
  // 大字号的 20 字标题应比小容量时更大
  const small = engine.fitTitleMax("入职第一周复盘：我把这七件事都做错了。", 360);
  assert.ok(size > small.size, `${size} <= ${small.size}`);
});

test("封面 HTML 同时渲染主标题与副标题（不会被生成器截断）", () => {
  for (const size of [20, 40, 60, 80]) {
    const title = makeTitle(size);
    const html = engine.renderCoverHtml(
      { title, lead: "", tags: ["面试", "避坑"] },
      "v-flat",
      { variant: "flat" }
    );
    const split = engine.splitCoverTitle(title);
    const plain = html.replace(/<[^>]+>/g, "").replace(/\s+/g, "");
    assert.ok(html.includes("data-fit-title"), `${size} 档封面缺少 data-fit-title`);
    assert.ok(plain.includes(split.main.replace(/\s+/g, "")), `${size} 档封面丢了主标题`);
    if (split.sub) {
      // 副标题可能因容量在语义边界收尾（去掉末尾标点/省略号），取前 8 字校验已上画布
      const probe = split.sub.replace(/…$/, "").replace(/[，,、；;：:\s]+$/, "").replace(/\s+/g, "").slice(0, 8);
      assert.ok(probe.length > 0);
      assert.ok(plain.includes(probe), `${size} 档封面丢了副标题：${probe}`);
    }
  }
});

test("applyPlatformPolicy 不再用平台字数上限裁封面标题", () => {
  const title = "入职第一周复盘：我把这七件事都做错了，现在知道问题出在哪了，希望你别再踩同样的坑";
  const page = { kind: "cover", title, subtitle: "", tags: ["a", "b", "c", "d", "e", "f", "g", "h", "i"], toc: [], items: [] };
  for (const platform of ["xiaohongshu", "douyin", "wechat_mp"]) {
    const [cover] = kit.applyPlatformPolicy([page], platform);
    assert.equal(cover.title, title, `${platform} 不该裁剪封面标题`);
  }
});

test("超过平台发布上限只给提示，不动图上的字", () => {
  const title = "入职第一周复盘：我把这七件事都做错了，现在知道问题出在哪了，希望你别再踩同样的坑";
  const warning = kit.titleLimitWarning(title, "xiaohongshu");
  assert.ok(warning.includes("超过"), warning);
  assert.ok(warning.includes("发布"), warning);
  assert.equal(kit.titleLimitWarning("短标题", "xiaohongshu"), "");
});
