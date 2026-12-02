/**
 * 发布失败现场：截图 + DOM 快照写入 EVIDENCE_DIR，诊断接口按 URL 读取。
 *
 * 浏览器类平台（抖音、视频号）直接抓 BrowserWindow；纯 API 类平台
 * （公众号、小红书、B 站）没有可截图的窗口，退化为响应/错误文本快照。
 */
import fs from "node:fs";
import path from "node:path";
import type { BrowserWindow } from "electron";
import { EVIDENCE_DIR, now } from "../core/config";
import { log } from "../core/log";

export interface EvidenceFile {
  name: string;
  url: string;
  bytes: number;
}

export interface EvidenceRef {
  id: string;
  captured_at: number;
  note: string;
  files: EvidenceFile[];
}

export interface EvidenceMeta {
  platform: string;
  accountId?: number;
  jobId?: number;
  error: string;
}

function newId(meta: EvidenceMeta): string {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const account = meta.accountId ? `acct${meta.accountId}-` : "";
  const job = meta.jobId ? `job${meta.jobId}-` : "";
  return `${stamp}-${meta.platform}-${account}${job}`.replace(/-+$/, "");
}

function writeFile(dir: string, id: string, name: string, data: Buffer | string): EvidenceFile | null {
  try {
    const target = path.join(dir, name);
    fs.writeFileSync(target, data);
    return {
      name,
      url: `/evidence/${id}/${name}`,
      bytes: fs.statSync(target).size,
    };
  } catch (error) {
    log.warn(`写入发布现场文件失败 ${name}: ${String(error)}`);
    return null;
  }
}

function writeMeta(dir: string, meta: EvidenceMeta): void {
  try {
    fs.writeFileSync(
      path.join(dir, "meta.json"),
      JSON.stringify({ ...meta, captured_at: now() }, null, 2),
      "utf8"
    );
  } catch (error) {
    log.warn(`写入发布现场 meta 失败: ${String(error)}`);
  }
}

/** 抓浏览器窗口的截图与 DOM。窗口已销毁时返回 null，不抛错。 */
export async function captureWindowEvidence(
  win: BrowserWindow | null,
  meta: EvidenceMeta
): Promise<EvidenceRef | null> {
  if (!win || win.isDestroyed()) return null;
  const id = newId(meta);
  const dir = path.join(EVIDENCE_DIR, id);
  try {
    fs.mkdirSync(dir, { recursive: true });
  } catch (error) {
    log.warn(`创建发布现场目录失败: ${String(error)}`);
    return null;
  }
  const files: EvidenceFile[] = [];
  try {
    const image = await win.webContents.capturePage();
    const png = image.toPNG();
    if (png.length) {
      const saved = writeFile(dir, id, "screenshot.png", png);
      if (saved) files.push(saved);
    }
  } catch (error) {
    log.warn(`发布失败截图失败: ${String(error)}`);
  }
  try {
    const html = await win.webContents.executeJavaScript(
      "document.documentElement ? document.documentElement.outerHTML : ''"
    );
    if (typeof html === "string" && html) {
      const saved = writeFile(dir, id, "dom.html", html.slice(0, 2_000_000));
      if (saved) files.push(saved);
    }
  } catch (error) {
    log.warn(`发布失败 DOM 快照失败: ${String(error)}`);
  }
  writeMeta(dir, meta);
  return { id, captured_at: now(), note: meta.error, files };
}

/** 纯 API 平台：把错误上下文/响应文本落盘，作为可追溯现场。 */
export function captureTextEvidence(
  meta: EvidenceMeta,
  payload: unknown,
  name = "response.txt"
): EvidenceRef | null {
  const id = newId(meta);
  const dir = path.join(EVIDENCE_DIR, id);
  try {
    fs.mkdirSync(dir, { recursive: true });
  } catch (error) {
    log.warn(`创建发布现场目录失败: ${String(error)}`);
    return null;
  }
  const text =
    typeof payload === "string" ? payload : JSON.stringify(payload, null, 2);
  const saved = writeFile(dir, id, name, text);
  writeMeta(dir, meta);
  return {
    id,
    captured_at: now(),
    note: meta.error,
    files: saved ? [saved] : [],
  };
}
