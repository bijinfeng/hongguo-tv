export interface HistoryWindow {
  generatedAt: number;
  windowMs: number;
  bucketMs: number;
}

export interface HistoryBucketRange {
  startMs: number;
  endMs: number;
}

export interface HistoryBucketPresentation {
  status: 'operational' | 'degraded' | 'outage' | 'no_data' | 'maintenance';
  label: string;
}

export function getHistoryBucketRange(
  history: HistoryWindow,
  index: number,
): HistoryBucketRange | null {
  const { generatedAt, windowMs, bucketMs } = history;
  if (
    !Number.isFinite(generatedAt) ||
    !Number.isFinite(windowMs) ||
    !Number.isFinite(bucketMs) ||
    windowMs <= 0 ||
    bucketMs <= 0 ||
    !Number.isInteger(index) ||
    index < 0 ||
    index >= Math.ceil(windowMs / bucketMs)
  ) {
    return null;
  }

  const startMs = generatedAt - windowMs + index * bucketMs;
  return { startMs, endMs: Math.min(generatedAt, startMs + bucketMs) };
}

interface LocalDateParts {
  year: string;
  month: string;
  day: string;
  hour: string;
  minute: string;
}

function localDateParts(value: number, timeZone: string): LocalDateParts {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(value);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value ?? '';

  return {
    year: part('year'),
    month: part('month'),
    day: part('day'),
    hour: part('hour'),
    minute: part('minute'),
  };
}

function utcOffset(value: number, timeZone: string): string {
  const zone = new Intl.DateTimeFormat('en-US', {
    timeZone,
    timeZoneName: 'longOffset',
  })
    .formatToParts(value)
    .find((part) => part.type === 'timeZoneName')?.value;
  if (!zone || zone === 'GMT') return 'UTC+00:00';

  const match = zone.match(/^GMT([+-])(\d{2}):?(\d{2})$/);
  return match ? `UTC${match[1]}${match[2]}:${match[3]}` : zone.replace(/^GMT/, 'UTC');
}

function dateLabel(parts: LocalDateParts, includeYear: boolean): string {
  return `${includeYear ? `${parts.year}/` : ''}${parts.month}/${parts.day}`;
}

export function formatHistoryInterval(
  startMs: number,
  endMs: number,
  timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
): string {
  const start = localDateParts(startMs, timeZone);
  const end = localDateParts(endMs, timeZone);
  const sameDate = start.year === end.year && start.month === end.month && start.day === end.day;
  const includeYear = start.year !== end.year;
  const startLabel = `${dateLabel(start, includeYear)} ${start.hour}:${start.minute}`;
  const endLabel = sameDate
    ? `${end.hour}:${end.minute}`
    : `${dateLabel(end, includeYear)} ${end.hour}:${end.minute}`;
  const startOffset = utcOffset(startMs, timeZone);
  const endOffset = utcOffset(endMs, timeZone);
  const offsetLabel = startOffset === endOffset ? startOffset : `${startOffset} → ${endOffset}`;

  return `${startLabel}–${endLabel} (${offsetLabel})`;
}

export function getHistoryBucketLabel(value: string | null): HistoryBucketPresentation {
  if (value === null) return { status: 'no_data', label: '暂无历史记录' };

  switch (value) {
    case 'operational':
      return { status: 'operational', label: '正常' };
    case 'degraded':
      return { status: 'degraded', label: '异常' };
    case 'outage':
      return { status: 'outage', label: '中断' };
    case 'maintenance':
      return { status: 'maintenance', label: '维护中' };
    case 'no_data':
      return { status: 'no_data', label: '暂无可用结果' };
    default:
      return { status: 'no_data', label: '状态未知' };
  }
}

interface TrackBounds {
  left: number;
  width: number;
}

export function getHistoryBucketIndex(
  clientX: number,
  track: TrackBounds,
  count: number,
): number | null {
  if (
    !Number.isFinite(clientX) ||
    !Number.isFinite(track.left) ||
    !Number.isFinite(track.width) ||
    track.width <= 0 ||
    !Number.isInteger(count) ||
    count <= 0
  ) {
    return null;
  }

  const relativePosition = (clientX - track.left) / track.width;
  return Math.min(count - 1, Math.max(0, Math.floor(relativePosition * count)));
}

export function getHistoryTooltipLeft(
  clientX: number,
  track: TrackBounds,
  tooltipWidth: number,
  gutter = 8,
): number {
  const availableWidth = Math.max(0, track.width - 2 * gutter);
  const width = Math.min(tooltipWidth, availableWidth);
  const minLeft = gutter + width / 2;
  const maxLeft = track.width - gutter - width / 2;
  return Math.min(maxLeft, Math.max(minLeft, clientX - track.left));
}

export function getNextHistoryBucketIndex(
  current: number,
  key: string,
  count: number,
): number | null {
  if (!Number.isInteger(current) || !Number.isInteger(count) || count <= 0) return null;
  const index = Math.min(count - 1, Math.max(0, current));

  switch (key) {
    case 'ArrowLeft':
      return Math.max(0, index - 1);
    case 'ArrowRight':
      return Math.min(count - 1, index + 1);
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return null;
  }
}
