/**
 * 批量生成草稿时的「同时配图」编排。
 *
 * 这里只做编排，渲染函数由调用方注入，便于在没有 Electron 的环境里测试
 * “不能出现成功但 0 图且无错误”这条不变量。
 *
 * 错误一律「人话化」：cards_error 只回可读原因 + 一句可操作建议，
 * 原始异常（含本机绝对路径）写日志，绝不透出到界面。
 */

import { log } from "../core/log";

export interface CardRenderOutput {
  images?: string[];
}

export interface CardOutcome {
  images: string[];
  cards_error: string;
  card_style: string;
}

export type CardErrorKind = "storage" | "permission" | "timeout" | "template" | "empty" | "unknown";

export interface CardErrorInfo {
  kind: CardErrorKind;
  /** 给用户看的一句话原因（不含路径、不含原始堆栈）。 */
  message: string;
  /** 一句可操作建议。 */
  hint: string;
  /** 未知错误给一个可回查的编号，方便用户反馈。 */
  ref: string;
}

/** 绝对路径（Windows 盘符 / UNC / POSIX 多级目录）统一替换成占位符。 */
export function stripPaths(text: string): string {
  return String(text || "")
    // Windows 盘符：C:\a\b / C:/a/b
    .replace(/[A-Za-z]:[\\/][^\s'"`，。；、）)】]*/g, "<路径>")
    // UNC：\\server\share\...
    .replace(/\\\\[^\s'"`，。；、）)】]+/g, "<路径>")
    // POSIX 多级目录：/home/u/app/data（保留前面的分隔符）
    .replace(/(^|[\s'"`(（])(\/(?:[^\s/'"`，。；、）)】]+\/)+[^\s/'"`，。；、）)】]*)/g, "$1<路径>");
}

/** 稳定错误编号：同样的原始错误总是得到同一个编号，便于用户回查日志。 */
function errorRef(text: string): string {
  let hash = 2166136261 >>> 0;
  for (const ch of text) {
    hash ^= ch.codePointAt(0) || 0;
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36).toUpperCase().padStart(6, "0").slice(0, 6);
}

/**
 * 把任意异常翻译成「分类 + 人话 + 建议」。
 * 分类顺序有讲究：文件系统错误码优先于泛化的「渲染」关键词，
 * 否则 ENOTDIR 会被误判成模板渲染失败。
 */
export function describeCardError(error: unknown): CardErrorInfo {
  const raw = error instanceof Error ? error.message : String(error ?? "");
  const code = String((error as { code?: unknown } | null)?.code || "");
  const text = `${code} ${raw}`;
  const ref = errorRef(text);

  // 磁盘 / 目录不可用（ENOTDIR、ENOENT、EROFS、EIO 等都属于「写不进去」）
  if (/ENOSPC|no space left|磁盘空间不足|disk full/i.test(text)) {
    return {
      kind: "storage",
      message: "写入配图文件失败：磁盘空间不足",
      hint: "请清理磁盘空间或更换数据目录后重试",
      ref,
    };
  }
  if (/EACCES|EPERM|permission denied|operation not permitted|无写入?权限/i.test(text)) {
    return {
      kind: "permission",
      message: "写入配图文件失败：没有写入权限",
      hint: "请检查应用数据目录的写入权限（必要时以管理员身份运行）后重试",
      ref,
    };
  }
  if (/ENOTDIR|ENOENT|EROFS|EIO|EMFILE|not a directory|no such file|read-only file system/i.test(text)) {
    return {
      kind: "storage",
      message: "写入配图文件失败，可能是磁盘空间不足或无写入权限",
      hint: "请重启应用以重建数据目录；仍失败请检查磁盘空间与目录权限",
      ref,
    };
  }
  // 超时
  if (/超时|timeout|timed out|ETIMEDOUT/i.test(text)) {
    return {
      kind: "timeout",
      message: "配图生成超时",
      hint: "请减少每页内容或稍后重试；反复超时可在设置里降低配图数量",
      ref,
    };
  }
  // 模板 / 渲染 / 截图环节
  if (/模板|样式|渲染|截图|捕获|template|render|capture|样式表未生效|标题超出安全区|图片为空/i.test(text)) {
    const detail = stripPaths(raw)
      .replace(/^图片渲染失败：/, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 48);
    return {
      kind: "template",
      message: detail ? `模板渲染失败：${detail}` : "模板渲染失败",
      hint: "请换一个模板重试；仍失败请重启应用后再试",
      ref,
    };
  }
  return {
    kind: "unknown",
    message: `配图失败，请稍后重试（错误编号 ${ref}）`,
    hint: "若持续失败，请把错误编号反馈给技术支持",
    ref,
  };
}

/**
 * 给一篇草稿出图。
 *
 * - 渲染抛错 → cards_error（人话，原始异常进日志）
 * - 渲染返回但没有图片 → 也视为失败（这就是 B2 的静默缺陷，必须显式报错）
 */
export async function renderCardsForDraft(
  draftId: number,
  style: string,
  render: (draftId: number, style: string) => Promise<CardRenderOutput>
): Promise<CardOutcome> {
  try {
    const result = await render(draftId, style);
    const images = (result.images || []).filter(Boolean);
    if (!images.length) {
      const info: CardErrorInfo = {
        kind: "empty",
        message: `配图引擎没有产出图片（模板 ${style}）`,
        hint: "草稿已保存，可在创作台手动配图或换一个模板重试",
        ref: errorRef(`empty:${style}`),
      };
      log.warn(
        `[cards] 配图 0 图 draft=${draftId} style=${style} ref=${info.ref}`
      );
      return {
        images: [],
        card_style: style,
        cards_error: `${info.message}；${info.hint}`,
      };
    }
    return { images, cards_error: "", card_style: style };
  } catch (error) {
    const info = describeCardError(error);
    const raw = error instanceof Error ? `${error.message}\n${error.stack || ""}` : String(error);
    // 原始异常只进日志：保留本机路径与堆栈，供诊断；界面只拿 info。
    log.warn(`[cards] 配图失败 draft=${draftId} style=${style} kind=${info.kind} ref=${info.ref}`);
    log.warn(`[cards] 原始异常：${raw}`);
    return {
      images: [],
      card_style: style,
      cards_error: `${info.message}；${info.hint}（草稿已保存，可稍后重试）`,
    };
  }
}
