import { createSignal, onSettled } from 'solid-js';

interface Step {
  id: string;
  outcome: 'ok' | 'degraded' | 'failed' | 'skipped';
  latencyMs: number;
  httpStatus?: number | null;
  errorCode?: string | null;
  detail?: string | null;
}

interface Media {
  codec: string;
  quality: string;
  length: number;
  bytes: number;
}

interface StatusPayload {
  schemaVersion: number;
  generatedAt: number;
  stale: boolean;
  vantage: { id: string; label: string };
  overall: 'operational' | 'degraded' | 'outage' | 'unknown';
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

type Connection = 'connecting' | 'live' | 'polling' | 'unreachable';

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

interface Headline {
  state: Outcome | 'unknown';
  title: string;
  summary: string;
}

export default function StatusLive(props: Props) {
  const [snapshot, setSnapshot] = createSignal<StatusPayload | null>(null);
  const [history, setHistory] = createSignal<HistoryPayload | null>(null);
  const [connection, setConnection] = createSignal<Connection>('connecting');
  const [now, setNow] = createSignal(Date.now());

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
      setConnection((current) => (current === 'live' ? current : 'polling'));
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
    let source: EventSource | undefined;
    let pollTimer: ReturnType<typeof setInterval> | undefined;
    let historyTimer: ReturnType<typeof setInterval> | undefined;
    let clockTimer: ReturnType<typeof setInterval> | undefined;
    let disposed = false;

    function connect() {
      if (disposed) return;
      try {
        source = new EventSource(`${root()}/api/status/stream`);
      } catch {
        setConnection('polling');
        return;
      }
      source.addEventListener('snapshot', (event) => {
        try {
          setSnapshot(JSON.parse((event as MessageEvent).data) as StatusPayload);
          setNow(Date.now());
          setConnection('live');
        } catch {
          setConnection('polling');
        }
      });
      source.addEventListener('error', () => {
        if (!disposed) setConnection((current) => (current === 'live' ? 'polling' : current));
      });
    }

    void refresh().then(connect);
    void refreshHistory();
    pollTimer = setInterval(() => void refresh(), POLL_MS);
    historyTimer = setInterval(() => void refreshHistory(), POLL_MS * 2);
    clockTimer = setInterval(() => setNow(Date.now()), 10_000);

    return () => {
      disposed = true;
      source?.close();
      if (pollTimer) clearInterval(pollTimer);
      if (historyTimer) clearInterval(historyTimer);
      if (clockTimer) clearInterval(clockTimer);
    };
  });

  const stepsById = () => {
    const byId = new Map((snapshot()?.steps ?? []).map((step) => [step.id, step]));
    return byId;
  };

  const headline: Headline = (() => {
    if (!snapshot()) {
      return connection() === 'unreachable'
        ? {
            state: 'unknown',
            title: '服务状态不可达',
            summary: '状态 API 暂时无法连接。下载与页面内容不受影响。',
          }
        : {
            state: 'unknown',
            title: '正在读取服务状态',
            summary: '等待 VPS 返回最近一次检查结果。',
          };
    }
    if (stale()) {
      return {
        state: 'unknown',
        title: '数据已过期',
        summary: '最近一次检查超过三个周期没有更新，不把缓存结果当作正常。',
      };
    }
    switch (snapshot()!.overall) {
      case 'operational':
        return {
          state: 'operational',
          title: '所有服务运行正常',
          summary:
            '内容、目录、播放与分发接口在 VPS 监控点均可访问；媒体段可获取，解码与实际播放未验证。',
        };
      case 'degraded':
        return {
          state: 'degraded',
          title: '部分服务异常',
          summary: '核心接口仍可访问，但至少一个步骤失败或未执行。详见下方各组。',
        };
      case 'outage':
        return {
          state: 'outage',
          title: '核心服务中断',
          summary: '内容站、目录、详情或播放取源中出现失败，客户端可能无法正常使用。',
        };
      default:
        return {
          state: 'unknown',
          title: '状态未知',
          summary: '服务返回了无法识别的总体状态。',
        };
    }
  })();

  const connectionLabel = () => {
    switch (connection()) {
      case 'live':
        return '实时推送';
      case 'polling':
        return '轮询回退';
      case 'unreachable':
        return '不可达';
      default:
        return '正在连接';
    }
  };

  const bars = (id: string): (string | null)[] => history()?.steps[id] ?? [];

  return (
    <div class="status-page">
      <header class="status-head" data-state={headline.state}>
        <p class="status-updated">
          <span class="live-dot" data-state={connection()} aria-hidden="true"></span>
          {snapshot()
            ? `最后更新 ${relativeTime(snapshot()!.generatedAt, now())}`
            : '正在连接状态服务'}
        </p>
        <h2>{headline.title}</h2>
        <p class="status-summary">{headline.summary}</p>
        <div class="status-meta">
          <span>
            监控点 <strong>{snapshot()?.vantage.label ?? 'VPS'}</strong>
          </span>
          <span>最后检查 {snapshot() ? formatTime(snapshot()!.generatedAt) : '—'}</span>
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
        {GROUPS.map((group) => {
          const byId = stepsById();
          const rows = group.steps.map((id) => {
            const step = byId.get(id) ?? {
              id,
              outcome: 'skipped' as const,
              latencyMs: 0,
              detail: '本次检查未执行',
            };
            const info = STEPS[id] ?? { name: id, note: '' };
            return { id, step, info };
          });
          return (
            <section class="status-group-block">
              <div class="group-axis">
                <h3>{group.title}</h3>
                <span class="axis">
                  <span>7 天前</span>
                  <span>现在</span>
                </span>
              </div>
              <div class="group-rows">
                {rows.map(({ id, step, info }) => {
                  const outcome = stepOutcome(step);
                  return (
                    <div class="component">
                      <div class="component-name">
                        <h4>{info.name}</h4>
                        <p>{info.note}</p>
                      </div>
                      <div class="component-latency">
                        <strong>
                          {step.outcome === 'skipped' ? '—' : formatLatency(step.latencyMs)}
                        </strong>
                      </div>
                      <div class="bars-wrap">
                        <div class="bars" aria-hidden="true">
                          {bars(id).map((state) => (
                            <span data-status={state ?? 'no_data'}></span>
                          ))}
                        </div>
                      </div>
                      <span class="status-pill" data-status={outcome}>
                        <i aria-hidden="true"></i>
                        {OUTCOME_LABEL[outcome]}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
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
          <a
            class="btn btn-ghost btn-small"
            href={`${root()}/api/status/stream`}
            target="_blank"
            rel="noreferrer"
          >
            SSE 流
          </a>
        </div>
      </div>
    </div>
  );
}
