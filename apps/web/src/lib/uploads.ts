import { UPLOAD_MAX_BYTES } from "@teamsync/shared";

/** 与服务端白名单保持一致：扩展名 + 20 MB 上限（ADR-008）。 */
export const UPLOAD_ACCEPT = ".pdf,.docx,.xlsx,.pptx,.png,.jpg,.jpeg,.gif,.webp,.txt,.md,.csv";
export const UPLOAD_MAX_MB = UPLOAD_MAX_BYTES / (1024 * 1024);
export const UPLOAD_FORMATS_TEXT = "PDF、Word/Excel/PPT（新格式）、图片与文本";

const ACCEPTED_EXTENSIONS = new Set(UPLOAD_ACCEPT.split(","));

export function fileExtension(name: string) {
  const dot = name.lastIndexOf(".");
  return dot >= 0 ? name.slice(dot).toLowerCase() : "";
}

/**
 * RESOURCE-2：上传前的即时校验（扩展名/大小）。
 * 不能替代服务端校验——类型魔数、配额与路径仍由服务端判定。
 */
export function validateUploadFile(file: File): string | null {
  if (file.size > UPLOAD_MAX_BYTES) return `单个文件不能超过 ${UPLOAD_MAX_MB} MB`;
  if (!ACCEPTED_EXTENSIONS.has(fileExtension(file.name))) {
    return `不支持该文件类型，仅支持 ${UPLOAD_FORMATS_TEXT}`;
  }
  return null;
}
