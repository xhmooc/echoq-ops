/**
 * 公众号发表能力判断与平台错误码翻译。
 *
 * 公众号后台没有稳定、公开的「我能不能发表」查询接口：
 *
 * - 账号类型（订阅号 / 服务号 / 未认证个人号）和认证状态只能从后台首页 HTML 推断；
 * - 推断不到时明确返回 null（未知），再由真正调用发表接口时的错误码纠正。
 *
 * 这里只做纯解析，不发请求，便于单元测试。
 */

export type WechatAccountType = "subscription" | "service" | "unknown";

export interface WechatCapability {
  account_type: WechatAccountType;
  /** true 已认证 / false 未认证 / null 无法判断 */
  verified: boolean | null;
  /** 单日可发表次数上限；null 表示无法判断 */
  publish_limit_per_day: number | null;
  /** 是否允许「发表」而非仅存草稿；null 表示无法判断 */
  mass_send: boolean | null;
  detail: string;
}

const UNKNOWN_CAPABILITY: WechatCapability = {
  account_type: "unknown",
  verified: null,
  publish_limit_per_day: null,
  mass_send: null,
  detail: "后台首页未返回账号类型/认证信息，能力未知；以发表接口的实际返回为准",
};

function firstMatch(html: string, patterns: RegExp[]): string {
  for (const pattern of patterns) {
    const match = pattern.exec(html || "");
    if (match && match[1] !== undefined) return String(match[1]).trim();
  }
  return "";
}

/**
 * 从后台首页 HTML 推断账号能力。
 *
 * 观察到的字段（不同版本可能缺省）：
 * - `"account_type": 1|2`：1 订阅号、2 服务号；
 * - `"type": "subscription" | "service"`；
 * - `"verify_status"` / `is_verify`：认证状态。
 */
export function detectCapability(html: string): WechatCapability {
  const text = String(html || "").slice(0, 200000);
  if (!text) return { ...UNKNOWN_CAPABILITY };

  const rawType = firstMatch(text, [
    /"account_type"\s*:\s*"?(\d+)"?/,
    /account_type\s*[:=]\s*"?(\d+)"?/,
    /"type"\s*:\s*"(subscription|service)"/i,
  ]);
  let accountType: WechatAccountType = "unknown";
  if (rawType === "1" || /^subscription$/i.test(rawType)) accountType = "subscription";
  if (rawType === "2" || /^service$/i.test(rawType)) accountType = "service";
  // 「账号详情」页用中文标签：账号类型：订阅号 / 服务号（平台历史上用「帐号」写法）
  if (accountType === "unknown") {
    const label = firstMatch(text, [
      /[账帐]号类型[^<]{0,16}?(订阅号|服务号)/,
      /(订阅号|服务号)[^<]{0,8}([账帐]号类型|类型)/,
    ]);
    if (label === "订阅号") accountType = "subscription";
    if (label === "服务号") accountType = "service";
  }

  const rawVerify = firstMatch(text, [
    /"verify_status"\s*:\s*"?(-?\d+)"?/,
    /"is_verify"\s*:\s*"?(\d+)"?/,
    /"verified"\s*:\s*(true|false)/i,
    /"is_verified"\s*:\s*(true|false)/i,
  ]);
  let verified: boolean | null = null;
  if (/^(1|true)$/i.test(rawVerify)) verified = true;
  if (/^(0|false)$/i.test(rawVerify)) verified = false;
  // verify_status 常见取值：0 未认证、1/2 已认证；负值表示异常
  const verifyNumber = Number(rawVerify);
  if (Number.isFinite(verifyNumber) && verifyNumber !== 0 && !/^(true|false)$/i.test(rawVerify)) {
    verified = verifyNumber > 0;
  }
  // 页面文字兜底：先判「未认证」类信号（未认证账号只显示「申请微信认证」按钮），
  // 再判明确的已认证状态；「你已认证 0 次」这类次数文案不能被当成已认证。
  if (verified === null) {
    const plain = text.replace(/<[^>]+>/g, " ");
    if (/申请微信认证|去认证|未认证|尚未认证|认证状态[：:]\s*未认证/.test(plain)) {
      verified = false;
    } else if (/已通过微信认证|微信认证(状态)?[：:]\s*已认证|认证状态[：:]\s*已认证/.test(plain)) {
      verified = true;
    }
  }

  if (accountType === "unknown" && verified === null) return { ...UNKNOWN_CAPABILITY };

  // 「未认证」「未实名」都不等于「不能发表」：后台仍有真实「发表」入口，
  // 只是提交时可能触发微信验证/资料补全拦截。这里只给参考次数，不做硬拦截。
  let publishLimit: number | null = null;
  let massSend: boolean | null = null;
  if (verified !== null) {
    massSend = true;
    publishLimit = accountType === "service" ? 0 : 1;
  }

  const typeText =
    accountType === "subscription" ? "订阅号" : accountType === "service" ? "服务号" : "账号类型未知";
  const verifyText = verified === true ? "已认证" : verified === false ? "未认证" : "认证状态未知";
  const limitText =
    publishLimit === null
      ? "每日次数未知"
      : accountType === "service"
        ? "服务号每月 4 次（每日上限不适用）"
        : `每日 ${publishLimit} 次`;
  return {
    account_type: accountType,
    verified,
    publish_limit_per_day: publishLimit,
    mass_send: massSend,
    detail: `${typeText}、${verifyText}；${limitText}`,
  };
}

