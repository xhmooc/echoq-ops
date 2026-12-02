/**
 * 抖音创作者中心「作品管理」页解析。
 *
 * 页面是 React 单页应用，DOM 结构会随平台改版变化。这里把「HTML → 作品列表」
 * 拆成纯函数，既能被真实回读复用，也能用离线 fixture 单独验证。解析顺序：
 * 1. 页面内嵌 JSON（__INITIAL_STATE__ / RENDER_DATA / __NEXT_DATA__）；
 * 2. 带 item_id / aweme_id 的作品卡片 <a>；
 * 3. 按 id 出现位置切窗口兜底。
 *
 * 识别不到任何作品且页面也没有「暂无作品」提示时，明确返回 platform 失败，
 * 不把「结构改版」伪装成「空列表」。
 */

const COUNT_UNITS: Record<string, number> = {
  万: 10000,
  w: 10000,
  W: 10000,
  亿: 100000000,
  k: 1000,
  K: 1000,
  千: 1000,
};

const ID_PATTERN = /(?:item_id|itemId|aweme_id|awemeId)[\s=:"']{1,6}(\d{10,25})/g;

const EMPTY_PATTERN = /暂无作品|还没有发布|暂无内容|没有发布过作品|你还没有作品/;

export interface DouyinPublishedItem {
  remote_note_id: string;
  title: string;
  desc: string;
  cover: string;
  note_type: string;
  visibility: string;
  views: number | null;
  likes: number | null;
  comments: number | null;
  collects: number | null;
  shares: number | null;
  published_at: number;
  url: string;
  raw: Record<string, unknown>;
}

export interface DouyinParseResult {
  ok: boolean;
  items: DouyinPublishedItem[];
  kind?: "platform" | "empty";
  message: string;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function firstValue(record: Record<string, unknown>, keys: string[]): unknown {
  for (const key of keys) {
    const value = record[key];
    if (value !== undefined && value !== null && value !== "") return value;
  }
  return undefined;
}

/** 抖音页面里的 JSON 会把 `/` 转义成 `\/` 或 `\u002F`，统一还原。 */
function decodeText(value: string): string {
  return String(value || "")
    .replace(/\\u002F/gi, "/")
    .replace(/\\\//g, "/")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim();
}

/** 解析「12.3万」「4,567」「1.2w」这类展示值；无法识别时返回 null，绝不填 0。 */
export function parseCount(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return Number.isFinite(value) ? Math.trunc(value) : null;
  const text = String(value).trim().replace(/,/g, "").replace(/\+/g, "");
  if (!text) return null;
  const match = /^(\d+(?:\.\d+)?)\s*([万wW亿kK千]?)$/.exec(text);
  if (!match) {
    const digits = text.replace(/[^\d.]/g, "");
    if (!digits) return null;
    const number = Number.parseFloat(digits);
    return Number.isFinite(number) ? Math.trunc(number) : null;
  }
  const number = Number.parseFloat(match[1]);
  return Number.isFinite(number)
    ? Math.trunc(number * (COUNT_UNITS[match[2]] || 1))
    : null;
}

/** 秒级时间戳；兼容 13 位毫秒、数字字符串与「2024-05-01 09:30」文本。 */
export function toTimestamp(value: unknown): number {
  if (value === null || value === undefined || value === "") return 0;
  if (typeof value === "number") {
    const number = Math.trunc(value);
    return number > 10_000_000_000 ? Math.floor(number / 1000) : number;
  }
  const text = String(value).trim();
  if (/^\d+$/.test(text)) return toTimestamp(Number(text));
  const dateMatch = /(\d{4})[-年/](\d{1,2})[-月/](\d{1,2})日?(?:\s+(\d{1,2}):(\d{2}))?/.exec(text);
  if (!dateMatch) return 0;
  const date = new Date(
    Number(dateMatch[1]),
    Number(dateMatch[2]) - 1,
    Number(dateMatch[3]),
    Number(dateMatch[4] || 0),
    Number(dateMatch[5] || 0)
  );
  const stamp = Math.floor(date.getTime() / 1000);
  return Number.isFinite(stamp) ? stamp : 0;
}

function stripTags(html: string): string {
  return String(html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function firstFrom(text: string, patterns: RegExp[]): string {
  for (const pattern of patterns) {
    const match = pattern.exec(text);
    if (match && match[1]) {
      const value = decodeText(match[1]);
      if (value) return value;
    }
  }
  return "";
}

function idFromText(text: string): string {
  const match = /(?:item_id|itemId|aweme_id|awemeId)[\s=:"']{1,6}(\d{10,25})/.exec(text);
  return match ? match[1] : "";
}

function idFromObject(record: Record<string, unknown>): string {
  for (const key of ["aweme_id", "awemeId", "item_id", "itemId"]) {
    const value = String(record[key] ?? "").trim();
    if (/^\d{10,25}$/.test(value)) return value;
  }
  return "";
}

function urlFromValue(value: unknown): string {
  if (typeof value === "string") return decodeText(value);
  const record = asRecord(value);
  const list = record.url_list ?? record.urlList;
  if (Array.isArray(list) && list.length) return decodeText(String(list[0] || ""));
  const single = record.url ?? record.uri;
  return typeof single === "string" ? decodeText(single) : "";
}

function coverFrom(text: string): string {
  return firstFrom(text, [
    /<img[^>]+(?:src|data-src)="([^"]+)"/i,
    /"url_list"\s*:\s*\[\s*"((?:[^"\\]|\\.)+)"/i,
    /"cover"\s*:\s*"((?:[^"\\]|\\.)+)"/i,
    /background-image\s*:\s*url\(["']?([^"')]+)/i,
  ]);
}

function titleFrom(text: string): string {
  const raw = firstFrom(text, [
    /"desc"\s*:\s*"((?:[^"\\]|\\.)+)"/i,
    /<(?:[a-zA-Z0-9_-]+)[^>]*(?:class|data-e2e)="[^"]*(?:title|caption|desc)[^"]*"[^>]*>([^<]{1,500})</i,
    /(?:title|alt)="([^"]{2,500})"/i,
  ]);
  // 卡片里既有标题又有多行文案时，标题取第一行。
  return raw.split(/\r?\n/)[0].trim();
}

