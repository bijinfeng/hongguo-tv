import { createMemo, createSignal, onSettled } from 'solid-js';
import {
  formatHistoryInterval,
  getHistoryBucketIndex,
  getHistoryBucketLabel,
  getHistoryBucketRange,
  getHistoryTooltipLeft,
  getNextHistoryBucketIndex,
} from '../lib/history-timeline';
import { getStatusHeadline } from '../lib/status-headline';
import { stepMetadata, type MediaDetail } from '../lib/status-detail';

interface Step {
  id: string;
  outcome: 'ok' | 'degraded' | 'failed' | 'skipped';
  latencyMs: number;
  httpStatus?: number | null;
  errorCode?: string | null;
  detail?: string | null;
}

type Media = MediaDetail;

interface StatusPayload {
  schemaVersion: number;
  generatedAt: number;
  stale: boolean;
  vantage: { id: string; label: string };
  overall: 'operational' | 'degraded' | 'outage' | 'maintenance' | 'no_data' | 'unknown';
  decodeVerified: boolean;
  steps: Step[];
  media: Media | null;
  lastRunAt: number;
  nextRunAt: number;
}

interface HistoryPayload {
  schemaVersion: number;
  bucketMs: number;
  windowMs: number;
  generatedAt: number;
  steps: Record<string, (string | null)[]>;
}

interface Props {
  apiBase: string;
}

const STALE_MS = 180_000;
const POLL_MS = 30_000;

type Outcome = 'operational' | 'degraded' | 'outage' | 'no_data';

const STEPS: Record<string, { name: string; note: string }> = {
  'content-site': { name: '内容站', note: '公开搜索页与解析' },
  'catalog-feed': { name: '目录接口', note: '首页推荐流' },
  'catalog-detail': { name: '详情与选集', note: '真实剧集详情' },
  playback: { name: '播放取源', note: '真实播放模型' },
  media: { name: '媒体段', note: '64 KB Range 读取' },
  github: { name: '分发清单', note: 'latest.json / tv-latest.json' },
};

interface GroupDef {
  id: string;
  title: string;
  steps: string[];
}

const GROUPS: GroupDef[] = [
  { id: 'content', title: '内容与目录', steps: ['content-site', 'catalog-feed', 'catalog-detail'] },
  { id: 'playback', title: '播放与媒体', steps: ['playback', 'media'] },
  { id: 'distribution', title: '分发', steps: ['github'] },
];

const OUTCOME_LABEL: Record<Outcome, string> = {
  operational: '正常',
  degraded: '异常',
  outage: '中断',
  no_data: '无数据',
};

type Connection = 'connecting' | 'ok' | 'unreachable';

interface ActiveHistoryBucket {
  stepId: string;
  index: number;
  source: 'pointer' | 'keyboard' | 'touch';
  tooltipLeft: number;
  placement: 'above' | 'below';
}

function formatLatency(ms: number): string {
  return ms >= 1000 ? `${(ms / 1000).toFixed(2)} s` : `${ms} ms`;
}

function formatTime(ms: number): string {
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

function relativeTime(ms: number, now: number): string {
  if (!ms || Number.isNaN(ms)) return '—';
  const diff = Math.max(0, now - ms);
  const sec = Math.floor(diff / 1000);
  if (sec < 60) return '刚刚';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} 分钟前`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} 小时前`;
  const day = Math.floor(hr / 24);
  return `${day} 天前`;
}

function stepOutcome(step: Step): Outcome {
  switch (step.outcome) {
    case 'ok':
      return 'operational';
    case 'degraded':
      return 'degraded';
    case 'failed':
      return 'outage';
    default:
      return 'no_data';
  }
}

function placeholderStep(id: string): Step {
  return { id, outcome: 'skipped', latencyMs: 0, detail: '本次检查未执行' };
}

