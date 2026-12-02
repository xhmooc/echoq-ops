import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const templates = require("../dist/services/cardTemplates.js");
const queue = require("../dist/services/queue.js");

test("模板池包含信息流、排版与手绘三类", () => {
  assert.ok(templates.TEMPLATE_POOL.length >= 10);
  assert.ok(templates.TEMPLATE_POOL.includes("knowledge"));
  assert.ok(templates.TEMPLATE_POOL.includes("paper"));
  assert.ok(templates.TEMPLATE_POOL.includes("sk-flat"));
});

test("默认每次随机：pick 决定结果，且落在池内", () => {
  const first = templates.chooseTemplate({}, () => 0);
  assert.equal(first.mode, "random");
  assert.equal(first.style, templates.TEMPLATE_POOL[0]);

  const second = templates.chooseTemplate({}, (size) => size - 1);
  assert.equal(second.style, templates.TEMPLATE_POOL[templates.TEMPLATE_POOL.length - 1]);
  assert.notEqual(first.style, second.style);
});

test("固定模板模式只认可用模板", () => {
  const fixed = templates.chooseTemplate({ card_style_mode: "fixed", card_style: "paper" });
  assert.equal(fixed.mode, "fixed");
  assert.equal(fixed.style, "paper");
  assert.equal(fixed.fallback, false);
  assert.equal(fixed.fallback_reason, "");
});

test("固定模板拼错：显式回退并给出原因，不再静默", () => {
  const bad = templates.chooseTemplate({ card_style_mode: "fixed", card_style: "not-exist" });
  assert.equal(bad.style, templates.DEFAULT_TEMPLATE);
  assert.equal(bad.fallback, true);
  assert.ok(bad.fallback_reason.includes("已回退到默认模板"), bad.fallback_reason);
  assert.ok(bad.fallback_reason.includes("not-exist"), bad.fallback_reason);
  assert.deepEqual(bad.ignored, ["not-exist"]);
});

test("未配置固定模板：同样给出回退提示", () => {
  const empty = templates.chooseTemplate({ card_style_mode: "fixed", card_style: "" });
  assert.equal(empty.style, templates.DEFAULT_TEMPLATE);
  assert.equal(empty.fallback, true);
  assert.ok(empty.fallback_reason.includes("未配置固定模板"), empty.fallback_reason);
});

test("自定义模板池只在池内随机，非法成员被记录而非静默吞掉", () => {
  const choice = templates.chooseTemplate({ card_style_pool: ["memo", "knowledge"] }, () => 1);
  assert.deepEqual(choice.pool, ["memo", "knowledge"]);
  assert.equal(choice.style, "knowledge");
  assert.equal(choice.fallback, false);
  assert.deepEqual(choice.ignored, []);

  const dirty = templates.chooseTemplate({ card_style_pool: ["memo", "no-such-key"] }, () => 0);
  assert.equal(dirty.style, "memo");
  assert.equal(dirty.fallback, true);
  assert.deepEqual(dirty.ignored, ["no-such-key"]);
  assert.ok(dirty.fallback_reason.includes("no-such-key"), dirty.fallback_reason);
});

test("模板池全部非法：明确回退到默认模板", () => {
  const choice = templates.chooseTemplate({ card_style_pool: ["typo-1", "typo-2"] }, () => 0);
  assert.equal(choice.style, templates.DEFAULT_TEMPLATE);
  assert.equal(choice.fallback, true);
  assert.ok(choice.fallback_reason.includes("没有可用模板"), choice.fallback_reason);
  assert.deepEqual(choice.ignored, ["typo-1", "typo-2"]);
});

test("公众号任务的发表动作只允许 draft/publish", () => {
  assert.equal(queue.normalizeJobAction("wechat_mp", "draft"), "draft");
  assert.equal(queue.normalizeJobAction("wechat_mp", "publish"), "publish");
  assert.equal(queue.normalizeJobAction("wechat_mp", ""), "publish");
  assert.equal(queue.normalizeJobAction("xiaohongshu", "draft"), "");
});