function visibilityFrom(text: string): string {
  const direct = firstFrom(text, [
    /"visibility"\s*:\s*"([^"]+)"/i,
    /"permission_text"\s*:\s*"([^"]+)"/i,
  ]);
  if (direct) return direct;
  const label = /仅自己可见|仅好友可见|好友可见|公开|审核中|私密/.exec(text);
  return label ? label[0] : "";
}

function metricFromJson(record: Record<string, unknown>, keys: string[]): number | null {
  for (const key of keys) {
    const value = record[key];
    if (value !== undefined && value !== null && value !== "") return parseCount(value);
  }
  return null;
}

function metricFromText(text: string, label: string): number | null {
  const pattern = new RegExp(`${label}\\s*[:：]?\\s*([\\d.,]+\\s*[万wW亿kK千]?)`);
  const match = pattern.exec(text);
  return match ? parseCount(match[1]) : null;
}

const METRIC_LABELS: Record<keyof Pick<DouyinPublishedItem, "views" | "likes" | "comments" | "collects" | "shares">, string> = {
  views: "播放|播放量|浏览量|观看",
  likes: "点赞|赞",
  comments: "评论",
  collects: "收藏",
  shares: "分享|转发",
};

function metricsFromText(text: string): Pick<
  DouyinPublishedItem,
  "views" | "likes" | "comments" | "collects" | "shares"
> {
  // 每个指标内部用「或」分支；外层再按字段逐个取第一个命中。
  const read = (labels: string): number | null => {
    for (const label of labels.split("|")) {
      const value = metricFromText(text, label);
      if (value !== null) return value;
    }
    return null;
  };
  return {
    views: read(METRIC_LABELS.views),
    likes: read(METRIC_LABELS.likes),
    comments: read(METRIC_LABELS.comments),
    collects: read(METRIC_LABELS.collects),
    shares: read(METRIC_LABELS.shares),
  };
}

function publishedAtFromText(text: string): number {
  const json = /"(?:create_time|createTime|publish_time|publishTime)"\s*:\s*"?(\d{10,13})"?/.exec(text);
  if (json) return toTimestamp(json[1]);
  const date = /(\d{4})[-年/](\d{1,2})[-月/](\d{1,2})日?(?:\s+(\d{1,2}):(\d{2}))?/.exec(text);
  return date ? toTimestamp(date[0]) : 0;
}

