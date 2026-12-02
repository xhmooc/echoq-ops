/**
 * 视频元数据探测：项目只内置 ffmpeg（没有 ffprobe），用 `ffmpeg -i` 的
 * stderr 解析时长与分辨率。探测失败返回空对象，不阻断发布。
 */
import { spawnSync } from "node:child_process";
import { ffmpegPath } from "../render/ffmpeg";

export interface VideoMeta {
  duration_sec?: number;
  width?: number;
  height?: number;
}

export function probeVideo(file: string): VideoMeta {
  try {
    const result = spawnSync(ffmpegPath(), ["-hide_banner", "-i", file], {
      encoding: "utf8",
      timeout: 15_000,
      windowsHide: true,
    });
    const text = `${result.stderr || ""}\n${result.stdout || ""}`;
    const duration = text.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
    const size = text.match(/Video:[^\n]*?(\d{2,5})x(\d{2,5})/);
    const meta: VideoMeta = {};
    if (duration) {
      meta.duration_sec =
        Number(duration[1]) * 3600 + Number(duration[2]) * 60 + Number(duration[3]);
    }
    if (size) {
      meta.width = Number(size[1]);
      meta.height = Number(size[2]);
    }
    return meta;
  } catch {
    return {};
  }
}
