import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const platform = require("../dist/core/platform.js");
const metricsRules = require("../dist/services/metricsRules.js");
const envFlags = require("../dist/core/envFlags.js");
const uploadLimits = require("../dist/core/uploadLimits.js");

test("抖音已接入作品回读，公众号/小红书保持可用", () => {
  assert.equal(platform.platformMeta("douyin").features.fetch_published, true);
  assert.equal(platform.platformMeta("wechat_mp").features.fetch_published, true);
  assert.equal(platform.platformMeta("xiaohongshu").features.fetch_published, true);
});

test("同步能力放行公众号、小红书与抖音，拒绝未实现回读的平台", () => {
  assert.equal(platform.supportsPublishedSync("douyin"), true);
  assert.equal(platform.supportsPublishedSync("bilibili"), false);
  assert.equal(platform.supportsPublishedSync("wechat_channels"), false);
  assert.equal(platform.supportsPublishedSync("wechat_mp"), true);
  assert.equal(platform.supportsPublishedSync("xiaohongshu"), true);
});

test("validateDraft 校验大小、时长与宽高比", () => {
  const base = {
    title: "测试标题",
    desc: "测试正文",
    images: ["/uploads/a.mp4"],
    media_type: "video",
    size_bytes: 200 * 1024 * 1024,
    duration_sec: 20 * 60,
    width: 3000,
    height: 500,
  };
  const problems = platform.validateDraft("douyin", base, "video");
  assert.ok(problems.some((item) => item.includes("文件最大")));
  assert.ok(problems.some((item) => item.includes("时长最长")));
  assert.ok(problems.some((item) => item.includes("宽高比")));
});

test("health_state 规则：无数据 / 零浏览 / 正常", () => {
  assert.equal(
    metricsRules.computeHealthState({ views: null, likes: null, comments: null, collects: null }).state,
    "unknown"
  );
  assert.equal(
    metricsRules.computeHealthState({ views: 0, likes: 0, comments: 0, collects: 0 }).state,
    "zero_views"
  );
  assert.equal(
    metricsRules.computeHealthState({ views: 12, likes: 0, comments: 0, collects: 0 }).state,
    "normal"
  );
  assert.equal(
    metricsRules.computeHealthState({ views: null, likes: 3, comments: null, collects: null }).state,
    "normal"
  );
  assert.match(metricsRules.localDay(0), /^\d{4}-\d{2}-\d{2}$/);
});

test("dry_run 解析不再用 in 判断数组", () => {
  assert.equal(envFlags.parseTruthyFlag("1"), true);
  assert.equal(envFlags.parseTruthyFlag("true"), true);
  assert.equal(envFlags.parseTruthyFlag("YES"), true);
  assert.equal(envFlags.parseTruthyFlag("0"), false);
  assert.equal(envFlags.parseTruthyFlag(""), false);
  assert.equal(envFlags.parseTruthyFlag(undefined), false);
});

test("上传大小校验以 128MB 为上界", () => {
  assert.equal(uploadLimits.isWithinUploadLimit(128 * 1024 * 1024), true);
  assert.equal(uploadLimits.isWithinUploadLimit(128 * 1024 * 1024 + 1), false);
  assert.equal(uploadLimits.isWithinUploadLimit(-1), false);
});
