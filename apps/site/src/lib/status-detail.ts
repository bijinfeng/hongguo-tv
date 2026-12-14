export interface StepDetailInput {
  id: string;
  httpStatus?: number | null;
  errorCode?: string | null;
  detail?: string | null;
}

export interface MediaDetail {
  codec: string;
  quality: string;
  length: number;
  bytes: number;
}

const CATEGORY_LABELS: Record<string, string> = {
  TIMEOUT: '超时',
  TRANSPORT: '传输错误',
  EMPTY: '空响应',
  INVALID_TYPE: '类型不符',
  UNSUPPORTED_MEDIA: '媒体不支持',
  MANIFEST_INVALID: '清单格式错误',
  HTTP: 'HTTP 状态错误',
  HTTP_STATUS: 'HTTP 状态错误',
};

function categoryKey(code: string): string {
  const suffix = code.split('_').slice(-2).join('_');
  if (CATEGORY_LABELS[code]) return code;
  if (CATEGORY_LABELS[suffix]) return suffix;
  const last = code.split('_').at(-1) ?? code;
  return CATEGORY_LABELS[last] ? last : '';
}

/** Turn the safe error code into the same category vocabulary used by the service. */
export function failureCategory(code: string | null | undefined): string | null {
  if (!code) return null;
  const key = categoryKey(code);
  return key ? CATEGORY_LABELS[key] : '检查失败';
}

/** Format the bounded media byte count without implying local file size or playback quality. */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unit = units[0];
  for (let index = 1; value >= 1024 && index < units.length; index += 1) {
    value /= 1024;
    unit = units[index];
  }
  return `${value >= 10 ? value.toFixed(0) : value.toFixed(1)} ${unit}`;
}

/**
 * The status row has a small, server-provided vocabulary: HTTP status, bounded error
 * category, safe detail and the media metadata. Keeping it here avoids putting a second
 * interpretation of upstream errors in the page.
 */
export function stepMetadata(step: StepDetailInput, media: MediaDetail | null): string[] {
  const metadata: string[] = [];
  if (step.httpStatus != null) metadata.push(`HTTP ${step.httpStatus}`);
  const category = failureCategory(step.errorCode);
  if (category) metadata.push(`失败类别：${category}`);
  if (step.id === 'media' && media) {
    metadata.push(`${formatBytes(media.bytes)} · ${media.quality} · ${media.codec}`);
  }
  if (step.detail) metadata.push(step.detail);
  return metadata;
}
