/**
 * 平台注册表（Node 版）：与 Python 的 ops/platforms 保持一致。
 *
 * 只放声明式元数据与通用校验，具体发布/回读能力见 platforms 目录。
 * 前端「平台」页与草稿规格提示都读这里，保证两家返回结构一致。
 */
import fs from "node:fs";
import path from "node:path";

export interface ContentSpec {
  key: string;
  label: string;
  media_type: string;
  title_max: number;
  desc_max: number;
  min_images: number;
  max_images: number;
  requires_media: boolean;
  topics: string;
  notes: string;
  /** 单个视频的上限；与上传接口 128MB 上限保持一致。 */
  max_bytes?: number;
  max_duration_sec?: number;
  /** 视频宽高比（width / height）允许区间。 */
  min_aspect?: number;
  max_aspect?: number;
}

export interface VisibilityOption {
  value: number;
  label: string;
  note: string;
}

export interface PlatformMeta {
  key: string;
  name: string;
  short: string;
  status: "ready" | "planned";
  color: string;
  login_hint: string;
  docs: string;
  topic_style: string;
  default_content_type: string;
  content_types: ContentSpec[];
  visibility_options: VisibilityOption[];
  /** 平台自定义的发布动作（如公众号的存草稿/直接发表）。 */
  publish_actions?: Array<{ value: string; label: string; note: string }>;
  default_daily_limit: number;
  default_min_interval_sec: number;
  features: Record<string, boolean>;
  comments_mode: "read" | "probe" | "none";
  data_sources: string[];
}

export const DEFAULT_PLATFORM = "xiaohongshu";

