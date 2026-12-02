import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const batch = require("../dist/services/cardBatch.js");
const tasks = require("../dist/services/tasks.js");

/** 「同时配图」的核心不变量：要么有图，要么有明确错误，不允许静默 0 图。 */
function assertHasImagesOrError(outcome) {
  assert.ok(
    outcome.images.length > 0 || outcome.cards_error.length > 0,
    `既没有图片也没有 cards_error：${JSON.stringify(outcome)}`
  );
  if (outcome.images.length === 0) {
    assert.ok(outcome.cards_error.includes("配图") || outcome.cards_error.includes("写入"), "0 图时必须说明原因");
  }
}

/** 界面文案不允许泄漏本机绝对路径 / 原始异常堆栈。 */
function assertNoLocalPath(text) {
  assert.ok(!/[A-Za-z]:\\/.test(text), `cards_error 泄漏了 Windows 绝对路径：${text}`);
  assert.ok(!/\/(?:Users|home)\//.test(text), `cards_error 泄漏了 POSIX 绝对路径：${text}`);
  assert.ok(!/AppData|Temp\\/i.test(text), `cards_error 泄漏了本机目录：${text}`);
  assert.ok(!/ENOTDIR|ENOENT|EACCES|EPERM|ENOSPC/.test(text), `cards_error 泄漏了错误码：${text}`);
}

test("渲染成功：返回图片且无错误", async () => {
  const outcome = await batch.renderCardsForDraft(1, "paper", async () => ({
    images: ["/assets/1/a.png", "/assets/1/b.png"],
  }));
  assert.deepEqual(outcome.images, ["/assets/1/a.png", "/assets/1/b.png"]);
  assert.equal(outcome.cards_error, "");
  assert.equal(outcome.card_style, "paper");
  assertHasImagesOrError(outcome);
});

test("磁盘/目录错误：只回人话，绝对路径与错误码不外泄", async () => {
  const error = Object.assign(
    new Error("ENOTDIR: not a directory, mkdir 'C:\\Users\\徐豪\\AppData\\Local\\Temp\\eq-render-1'"),
    { code: "ENOTDIR" }
  );
  const outcome = await batch.renderCardsForDraft(2, "paper", async () => {
    throw error;
  });
  assert.equal(outcome.images.length, 0);
  assert.ok(outcome.cards_error.includes("写入配图文件失败"), outcome.cards_error);
  assert.ok(outcome.cards_error.includes("磁盘空间不足或无写入权限"), outcome.cards_error);
  assert.ok(outcome.cards_error.includes("重启应用"), "必须给一句可操作建议");
  assertNoLocalPath(outcome.cards_error);
  assertHasImagesOrError(outcome);
});

test("磁盘空间不足（ENOSPC）单独成类并给清理建议", async () => {
  const error = Object.assign(new Error("ENOSPC: no space left on device, write"), { code: "ENOSPC" });
  const outcome = await batch.renderCardsForDraft(21, "paper", async () => {
    throw error;
  });
  assert.ok(outcome.cards_error.includes("磁盘空间不足"), outcome.cards_error);
  assert.ok(outcome.cards_error.includes("清理磁盘空间"), outcome.cards_error);
  assertNoLocalPath(outcome.cards_error);
});

test("权限错误（EACCES）：提示检查写入权限", async () => {
  const error = Object.assign(
    new Error("EACCES: permission denied, open 'D:\\Projects\\EchoQ-Ops\\data\\assets\\draft-3\\01.png'"),
    { code: "EACCES" }
  );
  const outcome = await batch.renderCardsForDraft(3, "paper", async () => {
    throw error;
  });
  assert.ok(outcome.cards_error.includes("没有写入权限"), outcome.cards_error);
  assert.ok(outcome.cards_error.includes("管理员"), "必须给一句可操作建议");
  assertNoLocalPath(outcome.cards_error);
});

test("超时错误：提示减少内容或稍后重试", async () => {
  const outcome = await batch.renderCardsForDraft(4, "deprecated-template", async () => {
    throw new Error("图片渲染超时：页面加载超过 30 秒");
  });
  assert.ok(outcome.cards_error.includes("配图生成超时"), outcome.cards_error);
  assert.ok(outcome.cards_error.includes("减少每页内容"), "必须给一句可操作建议");
  assertNoLocalPath(outcome.cards_error);
});

test("模板渲染失败：保留可读细节但不带路径", async () => {
  const outcome = await batch.renderCardsForDraft(5, "paper", async () => {
    throw new Error("图片渲染失败：标题超出安全区（2 行「我感觉所有教大家写简」收缩到 26px 仍放不下）");
  });
  assert.ok(outcome.cards_error.includes("模板渲染失败"), outcome.cards_error);
  assert.ok(outcome.cards_error.includes("换一个模板"), "必须给一句可操作建议");
  assertNoLocalPath(outcome.cards_error);
});

test("未知错误：通用话术 + 可回查的错误编号", async () => {
  const outcome = await batch.renderCardsForDraft(6, "paper", async () => {
    throw new Error("some unexpected internal failure");
  });
  assert.ok(outcome.cards_error.includes("配图失败"), outcome.cards_error);
  assert.match(outcome.cards_error, /错误编号 [0-9A-Z]{6}/, outcome.cards_error);
  assert.ok(!outcome.cards_error.includes("unexpected internal failure"), "原始异常不允许直出");
  assertNoLocalPath(outcome.cards_error);
});

test("渲染成功但 0 图：也要报错误（B2 原始缺陷就在这里）", async () => {
  const outcome = await batch.renderCardsForDraft(7, "paper", async () => ({ images: [] }));
  assert.equal(outcome.images.length, 0);
  assert.ok(outcome.cards_error.includes("没有产出图片"));
  assertHasImagesOrError(outcome);
});

test("空字符串图片视为没有图片", async () => {
  const outcome = await batch.renderCardsForDraft(8, "paper", async () => ({ images: ["", ""] }));
  assert.equal(outcome.images.length, 0);
  assert.ok(outcome.cards_error.length > 0);
});

test("describeCardError 分类覆盖四类，且 stripPaths 能剥掉绝对路径", () => {
  assert.equal(batch.describeCardError(Object.assign(new Error("ENOTDIR"), { code: "ENOTDIR" })).kind, "storage");
  assert.equal(batch.describeCardError(Object.assign(new Error("EPERM"), { code: "EPERM" })).kind, "permission");
  assert.equal(batch.describeCardError(new Error("操作超时")).kind, "timeout");
  assert.equal(batch.describeCardError(new Error("模板渲染失败")).kind, "template");
  assert.equal(batch.describeCardError(new Error("???")).kind, "unknown");

  const stripped = batch.stripPaths("mkdir 'C:\\Users\\A\\AppData\\Local\\Temp\\x' 与 /home/u/app/data 失败");
  assert.ok(!stripped.includes("C:\\Users"), stripped);
  assert.ok(!stripped.includes("/home/u/app"), stripped);
  assert.ok(stripped.includes("<路径>"), stripped);
});

test("后台任务遇到部分配图失败时标记 partial", async () => {
  const task = await new Promise((resolve) => {
    const submitted = tasks.submit(
      "drafts",
      "test-partial",
      async () => [
        { id: 1, images: ["/a.png"] },
        { id: 2, images: [], cards_error: "配图失败：模板渲染失败；请换一个模板重试" },
      ],
      30
    );
    const poll = setInterval(() => {
      const current = tasks.getTask(String(submitted.id));
      if (current.status !== "running") {
        clearInterval(poll);
        resolve(current);
      }
    }, 20);
  });
  assert.equal(task.status, "partial");
  assert.ok(task.message.includes("1 篇配图失败"));
  assert.equal(task.result.length, 2);
});

test("后台任务全部配图成功时标记 success", async () => {
  const task = await new Promise((resolve) => {
    const submitted = tasks.submit(
      "drafts",
      "test-success",
      async () => [{ id: 1, images: ["/a.png"] }],
      30
    );
    const poll = setInterval(() => {
      const current = tasks.getTask(String(submitted.id));
      if (current.status !== "running") {
        clearInterval(poll);
        resolve(current);
      }
    }, 20);
  });
  assert.equal(task.status, "success");
});
