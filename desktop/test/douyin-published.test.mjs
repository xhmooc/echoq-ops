import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const published = require("../dist/platforms/douyin/published.js");

const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = (name) => fs.readFileSync(path.join(here, "fixtures", name), "utf8");

test("正常作品列表：解析标题、封面、发布时间、四项互动与可见范围", () => {
  const result = published.parsePublishedHtml(fixture("douyin-manage-normal.html"));
  assert.equal(result.ok, true);
  assert.equal(result.items.length, 4);
  const first = result.items.find((item) => item.remote_note_id === "7401234567890123456");
  assert.ok(first, "应能解析出第一条作品");
  assert.equal(first.title, "周末露营的一天");
  assert.match(first.cover, /xhs|douyinpic|cover|one\.jpeg/i);
  assert.equal(first.views, 123000);
  assert.equal(first.likes, 4567);
  assert.equal(first.comments, 123);
  assert.equal(first.shares, 45);
  assert.equal(first.visibility, "公开");
  assert.equal(first.published_at, Math.floor(new Date(2024, 4, 1, 9, 30).getTime() / 1000));
  assert.equal(first.url, "https://www.douyin.com/video/7401234567890123456");

  const privateOne = result.items.find((item) => item.remote_note_id === "7405555555555555555");
  assert.equal(privateOne.visibility, "仅自己可见");
  assert.equal(privateOne.views, 0);
});

test("缺少指标的作品留空而不是写 0", () => {
  const result = published.parsePublishedHtml(fixture("douyin-manage-normal.html"));
  const noMetrics = result.items.find((item) => item.remote_note_id === "7400000000000000004");
  assert.ok(noMetrics);
  assert.equal(noMetrics.views, null);
  assert.equal(noMetrics.likes, null);
  assert.equal(noMetrics.comments, null);
  assert.equal(noMetrics.shares, null);
});

test("空列表：识别「暂无作品」返回成功空数组", () => {
  const result = published.parsePublishedHtml(fixture("douyin-manage-empty.html"));
  assert.equal(result.ok, true);
  assert.equal(result.items.length, 0);
  assert.equal(result.kind, "empty");
});

test("平台改版：选择器失配时返回 platform 失败，不假装空列表", () => {
  const result = published.parsePublishedHtml(fixture("douyin-manage-redesign.html"));
  assert.equal(result.ok, false);
  assert.equal(result.kind, "platform");
  assert.match(result.message, /改版|失配/);
});

test("接口 JSON 归一化：播放量、点赞、评论、分享与可见性", () => {
  const payload = {
    aweme_list: [
      {
        aweme_id: "7411111111111111111",
        desc: "第一行标题\n第二行补充说明",
        create_time: 1717200000,
        statistics: { play_count: 88, digg_count: 9, comment_count: 3, share_count: 1 },
        video: { cover: { url_list: ["https://p3.douyinpic.com/a.jpeg"] } },
      },
    ],
  };
  const items = published.parseAwemePayload(payload);
  assert.equal(items.length, 1);
  assert.equal(items[0].title, "第一行标题");
  assert.equal(items[0].views, 88);
  assert.equal(items[0].likes, 9);
  assert.equal(items[0].comments, 3);
  assert.equal(items[0].shares, 1);
  assert.equal(items[0].published_at, 1717200000);
  assert.equal(items[0].cover, "https://p3.douyinpic.com/a.jpeg");
});

test("内嵌 JSON 的作品列表优先于 DOM 解析", () => {
  const html = `<html><body>
    <script type="application/json" id="RENDER_DATA">{"aweme_list":[{"aweme_id":"7422222222222222222","desc":"来自接口","create_time":1717300000,"statistics":{"play_count":"1.2万","digg_count":10,"comment_count":2,"share_count":1}}]}</script>
    <div>页面骨架</div>
  </body></html>`;
  const result = published.parsePublishedHtml(html);
  assert.equal(result.ok, true);
  const item = result.items[0];
  assert.equal(item.remote_note_id, "7422222222222222222");
  assert.equal(item.title, "来自接口");
  assert.equal(item.views, 12000);
});