const PLATFORMS: Record<string, PlatformMeta> = {
  xiaohongshu: {
    key: "xiaohongshu",
    name: "小红书",
    short: "小红书",
    status: "ready",
    color: "#ff2442",
    login_hint: "粘贴浏览器里的完整 Cookie，或用小红书 App 扫码",
    docs: "小红书创作服务平台",
    topic_style: "hashtag",
    default_content_type: "image_text",
    content_types: [
      {
        key: "image_text",
        label: "图文笔记",
        media_type: "image",
        title_max: 20,
        desc_max: 1000,
        min_images: 1,
        max_images: 18,
        requires_media: true,
        topics: "hashtag",
        notes: "1-18 张竖图，标题 20 字以内，正文 1000 字以内；话题用 # 形式。",
      },
      {
        key: "video",
        label: "视频笔记",
        media_type: "video",
        title_max: 20,
        desc_max: 1000,
        min_images: 1,
        max_images: 1,
        requires_media: true,
        topics: "hashtag",
        notes: "1 个视频文件，标题 20 字以内，正文 1000 字以内。",
      },
    ],
    visibility_options: [
      { value: 0, label: "公开", note: "所有用户可见" },
      { value: 1, label: "仅自己可见", note: "用于演练，不打扰读者" },
    ],
    default_daily_limit: 3,
    default_min_interval_sec: 2700,
    features: {
      login_cookie: true,
      login_qr: true,
      publish: true,
      fetch_published: true,
      fetch_comments: true,
      schedule: true,
    },
    comments_mode: "read",
    data_sources: [
      "阅读（小眼睛）、点赞、评论、收藏：发布后从创作平台作品列表同步。",
      "可见范围：平台作品列表返回的权限字段；本地发布记录作为兜底。",
      "原帖链接：由远端笔记 ID 拼接，可直接跳转。",
    ],
  },
  wechat_mp: {
    key: "wechat_mp",
    name: "微信公众号",
    short: "公众号",
    status: "ready",
    color: "#07c160",
    login_hint: "公众号管理员用微信扫码登录公众平台",
    docs: "微信公众平台 · 图文消息 / 图片消息（可存草稿或直接发表，取决于账号认证状态）",
    topic_style: "topic",
    default_content_type: "long_article",
    content_types: [
      {
        key: "long_article",
        label: "公众号长文",
        media_type: "image",
        title_max: 64,
        desc_max: 20000,
        min_images: 1,
        max_images: 1,
        requires_media: true,
        topics: "topic",
        notes:
          "标题 ≤64 字，正文 ≤2 万字，必须 1 张封面图（jpg/png，≤10MB）；可保存草稿，也可直接发表（需账号已认证且当日额度未用尽）。",
      },
      {
        key: "image_message",
        label: "微信贴图",
        media_type: "image",
        title_max: 64,
        desc_max: 1000,
        min_images: 1,
        max_images: 9,
        requires_media: true,
        topics: "topic",
        notes:
          "图片消息（贴图）：1-9 张 jpg/png 原图（单张 ≤10MB），标题 ≤64 字，短文案 ≤1000 字；图片按原比例竖排。可保存草稿或直接发表。",
      },
    ],
    visibility_options: [
      { value: 1, label: "保存草稿", note: "只进草稿箱，不推送、不占发表额度" },
      { value: 2, label: "直接发表", note: "提交后即时对读者可见；失败或结果未知时不会自动重试" },
    ],
    publish_actions: [
      { value: "draft", label: "保存草稿", note: "只进草稿箱，不占发表额度" },
      { value: "publish", label: "直接发送", note: "调用发表接口，成功后读者立即可见" },
    ],
    default_daily_limit: 1,
    default_min_interval_sec: 0,
    features: {
      login_cookie: false,
      login_qr: true,
      publish: true,
      // 平台具备「直接发表」能力，但能否用取决于账号是否认证；
      // 账号级真实能力见 accounts.publish_capability（由 health-check 探测写入）。
      mass_send: true,
      fetch_published: true,
      schedule: true,
    },
    comments_mode: "probe",
    data_sources: [
      "阅读数、点赞、在看：公众号后台「已发表」列表，平台未返回时留空。",
      "评论数：列表接口通常不返回，留空而不是写 0。",
      "原文链接：平台返回的文章链接。",
    ],
  },
  douyin: {
    key: "douyin",
    name: "抖音",
    short: "抖音",
    status: "ready",
    color: "#161823",
    login_hint: "用抖音 App 扫描创作者中心二维码登录",
    docs: "抖音创作者中心 · 作品发布",
    topic_style: "hashtag",
    default_content_type: "video",
    content_types: [
      {
        key: "video",
        label: "抖音视频",
        media_type: "video",
        title_max: 55,
        desc_max: 1000,
        min_images: 1,
        max_images: 1,
        requires_media: true,
        topics: "hashtag",
        notes:
          "1 个视频（应用内上传上限 128MB、≤15 分钟，9:16~16:9），文案（含标题）≤1000 字，标题建议 ≤55 字。",
        max_bytes: 128 * 1024 * 1024,
        max_duration_sec: 15 * 60,
        min_aspect: 9 / 16,
        max_aspect: 16 / 9,
      },
      {
        key: "image_text",
        label: "抖音图文",
        media_type: "image",
        title_max: 55,
        desc_max: 1000,
        min_images: 2,
        max_images: 35,
        requires_media: true,
        topics: "hashtag",
        notes: "2-35 张图片，文案（含标题）≤1000 字。",
      },
    ],
    visibility_options: [
      { value: 0, label: "公开", note: "所有人可见" },
      { value: 1, label: "仅自己可见", note: "先发给自己检查" },
      { value: 2, label: "好友可见", note: "仅互关好友可见" },
    ],
    default_daily_limit: 3,
    default_min_interval_sec: 1800,
    features: {
      login_cookie: false,
      login_qr: true,
      publish: true,
      // 作品管理页已支持真实回读（浏览器会话 + 页面解析）。
      fetch_published: true,
      schedule: true,
    },
    comments_mode: "none",
    data_sources: [
      "播放量、点赞、评论、分享：创作者中心作品管理页（列表接口优先，DOM 解析兜底）。",
      "可见范围、发布时间、封面、作品链接：作品管理页返回的卡片信息。",
      "平台未返回的指标留空，不写 0。",
    ],
  },
  wechat_channels: {
    key: "wechat_channels",
    name: "微信视频号",
    short: "视频号",
    status: "ready",
    color: "#fa9d3b",
    login_hint: "用微信扫码登录视频号助手（channels.weixin.qq.com）",
    docs: "微信视频号助手 · 发表视频（浏览器自动化）",
    topic_style: "hashtag",
    default_content_type: "video",
    content_types: [
      {
        key: "video",
        label: "视频号视频",
        media_type: "video",
        title_max: 30,
        desc_max: 1000,
        min_images: 1,
        max_images: 1,
        requires_media: true,
        topics: "hashtag",
        notes:
          "1 个视频文件（mp4/mov，建议 ≤1GB、时长 ≤30 分钟），描述 ≤1000 字，标题 ≤30 字；话题用 # 形式，发布在视频号助手中自动完成。",
      },
    ],
    visibility_options: [
      { value: 0, label: "公开", note: "所有人可见" },
      { value: 1, label: "仅自己可见", note: "用于演练，不打扰读者" },
    ],
    default_daily_limit: 3,
    default_min_interval_sec: 1800,
    features: {
      login_cookie: false,
      login_qr: true,
      publish: true,
      fetch_published: false,
      fetch_comments: false,
      schedule: true,
    },
    comments_mode: "none",
    data_sources: [
      "发布结果：视频号助手「动态」列表里能看到该条即视为发布成功。",
      "阅读/点赞等数据暂不自动同步，需在视频号助手中查看。",
    ],
  },
  bilibili: {
    key: "bilibili",
    name: "哔哩哔哩",
    short: "B站",
    status: "ready",
    color: "#00a1d6",
    login_hint: "用哔哩哔哩 App 扫码登录创作中心",
    docs: "哔哩哔哩创作中心 · 视频投稿 / 图文动态",
    topic_style: "hashtag",
    default_content_type: "video",
    content_types: [
      {
        key: "video",
        label: "B站视频",
        media_type: "video",
        title_max: 80,
        desc_max: 2000,
        min_images: 1,
        max_images: 1,
        requires_media: true,
        topics: "hashtag",
        notes:
          "1 个视频文件，标题 ≤80 字，简介 ≤2000 字；分区默认「生活」，发布后可在创作中心修改。",
      },
      {
        key: "image_text",
        label: "B站图文动态",
        media_type: "image",
        title_max: 80,
        desc_max: 2000,
        min_images: 1,
        max_images: 9,
        requires_media: true,
        topics: "hashtag",
        notes: "1-9 张图片，动态正文 ≤2000 字，标题作为正文首行标题。",
      },
    ],
    visibility_options: [
      { value: 0, label: "公开", note: "所有人可见" },
      { value: 1, label: "仅自己可见", note: "用于演练，不打扰读者" },
    ],
    default_daily_limit: 3,
    default_min_interval_sec: 1800,
    features: {
      login_cookie: false,
      login_qr: true,
      publish: true,
      fetch_published: false,
      fetch_comments: false,
      schedule: true,
    },
    comments_mode: "none",
    data_sources: [
      "投稿结果：稿件进入审核即视为提交成功，审核通过后可在创作中心查看数据。",
      "播放/点赞等数据暂不自动同步。",
    ],
  },
};