export default function StatusLive(props: Props) {
  const [snapshot, setSnapshot] = createSignal<StatusPayload | null>(null);
  const [history, setHistory] = createSignal<HistoryPayload | null>(null);
  const [connection, setConnection] = createSignal<Connection>('connecting');
  const [now, setNow] = createSignal(Date.now());
  const [activeHistoryBucket, setActiveHistoryBucket] = createSignal<ActiveHistoryBucket | null>(
    null,
  );

  const root = () => props.apiBase.replace(/\/+$/, '');
  const stale = () => {
    const value = snapshot();
    return Boolean(value && (value.stale || now() - value.generatedAt > STALE_MS));
  };

  async function refresh() {
    try {
      const response = await fetch(`${root()}/api/status.json`, {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload = (await response.json()) as StatusPayload;
      setSnapshot(payload);
      setNow(Date.now());
      setConnection('ok');
    } catch {
      if (!snapshot()) setConnection('unreachable');
    }
  }

  async function refreshHistory() {
    try {
      const response = await fetch(`${root()}/api/history.json`, {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      });
      if (!response.ok) return;
      setHistory((await response.json()) as HistoryPayload);
    } catch {
      // history is non-critical
    }
  }

  onSettled(() => {
    let pollTimer: ReturnType<typeof setInterval> | undefined;
    let historyTimer: ReturnType<typeof setInterval> | undefined;
    let clockTimer: ReturnType<typeof setInterval> | undefined;

    void refresh();
    void refreshHistory();
    pollTimer = setInterval(() => void refresh(), POLL_MS);
    historyTimer = setInterval(() => void refreshHistory(), POLL_MS * 2);
    clockTimer = setInterval(() => setNow(Date.now()), 10_000);

    return () => {
      if (pollTimer) clearInterval(pollTimer);
      if (historyTimer) clearInterval(historyTimer);
      if (clockTimer) clearInterval(clockTimer);
    };
  });

  const stepsById = createMemo(
    () => new Map((snapshot()?.steps ?? []).map((step) => [step.id, step])),
  );

  const headline = createMemo(() => getStatusHeadline(snapshot(), stale(), connection()));

  const connectionLabel = () => {
    switch (connection()) {
      case 'ok':
        return '已同步';
      case 'unreachable':
        return '不可达';
      default:
        return '正在连接';
    }
  };

  const bars = (id: string): (string | null)[] => history()?.steps[id] ?? [];

  function activateHistoryBucket(
    stepId: string,
    index: number,
    source: ActiveHistoryBucket['source'],
    track: HTMLDivElement,
  ) {
    const count = bars(stepId).length;
    if (index < 0 || index >= count) return;

    const rect = track.getBoundingClientRect();
    const center = rect.left + (index + 0.5) * (rect.width / count);
    setActiveHistoryBucket({
      stepId,
      index,
      source,
      tooltipLeft: getHistoryTooltipLeft(center, { left: rect.left, width: rect.width }, 260),
      placement: rect.top < 64 ? 'below' : 'above',
    });
  }

  function handleHistoryPointerMove(
    event: PointerEvent & { currentTarget: HTMLDivElement },
    stepId: string,
  ) {
    if (event.pointerType === 'touch') return;
    const index = getHistoryBucketIndex(
      event.clientX,
      event.currentTarget.getBoundingClientRect(),
      bars(stepId).length,
    );
    if (index !== null) activateHistoryBucket(stepId, index, 'pointer', event.currentTarget);
  }

  function handleHistoryPointerUp(
    event: PointerEvent & { currentTarget: HTMLDivElement },
    stepId: string,
  ) {
    if (event.pointerType !== 'touch') return;
    const index = getHistoryBucketIndex(
      event.clientX,
      event.currentTarget.getBoundingClientRect(),
      bars(stepId).length,
    );
    if (index !== null) activateHistoryBucket(stepId, index, 'touch', event.currentTarget);
  }

  function handleHistoryPointerLeave(
    event: PointerEvent & { currentTarget: HTMLDivElement },
    stepId: string,
  ) {
    const active = activeHistoryBucket();
    if (
      event.pointerType !== 'touch' &&
      active?.stepId === stepId &&
      active.source === 'pointer' &&
      document.activeElement !== event.currentTarget
    ) {
      setActiveHistoryBucket(null);
    }
  }

  function handleHistoryFocus(
    event: FocusEvent & { currentTarget: HTMLDivElement },
    stepId: string,
  ) {
    const active = activeHistoryBucket();
    const count = bars(stepId).length;
    if (count > 0 && active?.stepId !== stepId) {
      activateHistoryBucket(stepId, count - 1, 'keyboard', event.currentTarget);
    }
  }

  function handleHistoryBlur(stepId: string) {
    const active = activeHistoryBucket();
    if (active?.stepId === stepId && active.source !== 'touch') {
      setActiveHistoryBucket(null);
    }
  }

  function handleHistoryKeyDown(
    event: KeyboardEvent & { currentTarget: HTMLDivElement },
    stepId: string,
  ) {
    const active = activeHistoryBucket();
    if (event.key === 'Escape') {
      if (active?.stepId === stepId) {
        event.preventDefault();
        setActiveHistoryBucket(null);
      }
      return;
    }

    const count = bars(stepId).length;
    if (count === 0) return;
    const current = active?.stepId === stepId ? active.index : count - 1;
    const next = getNextHistoryBucketIndex(current, event.key, count);
    if (next === null) return;

    event.preventDefault();
    activateHistoryBucket(stepId, next, 'keyboard', event.currentTarget);
  }

  return (
    <div
      class="status-page"
      onPointerDown={(event) => {
        if (
          activeHistoryBucket()?.source === 'touch' &&
          event.target instanceof Element &&
          !event.target.closest('.bars[role="listbox"]')
        ) {
          setActiveHistoryBucket(null);
        }
      }}
    >
      <header class="status-head" data-state={headline().state}>
        <p class="status-updated">
          <span class="live-dot" data-state={connection()} aria-hidden="true"></span>
          {snapshot()
            ? `最后更新 ${relativeTime(snapshot()!.generatedAt, now())}`
            : '正在连接状态服务'}
        </p>
        <h2>{headline().title}</h2>
        <p class="status-summary">{headline().summary}</p>
        <div class="status-meta">
          <span>
            监控点 <strong>{snapshot()?.vantage.label ?? 'VPS'}</strong>
          </span>
          <span>最后检查 {snapshot() ? formatTime(snapshot()!.generatedAt) : '—'}</span>
          <span>下次检查 {snapshot() ? formatTime(snapshot()!.nextRunAt) : '—'}</span>
          <span class="status-connection" data-state={connection()}>
            {connectionLabel()}
          </span>
        </div>
      </header>

      {connection() === 'unreachable' && !snapshot() && (
        <div class="stale-note unreachable-note" role="alert">
          <svg aria-hidden="true">
            <use href="#i-alert"></use>
          </svg>
          <span>无法连接状态 API。请确认状态服务已启动，或稍后重试；下载链接不受影响。</span>
        </div>
      )}

      {snapshot() && stale() && (
        <div class="stale-note" role="alert">
          <svg aria-hidden="true">
            <use href="#i-alert"></use>
          </svg>
          <span>状态数据已超过三个检查周期没有更新。页面保留最近结果，但不把它显示为正常。</span>
        </div>
      )}

      <div class="status-groups">
        {GROUPS.map((group) => (
          <section class="status-group-block">
            <div class="group-axis">
              <h3>{group.title}</h3>
              <span class="axis">
                <span>7 天前</span>
                <span>现在</span>
              </span>
            </div>
            <div class="group-rows">
              {group.steps.map((id) => {
                const info = STEPS[id] ?? { name: id, note: '' };
                const step = () => stepsById().get(id) ?? placeholderStep(id);
                const outcome = () => stepOutcome(step());
                const metadata = () => stepMetadata(step(), snapshot()?.media ?? null);
                const timelineId = `status-history-${id}`;
                const tooltipId = `${timelineId}-tooltip`;
                const historyValues = () => bars(id);
                const selectedIndex = () =>
                  activeHistoryBucket()?.stepId === id ? activeHistoryBucket()!.index : null;
                const tooltip = () => {
                  const active = activeHistoryBucket();
                  const payload = history();
                  const state = active?.stepId === id ? historyValues()[active.index] : undefined;
                  const range =
                    payload && active?.stepId === id
                      ? getHistoryBucketRange(payload, active.index)
                      : null;
                  if (state === undefined || !range) return null;
                  return {
                    ...getHistoryBucketLabel(state),
                    interval: formatHistoryInterval(range.startMs, range.endMs),
                  };
                };
                return (
                  <div
                    class={[
                      'component',
                      { 'history-active': activeHistoryBucket()?.stepId === id },
                    ]}
                  >
                    <div class="component-name">
                      <h4>{info.name}</h4>
                      <p>{info.note}</p>
                      {metadata().length > 0 && (
                        <p class="component-meta">{metadata().join(' · ')}</p>
                      )}
                    </div>
                    <div class="component-latency">
                      <strong>
                        {step().outcome === 'skipped' ? '—' : formatLatency(step().latencyMs)}
                      </strong>
                    </div>
                    <div class="bars-wrap">
                      {historyValues().length > 0 ? (
                        <div
                          id={timelineId}
                          class="bars"
                          role="listbox"
                          tabindex="0"
                          aria-label={`${info.name} 最近 7 天状态历史`}
                          aria-activedescendant={
                            selectedIndex() === null
                              ? undefined
                              : `${timelineId}-bucket-${selectedIndex()}`
                          }
                          aria-describedby={tooltip() ? tooltipId : undefined}
                          data-active={selectedIndex() === null ? 'false' : 'true'}
                          onPointerMove={(event) => handleHistoryPointerMove(event, id)}
                          onPointerUp={(event) => handleHistoryPointerUp(event, id)}
                          onPointerLeave={(event) => handleHistoryPointerLeave(event, id)}
                          onFocus={(event) => handleHistoryFocus(event, id)}
                          onBlur={() => handleHistoryBlur(id)}
                          onKeyDown={(event) => handleHistoryKeyDown(event, id)}
                        >
                          {historyValues().map((state, index) => {
                            const payload = history();
                            const range = payload ? getHistoryBucketRange(payload, index) : null;
                            const bucket = getHistoryBucketLabel(state);
                            const label = range
                              ? `${formatHistoryInterval(range.startMs, range.endMs)}，${bucket.label}`
                              : bucket.label;
                            return (
                              <span
                                id={`${timelineId}-bucket-${index}`}
                                role="option"
                                aria-selected={selectedIndex() === index ? 'true' : 'false'}
                                aria-label={label}
                                data-status={bucket.status}
                              ></span>
                            );
                          })}
                        </div>
                      ) : (
                        <p class="history-empty">历史数据暂不可用</p>
                      )}
                      {tooltip() && activeHistoryBucket()?.stepId === id && (
                        <div
                          id={tooltipId}
                          class="history-tooltip"
                          role="tooltip"
                          data-status={tooltip()!.status}
                          data-placement={activeHistoryBucket()!.placement}
                          style={{ left: `${activeHistoryBucket()!.tooltipLeft}px` }}
                        >
                          <span class="history-tooltip-period">{tooltip()!.interval}</span>
                          <span class="history-tooltip-state" data-status={tooltip()!.status}>
                            <i aria-hidden="true"></i>
                            {tooltip()!.label}
                          </span>
                        </div>
                      )}
                    </div>
                    <span class="status-pill" data-status={outcome()}>
                      <i aria-hidden="true"></i>
                      {OUTCOME_LABEL[outcome()]}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>

      <div class="status-toolbar">
        <ul class="legend" aria-label="状态图例">
          <li data-status="operational">
            <i aria-hidden="true"></i>正常
          </li>
          <li data-status="degraded">
            <i aria-hidden="true"></i>异常
          </li>
          <li data-status="outage">
            <i aria-hidden="true"></i>中断
          </li>
          <li data-status="no_data">
            <i aria-hidden="true"></i>无数据
          </li>
        </ul>
        <div class="check-actions">
          <button class="btn btn-ghost btn-small" type="button" onClick={() => void refresh()}>
            立即刷新
          </button>
          <a
            class="btn btn-ghost btn-small"
            href={`${root()}/api/status.json`}
            target="_blank"
            rel="noreferrer"
          >
            状态 JSON
          </a>
        </div>
      </div>
    </div>
  );
}