function buildItem(id: string, block: string, raw: Record<string, unknown> = {}): DouyinPublishedItem {
  const title = titleFrom(block);
  const metrics = metricsFromText(block);
  const noteType = /\/note\/|"images"\s*:\s*\[[^\]]*\S/.test(block) ? "image" : "video";
  return {
    remote_note_id: id,
    title: title.slice(0, 300),
    desc: title.slice(0, 5000),
    cover: coverFrom(block),
    note_type: noteType,
    visibility: visibilityFrom(block),
    views: metrics.views,
    likes: metrics.likes,
    comments: metrics.comments,
    collects: metrics.collects,
    shares: metrics.shares,
    published_at: publishedAtFromText(block),
    url:
      noteType === "image"
        ? `https://www.douyin.com/note/${id}`
        : `https://www.douyin.com/video/${id}`,
    raw: { id, ...raw },
  };
}

function itemFromJson(record: Record<string, unknown>): DouyinPublishedItem | null {
  const id = idFromObject(record);
  if (!id) return null;
  const stats = asRecord(record.statistics || record.stats);
  const desc = String(
    firstValue(record, ["desc", "title", "caption"]) ?? ""
  ).trim();
  const images = record.images;
  const noteType =
    (Array.isArray(images) && images.length > 0) ||
    String(firstValue(record, ["aweme_type", "awemeType"]) ?? "") === "68"
      ? "image"
      : "video";
  const shareUrl = decodeText(String(firstValue(record, ["share_url", "shareUrl"]) ?? ""));
  const video = asRecord(record.video);
  const cover =
    urlFromValue(firstValue(record, ["cover", "cover_url", "coverUrl", "dynamic_cover"])) ||
    urlFromValue(firstValue(video, ["cover", "dynamic_cover", "origin_cover"])) ||
    coverFrom(JSON.stringify(record.cover ?? record.video ?? ""));
  return {
    remote_note_id: id,
    title: desc.split(/\r?\n/)[0].slice(0, 300),
    desc: desc.slice(0, 5000),
    cover,
    note_type: noteType,
    visibility:
      String(firstValue(record, ["visibility", "permission_text"]) ?? "") ||
      (record.is_private === true ? "仅自己可见" : ""),
    views: metricFromJson({ ...record, ...stats }, ["play_count", "playCount", "view_count", "read_count"]),
    likes: metricFromJson({ ...record, ...stats }, ["digg_count", "diggCount", "like_count"]),
    comments: metricFromJson({ ...record, ...stats }, ["comment_count", "commentCount"]),
    collects: metricFromJson({ ...record, ...stats }, ["collect_count", "collectCount"]),
    shares: metricFromJson({ ...record, ...stats }, ["share_count", "shareCount", "forward_count"]),
    published_at: toTimestamp(firstValue(record, ["create_time", "createTime", "publish_time"])),
    url:
      shareUrl ||
      (noteType === "image"
        ? `https://www.douyin.com/note/${id}`
        : `https://www.douyin.com/video/${id}`),
    raw: { id, source: "json" },
  };
}

function collectJsonItems(node: unknown, depth: number, out: DouyinPublishedItem[]): void {
  if (depth > 12 || node === null || node === undefined) return;
  if (Array.isArray(node)) {
    for (const item of node) collectJsonItems(item, depth + 1, out);
    return;
  }
  if (typeof node !== "object") return;
  const record = node as Record<string, unknown>;
  const item = itemFromJson(record);
  if (item) out.push(item);
  for (const value of Object.values(record)) collectJsonItems(value, depth + 1, out);
}

function extractJsonPayloads(html: string): unknown[] {
  const payloads: unknown[] = [];
  const parse = (raw: string): void => {
    const text = raw.trim();
    if (!text) return;
    for (const candidate of [text, decodeURIComponent(text)]) {
      try {
        payloads.push(JSON.parse(candidate));
        return;
      } catch {
        /* 尝试下一种编码 */
      }
    }
  };
  for (const match of html.matchAll(/<script[^>]*type="application\/json"[^>]*>([\s\S]*?)<\/script>/gi)) {
    parse(match[1]);
  }
  for (const key of ["__INITIAL_STATE__", "__NEXT_DATA__", "__NUXT__"]) {
    const pattern = new RegExp(`window\\.${key}\\s*=\\s*(\\{[\\s\\S]*?\\})\\s*;`, "i");
    const match = pattern.exec(html);
    if (match) parse(match[1]);
  }
  return payloads;
}