/* 0.4.0 预览能力：视频号 / B站 / 微信贴图在 0.3.x 稳定线不对外暴露。
   仍可按 key 走发布/渲染管线（兼容存量数据），只是不出现在平台列表与选择入口。
   版本号到 0.4.0 自动放开，无需改代码。 */
const PREVIEW_PLATFORMS = new Set(["wechat_channels", "bilibili"]);
const PREVIEW_CONTENT_TYPES = new Set(["image_message"]);

/* 版本号统一从 package.json 动态读取（dist/core/../../package.json），
   不依赖 electron 的 app.getVersion()，dev 与打包内布局一致。 */
function appVersion(): string {
  try {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(__dirname, "..", "..", "package.json"), "utf8")
    ) as { version?: string };
    return String(pkg.version || "");
  } catch {
    return "";
  }
}

function previewEnabled(): boolean {
  const [major = "0", minor = "0"] = appVersion().split(".");
  return Number(major) > 0 || Number(minor) >= 4;
}

const ORDER = [
  "xiaohongshu",
  "wechat_mp",
  "douyin",
  "wechat_channels",
  "bilibili",
];

export function normalizePlatform(key: unknown): string {
  const value = String(key ?? "").trim();
  if (!value) return DEFAULT_PLATFORM;
  if (!PLATFORMS[value]) {
    throw new Error(`未知平台：${value}（可选：${ORDER.join("、")}）`);
  }
  return value;
}

export function platformMeta(key: unknown): PlatformMeta {
  return PLATFORMS[normalizePlatform(key)];
}

export function platformLabel(key: unknown): string {
  const value = String(key ?? DEFAULT_PLATFORM);
  return PLATFORMS[value]?.name || value;
}

/** 只有真正实现作品回读的平台才允许进入同步流程。 */
export function supportsPublishedSync(key: unknown): boolean {
  const value = String(key ?? DEFAULT_PLATFORM);
  return value === "wechat_mp" || value === "xiaohongshu" || value === "douyin";
}

export function isPlatformReady(key: unknown): boolean {
  return PLATFORMS[String(key ?? DEFAULT_PLATFORM)]?.status === "ready";
}

export function specOf(platform: unknown, contentType = ""): ContentSpec {
  const meta = platformMeta(platform);
  const target = contentType || meta.default_content_type;
  return meta.content_types.find((item) => item.key === target) || meta.content_types[0];
}

