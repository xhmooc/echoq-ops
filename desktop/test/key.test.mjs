import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const desktopDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function runKeyScript(keyPath, dataDir, script) {
  const result = spawnSync(process.execPath, ["-e", script], {
    cwd: desktopDir,
    encoding: "utf8",
    env: {
      ...process.env,
      OPS_KEY_PATH: keyPath,
      OPS_DATA_DIR: dataDir,
      OPS_USER_DIR: path.dirname(keyPath),
    },
  });
  assert.equal(result.status, 0, result.stderr || "子进程失败");
  return JSON.parse(result.stdout.trim().split("\n").pop());
}

test("首次启动自动生成 32 字节密钥，已存在不覆盖", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "eq-key-"));
  const keyPath = path.join(dir, "secret.key");
  const dataDir = path.join(dir, "data");
  const script = `
    const { ensureKey, keyStatus } = require('./dist/core/fernet.js');
    const first = ensureKey();
    const second = ensureKey();
    console.log(JSON.stringify({ created: first.created, created2: second.created, length: first.key.length, valid: keyStatus().valid }));
  `;
  const first = runKeyScript(keyPath, dataDir, script);
  assert.equal(first.created, true);
  assert.equal(first.created2, false);
  assert.equal(first.length, 32);
  assert.equal(first.valid, true);

  const before = fs.readFileSync(keyPath, "utf8");
  const second = runKeyScript(keyPath, dataDir, script);
  assert.equal(second.created, false);
  assert.equal(fs.readFileSync(keyPath, "utf8"), before, "已存在的密钥不应被覆盖");
});

test("密钥损坏时备份旧文件并重建", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "eq-key-bad-"));
  const keyPath = path.join(dir, "secret.key");
  const dataDir = path.join(dir, "data");
  fs.writeFileSync(keyPath, "broken", "utf8");
  const script = `
    const { ensureKey, keyStatus } = require('./dist/core/fernet.js');
    const result = ensureKey();
    console.log(JSON.stringify({ created: result.created, repaired: result.repaired, length: result.key.length, valid: keyStatus().valid }));
  `;
  const output = runKeyScript(keyPath, dataDir, script);
  assert.equal(output.repaired, true);
  assert.equal(output.length, 32);
  assert.equal(output.valid, true);
  const backups = fs.readdirSync(dir).filter((name) => name.includes("secret.key.corrupt-"));
  assert.equal(backups.length, 1);
});
