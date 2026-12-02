/** 上传大小上限的单一来源，避免平台声明与上传接口各说各话。 */
export const MAX_UPLOAD_BYTES = 128 * 1024 * 1024;

export function isWithinUploadLimit(size: number): boolean {
  return Number.isFinite(size) && size >= 0 && size <= MAX_UPLOAD_BYTES;
}
