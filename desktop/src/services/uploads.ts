/**
 * 素材上传：请求体先流式落盘到临时文件，再按 multipart boundary 分段拷贝，
 * 不再把整个上传包读进内存。落盘后按文件头校验真实类型。
 */
import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { pipeline } from "node:stream/promises";
import { Transform } from "node:stream";
import type http from "node:http";
import { TMP_DIR, UPLOAD_DIR } from "../core/config";
import { MAX_UPLOAD_BYTES, isWithinUploadLimit } from "../core/uploadLimits";
import { HttpError } from "../server/http";

const IMAGE_SUFFIXES = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif"]);
const VIDEO_SUFFIXES = new Set([".mp4", ".mov", ".m4v", ".webm", ".avi", ".mkv", ".flv", ".wmv"]);

/** 上传上限。抖音声明按 128MB 对齐（见 core/platform.ts），而不是平台的 4GB。 */
const MAX_BYTES = MAX_UPLOAD_BYTES;

function sniffImage(head: Buffer): string {
  if (head.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (head.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "jpeg";
  const head6 = head.subarray(0, 6).toString("ascii");
  if (head6 === "GIF87a" || head6 === "GIF89a") return "gif";
  if (head.subarray(0, 4).toString("ascii") === "RIFF" && head.subarray(8, 12).toString("ascii") === "WEBP") {
    return "webp";
  }
  return "";
}

function sniffVideo(head: Buffer): boolean {
  if (head.length < 12) return false;
  if (head.subarray(4, 8).toString("ascii") === "ftyp") return true;
  if (head.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) return true;
  if (head.subarray(0, 4).toString("ascii") === "RIFF" && head.subarray(8, 12).toString("ascii") === "AVI ") {
    return true;
  }
  if (head.subarray(0, 3).toString("ascii") === "FLV") return true;
  if (head.subarray(0, 8).equals(Buffer.from([0x30, 0x26, 0xb2, 0x75, 0x8e, 0x66, 0xcf, 0x11]))) return true;
  return false;
}

/** 把请求体流式写入临时文件，超过上限立即中止并删除半成品。 */
async function streamToTemp(req: http.IncomingMessage, target: string): Promise<number> {
  await fs.promises.mkdir(TMP_DIR, { recursive: true });
  let size = 0;
  const counter = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      size += chunk.length;
      if (!isWithinUploadLimit(size)) {
        callback(new HttpError(413, `上传文件过大（上限 ${Math.floor(MAX_BYTES / 1024 / 1024)}MB）`));
        return;
      }
      callback(null, chunk);
    },
  });
  try {
    await pipeline(req, counter, fs.createWriteStream(target));
  } catch (error) {
    try {
      fs.unlinkSync(target);
    } catch {
      /* 临时文件可能尚未创建 */
    }
    throw error;
  }
  return size;
}

/** 仅扫描 boundary 的绝对偏移，内存里最多保留一个读块。 */
function findBoundaries(file: string, delimiter: Buffer): number[] {
  const size = fs.statSync(file).size;
  const fd = fs.openSync(file, "r");
  const chunkSize = 1024 * 1024;
  const offsets: number[] = [];
  let carry = Buffer.alloc(0);
  let position = 0;
  try {
    while (position < size) {
      const length = Math.min(chunkSize, size - position);
      const chunk = Buffer.alloc(length);
      fs.readSync(fd, chunk, 0, length, position);
      const buffer = carry.length ? Buffer.concat([carry, chunk]) : chunk;
      const base = position - carry.length;
      let cursor = 0;
      while ((cursor = buffer.indexOf(delimiter, cursor)) >= 0) {
        offsets.push(base + cursor);
        cursor += delimiter.length;
      }
      const keep = Math.min(delimiter.length - 1, buffer.length);
      carry = buffer.subarray(buffer.length - keep);
      position += length;
    }
  } finally {
    fs.closeSync(fd);
  }
  return offsets;
}

interface PartHeader {
  name: string;
  filename: string;
  dataStart: number;
}