export function specForMedia(platform: unknown, mediaType = ""): ContentSpec {
  const meta = platformMeta(platform);
  return meta.content_types.find((item) => item.media_type === mediaType) || specOf(platform);
}

export function describePlatform(key: string): Record<string, unknown> {
  const meta = PLATFORMS[key];
  return {
    key: meta.key,
    name: meta.name,
    short: meta.short,
    status: meta.status,
    status_text: meta.status === "ready" ? "已接入" : "接入位已预留",
    ready: meta.status === "ready",
    color: meta.color,
    login_hint: meta.login_hint,
    docs: meta.docs,
    topic_style: meta.topic_style,
    default_content_type: meta.default_content_type,
    content_types: meta.content_types.filter(
      (item) => previewEnabled() || !PREVIEW_CONTENT_TYPES.has(item.key)
    ),
    visibility_options: meta.visibility_options,
    publish_actions: meta.publish_actions || [],
    limits: {
      daily_limit: meta.default_daily_limit,
      min_interval_sec: meta.default_min_interval_sec,
    },
    features: meta.features,
    data_sources: meta.data_sources,
  };
}

export function listPlatforms(): Record<string, unknown>[] {
  return ORDER.filter((key) => previewEnabled() || !PREVIEW_PLATFORMS.has(key)).map(describePlatform);
}

export function validateDraft(
  platform: unknown,
  payload: {
    title?: string;
    desc?: string;
    images?: unknown[];
    media_type?: string;
    /** 可选媒体元数据：有值时做时长 / 宽高比 / 大小校验。 */
    size_bytes?: number;
    duration_sec?: number;
    width?: number;
    height?: number;
  },
  contentType = ""
): string[] {
  const meta = platformMeta(platform);
  const spec = contentType ? specOf(platform, contentType) : specForMedia(platform, payload.media_type || "");
  const title = String(payload.title || "").trim();
  const titleChars = Array.from(title).length; // emoji / 代理对算 1 个字，与保存校验一致
  const desc = String(payload.desc || "").trim();
  const images = Array.isArray(payload.images) ? payload.images : [];
  const problems: string[] = [];
  const noisy = (text: string) => text.includes("个素材，当前");
  if (!title) problems.push("标题不能为空");
  else if (titleChars > spec.title_max) problems.push(`标题最多 ${spec.title_max} 字，当前 ${titleChars} 字`);
  if (!desc) problems.push("正文不能为空");
  else if (desc.length > spec.desc_max) problems.push(`正文最多 ${spec.desc_max} 字，当前 ${desc.length} 字`);
  if (spec.requires_media && !images.length) problems.push(`${spec.label}需要至少 ${Math.max(1, spec.min_images)} 个素材`);
  if (images.length && images.length < spec.min_images) problems.push(`${spec.label}至少需要 ${spec.min_images} 个素材`);
  if (spec.max_images && images.length > spec.max_images) problems.push(`${spec.label}最多 ${spec.max_images} 个素材，当前 ${images.length} 个`);
  const size = Number(payload.size_bytes || 0);
  if (spec.max_bytes && size > 0 && size > spec.max_bytes) {
    problems.push(
      `${spec.label}文件最大 ${(spec.max_bytes / 1024 / 1024).toFixed(0)}MB，当前 ${(size / 1024 / 1024).toFixed(1)}MB`
    );
  }
  const duration = Number(payload.duration_sec || 0);
  if (spec.max_duration_sec && duration > 0 && duration > spec.max_duration_sec) {
    problems.push(
      `${spec.label}时长最长 ${Math.round(spec.max_duration_sec / 60)} 分钟，当前 ${(duration / 60).toFixed(1)} 分钟`
    );
  }
  const width = Number(payload.width || 0);
  const height = Number(payload.height || 0);
  if (width > 0 && height > 0) {
    const aspect = width / height;
    if ((spec.min_aspect && aspect < spec.min_aspect - 1e-6) ||
        (spec.max_aspect && aspect > spec.max_aspect + 1e-6)) {
      problems.push(
        `${spec.label}宽高比需在 ${(spec.min_aspect || 0).toFixed(2)}~${(spec.max_aspect || 0).toFixed(2)} 之间，当前 ${aspect.toFixed(2)}`
      );
    }
  }
  // 公众号长文允许跨平台留下的多余图片进正文，不算封面错误。
  if (meta.key === "wechat_mp" && spec.key === "long_article") {
    return problems.filter((item) => !noisy(item));
  }
  return problems;
}
