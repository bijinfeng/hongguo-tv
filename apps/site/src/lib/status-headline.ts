export type StatusConnection = 'connecting' | 'ok' | 'unreachable';
export type HeadlineState =
  | 'operational'
  | 'degraded'
  | 'outage'
  | 'maintenance'
  | 'no_data'
  | 'unknown';

export interface HeadlineSnapshot {
  overall: HeadlineState;
}

export interface StatusHeadline {
  state: HeadlineState;
  title: string;
  summary: string;
}

export function getStatusHeadline(
  snapshot: HeadlineSnapshot | null,
  stale: boolean,
  connection: StatusConnection,
): StatusHeadline {
  if (!snapshot) {
    return connection === 'unreachable'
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
        summary: '最近一轮检查没有产生可用步骤结果；下载与页面内容不受影响。',
      };
    default:
      return {
        state: 'unknown',
        title: '状态未知',
        summary: '服务返回了无法识别的总体状态。',
      };
  }
}