function mergeItem(target: DouyinPublishedItem, source: DouyinPublishedItem): void {
  if (!target.title && source.title) target.title = source.title;
  if (source.desc.length > target.desc.length) target.desc = source.desc;
  if (!target.cover && source.cover) target.cover = source.cover;
  if (!target.visibility && source.visibility) target.visibility = source.visibility;
  if (!target.published_at && source.published_at) target.published_at = source.published_at;
  if (source.url && !target.url) target.url = source.url;
  for (const key of ["views", "likes", "comments", "collects", "shares"] as const) {
    if (target[key] === null && source[key] !== null) target[key] = source[key];
  }
}

/**
 * 把创作者中心作品列表接口返回的 JSON 归一化成作品列表。
 * 页面内嵌 JSON 与接口响应共用这套逻辑；没有可识别作品时返回空数组。
 */
export function parseAwemePayload(payload: unknown): DouyinPublishedItem[] {
  const found: DouyinPublishedItem[] = [];
  collectJsonItems(payload, 0, found);
  const map = new Map<string, DouyinPublishedItem>();
  for (const item of found) {
    if (!item.remote_note_id) continue;
    const existing = map.get(item.remote_note_id);
    if (existing) mergeItem(existing, item);
    else map.set(item.remote_note_id, item);
  }
  return Array.from(map.values()).sort((left, right) => right.published_at - left.published_at);
}

export function parsePublishedHtml(html: string): DouyinParseResult {
  const source = String(html || "");
  const items = new Map<string, DouyinPublishedItem>();
  const merge = (item: DouyinPublishedItem | null): void => {
    if (!item || !item.remote_note_id) return;
    const existing = items.get(item.remote_note_id);
    if (existing) mergeItem(existing, item);
    else items.set(item.remote_note_id, item);
  };

  // 1) 内嵌 JSON：字段最全，优先采用。
  for (const payload of extractJsonPayloads(source)) {
    const found: DouyinPublishedItem[] = [];
    collectJsonItems(payload, 0, found);
    found.forEach(merge);
  }

  // 2) 作品卡片 <a>：href 里带 item_id，卡片内有封面与文案。
  const anchor = /<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]{0,6000}?)<\/a>/gi;
  for (const match of source.matchAll(anchor)) {
    const id = idFromText(match[1]) || idFromText(match[2]);
    if (!id) continue;
    merge(buildItem(id, `${match[2]} ${match[1]}`));
  }

  // 3) 兜底：按 id 出现位置切窗口，覆盖非 <a> 结构或卡片外的统计信息。
  const positions = Array.from(source.matchAll(ID_PATTERN));
  for (let index = 0; index < positions.length; index += 1) {
    const match = positions[index];
    const id = match[1];
    // 锚点/JSON 已解析过的作品不再用窗口重算，避免把相邻卡片的指标串进来。
    if (items.has(id)) continue;
    const start = match.index || 0;
    const end =
      index + 1 < positions.length
        ? positions[index + 1].index
        : Math.min(source.length, start + 6000);
    const item = buildItem(id, source.slice(start, end));
    // 窗口兜底不能凭空造作品：至少要有一个可识别字段。
    if (
      item.title ||
      item.cover ||
      item.published_at ||
      item.views !== null ||
      item.likes !== null
    ) {
      merge(item);
    }
  }

  const list = Array.from(items.values()).sort(
    (left, right) => right.published_at - left.published_at
  );
  if (list.length) {
    return { ok: true, items: list, message: "成功" };
  }

  const text = stripTags(source);
  if (EMPTY_PATTERN.test(text)) {
    return { ok: true, items: [], kind: "empty", message: "抖音账号暂无已发布作品" };
  }
  return {
    ok: false,
    items: [],
    kind: "platform",
    message: "抖音作品列表结构无法识别，平台可能已改版（选择器失配）",
  };
}