function readPartHeader(fd: number, headerStart: number): PartHeader | null {
  const buffer = Buffer.alloc(8192);
  const length = fs.readSync(fd, buffer, 0, buffer.length, headerStart);
  const head = buffer.subarray(0, length);
  const end = head.indexOf("\r\n\r\n");
  if (end < 0) return null;
  const text = head.subarray(0, end).toString("utf8");
  let name = "";
  let filename = "";
  for (const line of text.split("\r\n")) {
    const match = line.match(/content-disposition:[^;]*;([\s\S]*)/i);
    if (!match) continue;
    for (const piece of match[1].split(";")) {
      const raw = piece.trim();
      const equal = raw.indexOf("=");
      if (equal <= 0) continue;
      const key = raw.slice(0, equal).trim().toLowerCase();
      const value = raw.slice(equal + 1).trim().replace(/^"|"$/g, "");
      if (key === "name") name = value;
      if (key === "filename") filename = value;
    }
  }
  return { name, filename, dataStart: headerStart + end + 4 };
}

function readHead(fd: number, start: number, length = 16): Buffer {
  const buffer = Buffer.alloc(length);
  const read = fs.readSync(fd, buffer, 0, length, start);
  return buffer.subarray(0, read);
}

async function copyRange(source: string, target: string, start: number, end: number): Promise<void> {
  if (end <= start) throw new Error("上传分段为空");
  await pipeline(
    fs.createReadStream(source, { start, end: end - 1 }),
    fs.createWriteStream(target)
  );
}

export async function handleUpload(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  const contentType = String(req.headers["content-type"] || "");
  if (!contentType.startsWith("multipart/")) {
    throw new Error("请用 multipart/form-data 上传素材");
  }
  const boundaryMatch = contentType.match(/boundary=([^;]+)/i);
  if (!boundaryMatch) throw new Error("上传请求缺少 boundary");
  const boundary = boundaryMatch[1].trim().replace(/^"|"$/g, "");
  const temp = path.join(TMP_DIR, `upload-${randomBytes(12).toString("hex")}.part`);

  try {
    await streamToTemp(req, temp);
    const delimiter = Buffer.from(`--${boundary}`);
    const offsets = findBoundaries(temp, delimiter);
    if (offsets.length < 2) throw new Error("上传请求不是完整的 multipart 数据");

    const fd = fs.openSync(temp, "r");
    const saved: string[] = [];
    try {
      for (let index = 0; index < offsets.length - 1; index += 1) {
        const start = offsets[index] + delimiter.length;
        const next = offsets[index + 1];
        // 结尾的 "--" 是 multipart 终止符，不是文件。
        if (readHead(fd, start, 2).toString("ascii") === "--") break;
        const headerStart = readHead(fd, start, 2).toString("ascii") === "\r\n" ? start + 2 : start;
        const header = readPartHeader(fd, headerStart);
        if (!header) break;
        let dataEnd = next;
        if (readHead(fd, dataEnd - 2, 2).toString("ascii") === "\r\n") dataEnd -= 2;
        if (header.name !== "files" || !header.filename) continue;

        const suffix = path.extname(header.filename).toLowerCase();
        const isVideo = VIDEO_SUFFIXES.has(suffix);
        if (!IMAGE_SUFFIXES.has(suffix) && !isVideo) {
          throw new Error(`不支持的素材格式：${header.filename}`);
        }
        const head = readHead(fd, header.dataStart);
        const valid = isVideo
          ? sniffVideo(head)
          : (() => {
              const kind = sniffImage(head);
              const expected = suffix === ".jpg" || suffix === ".jpeg" ? "jpeg" : suffix.replace(".", "");
              return Boolean(kind) && kind === expected;
            })();
        if (!valid) {
          throw new Error(
            `文件内容不是有效的${header.filename}，` +
              (isVideo ? "请上传真实的 MP4 / MOV / WEBM 等视频" : "请上传真实的 PNG / JPG / WEBP / GIF 图片")
          );
        }
        await fs.promises.mkdir(UPLOAD_DIR, { recursive: true });
        const target = path.join(UPLOAD_DIR, `${randomBytes(16).toString("hex")}${suffix}`);
        await copyRange(temp, target, header.dataStart, dataEnd);
        saved.push(target);
      }
    } finally {
      fs.closeSync(fd);
    }
    if (!saved.length) throw new Error("没有收到素材");
    return { paths: saved };
  } finally {
    try {
      fs.unlinkSync(temp);
    } catch {
      /* 临时文件已删除 */
    }
  }
}
