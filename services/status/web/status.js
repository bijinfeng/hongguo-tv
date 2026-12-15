const STALE_MS = 180_000;
const POLL_MS = 30_000;
const STEP_IDS = ['content-site', 'catalog-feed', 'catalog-detail', 'playback', 'media', 'github'];
const STEPS = {
  'content-site': { name: '内容站', note: '公开搜索页与解析' },
  'catalog-feed': { name: '目录接口', note: '首页推荐流' },
  'catalog-detail': { name: '详情与选集', note: '真实剧集详情' },
  playback: { name: '播放取源', note: '真实播放模型' },
  media: { name: '媒体段', note: '64 KB Range 读取' },
  github: { name: '分发清单', note: 'latest.json / tv-latest.json' },
};
const GROUPS = [
  { id: 'content', title: '内容与目录', steps: ['content-site', 'catalog-feed', 'catalog-detail'] },
  { id: 'playback', title: '播放与媒体', steps: ['playback', 'media'] },
  { id: 'distribution', title: '分发', steps: ['github'] },
];
const OUTCOME_LABEL = {
  operational: '正常',
  degraded: '异常',
  outage: '中断',
  no_data: '无数据',
};
const FAILURE_CATEGORY = {
  TIMEOUT: '超时',
  TRANSPORT: '传输错误',
  EMPTY: '空响应',
  INVALID_TYPE: '类型不符',
  UNSUPPORTED_MEDIA: '媒体不支持',
  MANIFEST_INVALID: '清单格式错误',
  HTTP: 'HTTP 状态错误',
  HTTP_STATUS: 'HTTP 状态错误',
};

export function getHistoryBucketRange(history, index) {
  const { generatedAt, windowMs, bucketMs } = history ?? {};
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

function localDateParts(value, timeZone) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(value);
  const part = (type) => parts.find((item) => item.type === type)?.value ?? '';
  return {
    year: part('year'),
    month: part('month'),
    day: part('day'),
    hour: part('hour'),
    minute: part('minute'),
  };
}

