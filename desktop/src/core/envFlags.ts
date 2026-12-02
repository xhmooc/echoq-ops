/** 解析 "1/true/yes/on" 这类布尔环境变量；必须用数组 includes，不能用 in。 */
export function parseTruthyFlag(value: unknown): boolean {
  return ["1", "true", "yes", "on"].includes(String(value ?? "").trim().toLowerCase());
}
