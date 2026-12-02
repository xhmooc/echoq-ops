/**
 * Fernet 兼容实现（AES-128-CBC + HMAC-SHA256）。
 *
 * Python 版用 cryptography.fernet 加密 accounts.cookie_enc 与备份文件。
 * 迁移到 Node 后必须能读同一份密文，所以这里按多语言规范逐字节实现，
 * 密钥仍然复用 `%LOCALAPPDATA%\EchoQ-Ops\secret.key`，不做任何格式转换。
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { KEY_PATH } from "./config";

let cachedKey: Buffer | null = null;

function decodeKeyText(text: string): Buffer | null {
  const normalized = text.replace(/\s+/g, "").replace(/=+$/, "");
  if (!normalized) return null;
  try {
    const key = Buffer.from(normalized, "base64url");
    return key.length === 32 ? key : null;
  } catch {
    return null;
  }
}

function writeKeyFile(key: Buffer): void {
  fs.mkdirSync(path.dirname(KEY_PATH), { recursive: true });
  const tmp = `${KEY_PATH}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, key.toString("base64url"), { mode: 0o600 });
  // Windows 上 mode 基本无效，这里仍显式收紧，Unix 下才是真正的 0600。
  try {
    fs.chmodSync(tmp, 0o600);
  } catch {
    /* 权限收紧失败不阻断启动 */
  }
  fs.renameSync(tmp, KEY_PATH);
  try {
    fs.chmodSync(KEY_PATH, 0o600);
  } catch {
    /* 同上 */
  }
}

/**
 * 首次启动生成 32 字节 Fernet Key；文件损坏（无法解出 32 字节）时
 * 先把旧文件备份为 secret.key.corrupt-<时间戳>，再重建密钥。
 * 已登录账号因旧密钥丢失需要重新登录，这一点会写入日志与健康检查提示。
 */
export function ensureKey(): { key: Buffer; created: boolean; repaired: boolean } {
  if (cachedKey) return { key: cachedKey, created: false, repaired: false };

  let repaired = false;
  if (fs.existsSync(KEY_PATH)) {
    const existing = decodeKeyText(fs.readFileSync(KEY_PATH, "utf8"));
    if (existing) {
      cachedKey = existing;
      return { key: existing, created: false, repaired: false };
    }
    const backup = `${KEY_PATH}.corrupt-${Date.now()}`;
    try {
      fs.renameSync(KEY_PATH, backup);
      repaired = true;
      console.warn(
        `[fernet] 检测到 Cookie 加密密钥损坏，已备份到 ${backup} 并重新生成；已登录账号需要重新登录`
      );
    } catch (error) {
      throw new Error(
        `Cookie 加密密钥损坏且无法备份（${KEY_PATH}）：${error instanceof Error ? error.message : String(error)}。请手动删除该文件后重启应用。`
      );
    }
  }

  const key = crypto.randomBytes(32);
  try {
    writeKeyFile(key);
  } catch (error) {
    throw new Error(
      `无法创建 Cookie 加密密钥（${KEY_PATH}）：${error instanceof Error ? error.message : String(error)}。请检查该目录的写权限后重启应用。`
    );
  }
  cachedKey = key;
  return { key, created: true, repaired };
}

/** 只读状态，供健康检查使用，不会创建或修复文件。 */
export function keyStatus(): {
  path: string;
  exists: boolean;
  valid: boolean;
  warning: string;
} {
  const exists = fs.existsSync(KEY_PATH);
  const valid = exists ? decodeKeyText(fs.readFileSync(KEY_PATH, "utf8")) !== null : false;
  return {
    path: KEY_PATH,
    exists,
    valid,
    warning: !exists
      ? "密钥尚未生成；首次保存账号或启动时会自动创建"
      : valid
        ? ""
        : "密钥已损坏；下次加密时会自动备份旧文件并重建，已登录账号需要重新登录",
  };
}

export function loadKey(): Buffer {
  if (cachedKey) return cachedKey;
  // 任何读取路径都确保密钥存在，避免“扫码能出、保存才失败”。
  return ensureKey().key;
}

function sign(key: Buffer, data: Buffer): Buffer {
  // Fernet 规范：前 16 字节用于 HMAC 签名，后 16 字节用于 AES 加密。
  return crypto.createHmac("sha256", key.subarray(0, 16)).update(data).digest();
}

export function encrypt(text: string): string {
  return encryptBytes(Buffer.from(text, "utf8"));
}

/** 与 Python 的 security.encrypt_bytes 一致：对原始字节做 Fernet。 */
export function encryptBytes(data: Buffer): string {
  const key = loadKey();
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv("aes-128-cbc", key.subarray(16, 32), iv);
  const ciphertext = Buffer.concat([cipher.update(data), cipher.final()]);
  const time = Buffer.alloc(8);
  time.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 1000)));
  const body = Buffer.concat([Buffer.from([0x80]), time, iv, ciphertext]);
  // Python 的 base64.urlsafe_b64decode 要求补足 '='，这里显式补齐。
  const encoded = Buffer.concat([body, sign(key, body)]).toString("base64url");
  return encoded + "=".repeat((4 - (encoded.length % 4)) % 4);
}

export function decrypt(token: string): string {
  return decryptBytes(Buffer.from(token, "ascii")).toString("utf8");
}

/** 与 Python 的 security.decrypt_bytes 一致：返回解密后的原始字节。 */
export function decryptBytes(token: Buffer | string): Buffer {
  const key = loadKey();
  const raw = Buffer.from(String(token).replace(/=+$/, ""), "base64url");
  if (raw.length < 73) throw new Error("Cookie 密文过短，无法解密");
  const body = raw.subarray(0, raw.length - 32);
  const mac = raw.subarray(raw.length - 32);
  const expected = sign(key, body);
  if (mac.length !== expected.length || !crypto.timingSafeEqual(mac, expected)) {
    throw new Error("解密失败：密钥与密文不匹配（请确认 secret.key 未更换）");
  }
  if (body[0] !== 0x80) throw new Error("不支持的密文版本");
  const iv = body.subarray(9, 25);
  const ciphertext = body.subarray(25);
  const decipher = crypto.createDecipheriv("aes-128-cbc", key.subarray(16, 32), iv);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}