function utcOffset(value, timeZone) {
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

function dateLabel(parts, includeYear) {
  return `${includeYear ? `${parts.year}/` : ''}${parts.month}/${parts.day}`;
}

export function formatHistoryInterval(
  startMs,
  endMs,
  timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
) {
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

export function getHistoryBucketLabel(value) {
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

export function getHistoryBucketIndex(clientX, track, count) {
  if (
    !Number.isFinite(clientX) ||
    !Number.isFinite(track?.left) ||
    !Number.isFinite(track?.width) ||
    track.width <= 0 ||
    !Number.isInteger(count) ||
    count <= 0
  ) {
    return null;
  }
  const relativePosition = (clientX - track.left) / track.width;
  return Math.min(count - 1, Math.max(0, Math.floor(relativePosition * count)));
}

export function getHistoryTooltipLeft(clientX, track, tooltipWidth, gutter = 8) {
  const availableWidth = Math.max(0, track.width - 2 * gutter);
  const width = Math.min(tooltipWidth, availableWidth);
  const minLeft = gutter + width / 2;
  const maxLeft = track.width - gutter - width / 2;
  return Math.min(maxLeft, Math.max(minLeft, clientX - track.left));
}

export function getNextHistoryBucketIndex(current, key, count) {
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

export function getStatusHeadline(snapshot, stale, connection) {
  if (!snapshot) {
    return connection === 'unreachable'
      ? {
          state: 'unknown',
          title: '服务状态不可达',
          summary: '状态 API 暂时无法连接。请稍后重试。',
        }
      : {
          state: 'unknown',
          title: '正在读取服务状态',
          summary: '等待 VPS 返回最近一次检查结果。',
        };
  }
  if (stale) {
    return {
      state: 'unknown',
      title: '数据已过期',
      summary: '最近一次检查超过 2.5 个周期没有更新，不把缓存结果当作正常。',
    };
  }
  switch (snapshot.overall) {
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
    case 'maintenance':
      return {
        state: 'maintenance',
        title: '服务维护中',
        summary: '当前处于维护窗口：检查仍会记录，但不会发送重复告警。',
      };
    case 'no_data':
      return {
        state: 'no_data',
        title: '暂无可用检查结果',
        summary: '最近一轮检查没有产生可用步骤结果；请稍后重试。',
      };
    default:
      return {
        state: 'unknown',
        title: '状态未知',
        summary: '服务返回了无法识别的总体状态。',
      };
  }
}

function categoryKey(code) {
  const suffix = code.split('_').slice(-2).join('_');
  if (FAILURE_CATEGORY[code]) return code;
  if (FAILURE_CATEGORY[suffix]) return suffix;
  const last = code.split('_').at(-1) ?? code;
  return FAILURE_CATEGORY[last] ? last : '';
}

export function failureCategory(code) {
  if (!code) return null;
  const key = categoryKey(code);
  return key ? FAILURE_CATEGORY[key] : '检查失败';
}

export function formatBytes(bytes) {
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

export function stepMetadata(step, media) {
  const metadata = [];
  if (step.httpStatus != null) metadata.push(`HTTP ${step.httpStatus}`);
  const category = failureCategory(step.errorCode);
  if (category) metadata.push(`失败类别：${category}`);
  if (step.id === 'media' && media) {
    metadata.push(`${formatBytes(media.bytes)} · ${media.quality} · ${media.codec}`);
  }
  if (step.detail) metadata.push(step.detail);
  return metadata;
}

export function stepOutcome(step) {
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

function formatLatency(ms) {
  return ms >= 1000 ? `${(ms / 1000).toFixed(2)} s` : `${ms} ms`;
}

function formatTime(ms) {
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

function relativeTime(ms, now) {
  if (!ms || Number.isNaN(ms)) return '—';
  const diff = Math.max(0, now - ms);
  const sec = Math.floor(diff / 1000);
  if (sec < 60) return '刚刚';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} 分钟前`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} 小时前`;
  return `${Math.floor(hr / 24)} 天前`;
}

function placeholderStep(id) {
  return { id, outcome: 'skipped', latencyMs: 0, detail: '本次检查未执行' };
}

function createElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function createIcon(id) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#${id}`);
  svg.append(use);
  return svg;
}

function createNotice(kind) {
  const notice = createElement('div', `notice ${kind}`);
  notice.setAttribute('role', 'alert');
  notice.hidden = true;
  notice.append(createIcon('i-alert'), createElement('span'));
  return notice;
}

function buildUi(root) {
  root.replaceChildren();
  root.removeAttribute('aria-busy');

  const head = createElement('header', 'status-head');
  const updated = createElement('p', 'status-updated');
  const dot = createElement('span', 'live-dot');
  dot.setAttribute('aria-hidden', 'true');
  const updatedText = createElement('span');
  updated.append(dot, updatedText);
  const title = createElement('h2');
  const summary = createElement('p', 'status-summary');
  const meta = createElement('div', 'status-meta');
  const vantage = createElement('span');
  const lastCheck = createElement('span');
  const nextCheck = createElement('span');
  const connection = createElement('span', 'status-connection');
  meta.append(vantage, lastCheck, nextCheck, connection);
  head.append(updated, title, summary, meta);

  const unreachable = createNotice('danger');
  const stale = createNotice('warning');
  stale.querySelector('span').textContent =
    '状态数据已超过三个检查周期没有更新。页面保留最近结果，但不把它显示为正常。';

  const groups = createElement('div', 'status-groups');
  const rows = new Map();
  for (const group of GROUPS) {
    const section = createElement('section', 'status-group-block');
    const axis = createElement('div', 'group-axis');
    const axisTitle = createElement('h3', '', group.title);
    const axisLabels = createElement('span', 'axis');
    axisLabels.append(createElement('span', '', '7 天前'), createElement('span', '', '现在'));
    axis.append(axisTitle, axisLabels);
    const groupRows = createElement('div', 'group-rows');

    for (const id of group.steps) {
      const info = STEPS[id] ?? { name: id, note: '' };
      const row = createElement('div', 'component');
      const name = createElement('div', 'component-name');
      const metadata = createElement('p', 'component-meta');
      metadata.hidden = true;
      name.append(createElement('h4', '', info.name), createElement('p', '', info.note), metadata);

      const latency = createElement('div', 'component-latency');
      const latencyValue = createElement('strong');
      latency.append(latencyValue);

      const barsWrap = createElement('div', 'bars-wrap');
      const bars = createElement('div', 'bars');
      bars.setAttribute('role', 'listbox');
      bars.setAttribute('tabindex', '0');
      bars.setAttribute('aria-label', `${info.name} 最近 7 天状态历史`);
      const empty = createElement('p', 'history-empty', '历史数据暂不可用');
      const tooltip = createElement('div', 'history-tooltip');
      tooltip.setAttribute('role', 'tooltip');
      tooltip.hidden = true;
      barsWrap.append(bars, empty, tooltip);

      const pill = createElement('span', 'status-pill');
      const pillDot = createElement('i');
      pillDot.setAttribute('aria-hidden', 'true');
      const pillText = createElement('span');
      pill.append(pillDot, pillText);
      row.append(name, latency, barsWrap, pill);
      groupRows.append(row);

      const item = {
        id,
        name: info.name,
        row,
        metadata,
        latencyValue,
        bars,
        empty,
        tooltip,
        pill,
        pillText,
        values: [],
      };
      rows.set(id, item);
      wireHistoryEvents(item);
    }
    section.append(axis, groupRows);
    groups.append(section);
  }

  const toolbar = createElement('div', 'status-toolbar');
  const legend = createElement('ul', 'legend');
  legend.setAttribute('aria-label', '状态图例');
  for (const [status, label] of [
    ['operational', '正常'],
    ['degraded', '异常'],
    ['outage', '中断'],
    ['no_data', '无数据'],
  ]) {
    const item = createElement('li');
    item.dataset.status = status;
    const swatch = createElement('i');
    swatch.setAttribute('aria-hidden', 'true');
    item.append(swatch, document.createTextNode(label));
    legend.append(item);
  }
  const actions = createElement('div', 'check-actions');
  const refresh = createElement('button', 'btn', '立即刷新');
  refresh.type = 'button';
  refresh.addEventListener('click', () => {
    refresh.disabled = true;
    refresh.textContent = '刷新中…';
    Promise.allSettled([refreshStatus(true), refreshHistory(true)]).finally(() => {
      refresh.disabled = false;
      refresh.textContent = '立即刷新';
    });
  });
  const json = createElement('a', 'btn', '状态 JSON');
  json.href = '/api/status.json';
  json.target = '_blank';
  json.rel = 'noreferrer';
  actions.append(refresh, json);
  toolbar.append(legend, actions);

  root.append(head, unreachable, stale, groups, toolbar);
  return {
    root,
    head,
    updatedText,
    dot,
    title,
    summary,
    vantage,
    lastCheck,
    nextCheck,
    connection,
    unreachable,
    stale,
    rows,
  };
}

const state = {
  snapshot: null,
  history: null,
  connection: 'connecting',
  now: Date.now(),
  active: null,
  refreshing: false,
  refreshingHistory: false,
};

let ui;

function isStatusPayload(value) {
  return (
    value &&
    value.schemaVersion === 2 &&
    Number.isFinite(value.generatedAt) &&
    value.vantage &&
    typeof value.vantage.label === 'string' &&
    Array.isArray(value.steps)
  );
}

function isHistoryPayload(value) {
  return (
    value &&
    Number.isFinite(value.generatedAt) &&
    Number.isFinite(value.windowMs) &&
    Number.isFinite(value.bucketMs) &&
    value.steps &&
    typeof value.steps === 'object'
  );
}

async function refreshStatus(force = false) {
  if (state.refreshing && !force) return;
  state.refreshing = true;
  try {
    const response = await fetch('/api/status.json', {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    if (!isStatusPayload(payload)) throw new Error('invalid status payload');
    state.snapshot = payload;
    state.connection = 'ok';
    state.now = Date.now();
  } catch {
    state.connection = 'unreachable';
  } finally {
    state.refreshing = false;
    renderStatus();
  }
}

async function refreshHistory(force = false) {
  if (state.refreshingHistory && !force) return;
  state.refreshingHistory = true;
  try {
    const response = await fetch('/api/history.json', {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    if (!isHistoryPayload(payload)) throw new Error('invalid history payload');
    state.history = payload;
    renderHistory();
  } catch {
    if (!state.history) renderHistory();
  } finally {
    state.refreshingHistory = false;
  }
}

function isStale() {
  return Boolean(
    state.snapshot && (state.snapshot.stale || state.now - state.snapshot.generatedAt > STALE_MS),
  );
}

function connectionLabel() {
  if (state.connection === 'ok') return '已同步';
  if (state.connection === 'unreachable') return '不可达';
  return '正在连接';
}

function renderStatus() {
  if (!ui) return;
  const snapshot = state.snapshot;
  const stale = isStale();
  const headline = getStatusHeadline(snapshot, stale, state.connection);
  ui.head.dataset.state = headline.state;
  ui.dot.dataset.state = state.connection;
  ui.updatedText.textContent = snapshot
    ? `最后更新 ${relativeTime(snapshot.generatedAt, state.now)}`
    : state.connection === 'unreachable'
      ? '状态服务不可达'
      : '正在连接状态服务';
  ui.title.textContent = headline.title;
  ui.summary.textContent = headline.summary;
  ui.vantage.replaceChildren(
    document.createTextNode('监控点 '),
    strongText(snapshot?.vantage?.label ?? 'VPS'),
  );
  ui.lastCheck.textContent = `最后检查 ${snapshot ? formatTime(snapshot.generatedAt) : '—'}`;
  ui.nextCheck.textContent = `下次检查 ${snapshot ? formatTime(snapshot.nextRunAt) : '—'}`;
  ui.connection.dataset.state = state.connection;
  ui.connection.textContent = connectionLabel();
  ui.unreachable.hidden = !(state.connection === 'unreachable' && !snapshot);
  if (!ui.unreachable.hidden) {
    ui.unreachable.querySelector('span').textContent =
      '无法连接状态 API。请确认状态服务已启动，或稍后重试。';
  }
  ui.stale.hidden = !(snapshot && stale);
  ui.root.setAttribute('aria-busy', 'false');

  const steps = new Map((snapshot?.steps ?? []).map((step) => [step.id, step]));
  for (const id of STEP_IDS) {
    const row = ui.rows.get(id);
    if (!row) continue;
    const step = steps.get(id) ?? placeholderStep(id);
    const outcome = stepOutcome(step);
    row.latencyValue.textContent = step.outcome === 'skipped' ? '—' : formatLatency(step.latencyMs);
    const metadata = stepMetadata(step, snapshot?.media ?? null);
    row.metadata.textContent = metadata.join(' · ');
    row.metadata.hidden = metadata.length === 0;
    row.pill.dataset.status = outcome;
    row.pillText.textContent = OUTCOME_LABEL[outcome];
  }
  applyActiveHistory();
}

function strongText(value) {
  const strong = document.createElement('strong');
  strong.textContent = value;
  return strong;
}

function renderHistory() {
  if (!ui) return;
  const history = state.history;
  for (const id of STEP_IDS) {
    const row = ui.rows.get(id);
    if (!row) continue;
    row.values = Array.isArray(history?.steps?.[id]) ? history.steps[id] : [];
    row.empty.hidden = row.values.length > 0;
    row.bars.hidden = row.values.length === 0;
    if (row.bars.children.length !== row.values.length) {
      row.bars.replaceChildren(
        ...row.values.map((value, index) => {
          const bar = createElement('span');
          bar.setAttribute('role', 'option');
          bar.id = `status-history-${id}-bucket-${index}`;
          bar.setAttribute('aria-selected', 'false');
          return bar;
        }),
      );
    }
    row.values.forEach((value, index) => {
      const bar = row.bars.children[index];
      const bucket = getHistoryBucketLabel(value);
      const range = history ? getHistoryBucketRange(history, index) : null;
      bar.dataset.status = bucket.status;
      bar.setAttribute(
        'aria-label',
        range
          ? `${formatHistoryInterval(range.startMs, range.endMs)}，${bucket.label}`
          : bucket.label,
      );
    });
  }
  if (state.active) {
    const row = ui.rows.get(state.active.stepId);
    if (!row || state.active.index >= row.values.length) state.active = null;
  }
  applyActiveHistory();
}

function setActive(active) {
  state.active = active;
  applyActiveHistory();
}

function applyActiveHistory() {
  if (!ui) return;
  for (const id of STEP_IDS) {
    const row = ui.rows.get(id);
    if (!row) continue;
    const active = state.active?.stepId === id ? state.active : null;
    row.row.classList.toggle('history-active', Boolean(active));
    row.bars.dataset.active = active ? 'true' : 'false';
    row.bars.setAttribute(
      'aria-activedescendant',
      active ? `status-history-${id}-bucket-${active.index}` : '',
    );
    for (let index = 0; index < row.bars.children.length; index += 1) {
      row.bars.children[index].setAttribute(
        'aria-selected',
        active?.index === index ? 'true' : 'false',
      );
    }
    row.tooltip.hidden = !active;
    if (!active) {
      row.bars.removeAttribute('aria-describedby');
      continue;
    }
    const range = state.history ? getHistoryBucketRange(state.history, active.index) : null;
    const bucket = getHistoryBucketLabel(row.values[active.index] ?? null);
    row.bars.setAttribute('aria-describedby', `status-history-${id}-tooltip`);
    row.tooltip.id = `status-history-${id}-tooltip`;
    row.tooltip.dataset.placement = active.placement;
    row.tooltip.style.left = `${active.tooltipLeft}px`;
    row.tooltip.replaceChildren(
      createElement(
        'span',
        'history-tooltip-period',
        range ? formatHistoryInterval(range.startMs, range.endMs) : '时间未知',
      ),
    );
    const stateLabel = createElement('span', 'history-tooltip-state', bucket.label);
    stateLabel.dataset.status = bucket.status;
    stateLabel.prepend(createElement('i'));
    row.tooltip.append(stateLabel);
  }
}

function activateBucket(row, index, source) {
  if (index < 0 || index >= row.values.length) return;
  const rect = row.bars.getBoundingClientRect();
  const center = rect.left + (index + 0.5) * (rect.width / row.values.length);
  setActive({
    stepId: row.id,
    index,
    source,
    tooltipLeft: getHistoryTooltipLeft(center, { left: rect.left, width: rect.width }, 260),
    placement: rect.top < 64 ? 'below' : 'above',
  });
}

function wireHistoryEvents(row) {
  row.bars.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'touch') return;
    const index = getHistoryBucketIndex(
      event.clientX,
      row.bars.getBoundingClientRect(),
      row.values.length,
    );
    if (index !== null) activateBucket(row, index, 'pointer');
  });
  row.bars.addEventListener('pointerup', (event) => {
    if (event.pointerType !== 'touch') return;
    const index = getHistoryBucketIndex(
      event.clientX,
      row.bars.getBoundingClientRect(),
      row.values.length,
    );
    if (index !== null) activateBucket(row, index, 'touch');
  });
  row.bars.addEventListener('pointerleave', (event) => {
    if (
      event.pointerType !== 'touch' &&
      state.active?.stepId === row.id &&
      state.active.source === 'pointer' &&
      document.activeElement !== row.bars
    ) {
      setActive(null);
    }
  });
  row.bars.addEventListener('focus', () => {
    if (row.values.length > 0 && state.active?.stepId !== row.id) {
      activateBucket(row, row.values.length - 1, 'keyboard');
    }
  });
  row.bars.addEventListener('blur', () => {
    if (state.active?.stepId === row.id && state.active.source !== 'touch') setActive(null);
  });
  row.bars.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (state.active?.stepId === row.id) {
        event.preventDefault();
        setActive(null);
      }
      return;
    }
    if (row.values.length === 0) return;
    const current = state.active?.stepId === row.id ? state.active.index : row.values.length - 1;
    const next = getNextHistoryBucketIndex(current, event.key, row.values.length);
    if (next === null) return;
    event.preventDefault();
    activateBucket(row, next, 'keyboard');
  });
}

function setupTheme() {
  const button = document.getElementById('theme-toggle');
  if (!(button instanceof HTMLButtonElement)) return;
  let saved = null;
  try {
    saved = localStorage.getItem('hg-status-theme');
  } catch {
    // Storage can be unavailable; the system preference remains a safe fallback.
  }
  const initial =
    saved === 'light' || saved === 'dark'
      ? saved
      : matchMedia('(prefers-color-scheme: light)').matches
        ? 'light'
        : 'dark';
  const apply = (theme) => {
    document.documentElement.dataset.theme = theme;
    button.setAttribute('aria-label', theme === 'dark' ? '切换到浅色主题' : '切换到深色主题');
  };
  apply(initial);
  button.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    apply(next);
    try {
      localStorage.setItem('hg-status-theme', next);
    } catch {
      // Theme persistence is optional.
    }
  });
}

function init() {
  const root = document.getElementById('status-root');
  if (!root) return;
  setupTheme();
  ui = buildUi(root);
  renderStatus();
  renderHistory();
  void refreshStatus();
  void refreshHistory();
  setInterval(() => {
    state.now = Date.now();
    renderStatus();
  }, 10_000);
  setInterval(() => void refreshStatus(), POLL_MS);
  setInterval(() => void refreshHistory(), POLL_MS * 2);
  document.addEventListener('pointerdown', (event) => {
    if (
      state.active?.source === 'touch' &&
      event.target instanceof Element &&
      !event.target.closest('.bars[role="listbox"]')
    ) {
      setActive(null);
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      state.now = Date.now();
      void refreshStatus();
      void refreshHistory();
    }
  });
}

if (typeof document !== 'undefined') init();