export interface ExplainedError {
  kind: "auth" | "rate" | "content" | "platform" | "network";
  message: string;
  /** 平台原始 ret，便于排障 */
  ret: number;
  raw: string;
}

/** 平台错误码 → 用户能看懂的中文。未收录的错误码保留原文并带上编号。 */
export function explainError(ret: number, errmsg: string): ExplainedError {
  const raw = String(errmsg || "").trim();
  const code = Number(ret);
  const detail = raw || `ret=${code}`;

  if ([-6, 40001, 200003, 41001].includes(code) || /登录|invalid session|session.*expired/i.test(raw)) {
    return { kind: "auth", message: "公众号登录态已失效，请重新扫码登录", ret: code, raw: detail };
  }
  if ([200013, 45009, 45047].includes(code) || /频繁|频率|次数|限流/.test(raw)) {
    return {
      kind: "rate",
      message: `公众号发表次数受限：${raw || "今日/本月发表次数可能已用尽，请稍后再试"}`,
      ret: code,
      raw: detail,
    };
  }
  if ([48001, 50002].includes(code) || /unauthorized|api unauthorized|未授权|没有权限/i.test(raw)) {
    return {
      kind: "platform",
      message: "当前公众号没有「发表」接口权限（常见原因：账号未认证、未开通发表接口、或被平台限制）；可在公众号后台手动发表，或完成认证后重试",
      ret: code,
      raw: detail,
    };
  }
  if ([45028, 45029, 45030].includes(code) || /违规|敏感|审核|封禁/.test(raw)) {
    return {
      kind: "content",
      message: `公众号拒绝发表：${raw || "内容触发平台审核或账号被处罚，请到后台查看具体原因"}`,
      ret: code,
      raw: detail,
    };
  }
  if ([200002, 200001].includes(code) || /管理员|admin|确认|授权/.test(raw)) {
    return {
      kind: "platform",
      message: `需要公众号管理员确认：${raw || "请让管理员在公众号后台完成操作后重试"}`,
      ret: code,
      raw: detail,
    };
  }
  if (/标题|封面|正文|图片/.test(raw)) {
    return { kind: "content", message: `公众号拒绝了内容：${raw}`, ret: code, raw: detail };
  }
  return {
    kind: "platform",
    message: `公众号接口返回错误（ret=${code}）：${raw || "平台未给出原因"}。可到公众号后台确认草稿状态后重试`,
    ret: code,
    raw: detail,
  };
}
