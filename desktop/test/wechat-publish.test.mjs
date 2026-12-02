import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const publish = require("../dist/platforms/wechat/publish.js");
const capability = require("../dist/platforms/wechat/capability.js");

test("发布动作只接受 draft/publish，缺省按 publish 处理", () => {
  assert.equal(publish.parsePublishAction("draft"), "draft");
  assert.equal(publish.parsePublishAction("PUBLISH"), "publish");
  assert.equal(publish.parsePublishAction(""), "publish");
  assert.equal(publish.parsePublishAction(undefined), "publish");

  const cover = path.join(os.tmpdir(), `wx-cover-${process.pid}.jpg`);
  fs.writeFileSync(cover, Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
  const base = { title: "标题", desc: "正文", images: [cover], content_type: "long_article" };
  assert.deepEqual(publish.validatePayload({ ...base, action: "draft" }), []);
  assert.deepEqual(publish.validatePayload({ ...base, action: "publish" }), []);
  const bad = publish.validatePayload({ ...base, action: "mass_send" });
  assert.ok(bad.some((item) => item.includes("draft") && item.includes("publish")));
});

test("群发通知默认关闭，只有显式 true/1/on 才算要推送", () => {
  assert.equal(publish.parseNotify(undefined), false);
  assert.equal(publish.parseNotify(""), false);
  assert.equal(publish.parseNotify(0), false);
  assert.equal(publish.parseNotify("false"), false);
  assert.equal(publish.parseNotify("no"), false);
  assert.equal(publish.parseNotify(true), true);
  assert.equal(publish.parseNotify("1"), true);
  assert.equal(publish.parseNotify("on"), true);
  assert.equal(publish.parseNotify("TRUE"), true);
});

test("平台错误码翻译成人话并保留原始 ret", () => {
  const auth = capability.explainError(-6, "");
  assert.equal(auth.kind, "auth");
  assert.ok(auth.message.includes("重新扫码"));

  const unauthorized = capability.explainError(48001, "api unauthorized");
  assert.equal(unauthorized.kind, "platform");
  assert.ok(unauthorized.message.includes("没有「发表」接口权限"));
  assert.equal(unauthorized.ret, 48001);

  const rate = capability.explainError(45009, "reach max api daily quota limit");
  assert.equal(rate.kind, "rate");
  assert.ok(rate.message.includes("次数"));

  const admin = capability.explainError(200002, "need admin confirm");
  assert.ok(admin.message.includes("管理员"));

  const unknown = capability.explainError(999999, "");
  assert.ok(unknown.message.includes("999999"));
});

test("账号能力：未认证不等于不能发表，认证订阅号每天 1 次，服务号按月", () => {
  // 后台仍有「发表」入口，未认证只在提交时可能触发微信验证，不据此判死。
  const unverified = capability.detectCapability('{"account_type":1,"verify_status":0}');
  assert.equal(unverified.account_type, "subscription");
  assert.equal(unverified.verified, false);
  assert.equal(unverified.mass_send, true);
  assert.equal(unverified.publish_limit_per_day, 1);
  assert.ok(!unverified.detail.includes("只能保存草稿"), unverified.detail);

  const sub = capability.detectCapability('{"account_type":"1","is_verify":1}');
  assert.equal(sub.account_type, "subscription");
  assert.equal(sub.verified, true);
  assert.equal(sub.mass_send, true);
  assert.equal(sub.publish_limit_per_day, 1);

  const service = capability.detectCapability('account_type: 2, "verify_status": 2');
  assert.equal(service.account_type, "service");
  assert.equal(service.mass_send, true);

  const unknown = capability.detectCapability("<html>no hints</html>");
  assert.equal(unknown.account_type, "unknown");
  assert.equal(unknown.mass_send, null);
  assert.ok(unknown.detail.includes("未知"));
});
