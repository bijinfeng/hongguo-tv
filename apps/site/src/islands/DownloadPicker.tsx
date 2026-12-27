import { createSignal, onSettled } from 'solid-js';
import { siAndroid, siApple, siLinux } from 'simple-icons';

export interface ReleaseAsset {
  platform: string;
  url: string;
  sha256: string;
  size: number;
}

interface Props {
  assets: ReleaseAsset[];
  version: string;
  publishedAt: string | null;
}

interface PlatformMeta {
  name: string;
  arch: string;
  format: string;
  note: string;
}

const PLATFORMS: Record<string, PlatformMeta> = {
  'macos-aarch64': {
    name: 'macOS',
    arch: 'Apple Silicon',
    format: 'tar.gz',
    note: '解压后把「红果」拖入「应用程序」。若系统提示未验证开发者，请在「系统设置 → 隐私与安全性」中允许打开。',
  },
  'windows-x86_64': {
    name: 'Windows',
    arch: 'x64',
    format: 'zip',
    note: '便携版，解压后运行目录内的程序。首次运行可能触发 SmartScreen 提示。',
  },
  'windows-x86_64-installer': {
    name: 'Windows',
    arch: 'x64',
    format: '安装包',
    note: '按当前用户安装，无需管理员权限。首次运行可能触发 SmartScreen 提示。',
  },
  'linux-x86_64': {
    name: 'Linux',
    arch: 'x64',
    format: 'tar.gz',
    note: '解压后运行目录内的可执行文件。需要系统提供 WebView 与媒体运行库。',
  },
  'android-arm64': {
    name: 'Android TV',
    arch: 'arm64',
    format: 'APK',
    note: '通过 ADB 或电视上的文件管理器安装。需要 Android TV 9 及以上。',
  },
  'android-phone-arm64': {
    name: 'Android 手机',
    arch: 'arm64',
    format: 'APK',
    note: '独立手机版，需要 Android 8.0 及以上（arm64）。当前版本尚未完成真机验收，安装前请核对 SHA256。',
  },
};

const FALLBACK: PlatformMeta = {
  name: '客户端',
  arch: '未知架构',
  format: '文件',
  note: '该平台尚未完成真实设备验收。',
};

const DETECT: Array<[RegExp, string]> = [
  [/Macintosh|Mac OS X/i, 'macos-aarch64'],
  [/Windows/i, 'windows-x86_64'],
  [/Android TV/i, 'android-arm64'],
  [/Android/i, 'android-phone-arm64'],
  [/Linux/i, 'linux-x86_64'],
];

function meta(platform: string): PlatformMeta {
  return PLATFORMS[platform] ?? FALLBACK;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '未知大小';
  const mib = bytes / (1024 * 1024);
  return mib >= 100 ? `${Math.round(mib)} MB` : `${mib.toFixed(1)} MB`;
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function fileName(url: string): string {
  try {
    return decodeURIComponent(new URL(url).pathname.split('/').pop() ?? url);
  } catch {
    return url;
  }
}

function detectPlatform(assets: ReleaseAsset[]): string {
  if (typeof navigator === 'undefined') return '';
  const system = `${navigator.userAgent} ${navigator.platform}`;
  const match = DETECT.find(([pattern]) => pattern.test(system))?.[1];
  const detected =
    match === 'windows-x86_64' &&
    assets.some((asset) => asset.platform === 'windows-x86_64-installer')
      ? 'windows-x86_64-installer'
      : match;
  return detected && assets.some((asset) => asset.platform === detected) ? detected : '';
}

function platformKind(platform: string): string {
  return platform.split('-')[0] ?? 'client';
}

function PlatformIcon(props: { platform: string }) {
  const kind = platformKind(props.platform);
  const paths: Record<string, string> = {
      macos: siApple.path,
      windows: 'M2 3.5 11 2v9H2V3.5Zm11-1.8L22 1v10H13V1.7ZM2 13h9v9l-9-1.5V13Zm11 0h9v10l-9-1.5V13Z',
      linux: siLinux.path,
      android: siAndroid.path,
    };
  const path = paths[kind] ?? '';

  return (
    <svg class={`platform-icon platform-icon-${kind}`} viewBox="0 0 24 24" aria-hidden="true">
      <path d={path} />
    </svg>
  );
}

export default function DownloadPicker(props: Props) {
  const initial = detectPlatform(props.assets) || props.assets[0]?.platform || '';
  const [selected, setSelected] = createSignal(initial);
  const [toast, setToast] = createSignal('');
  let toastTimer: ReturnType<typeof setTimeout> | undefined;

  onSettled(() => {
    return () => {
      if (toastTimer) clearTimeout(toastTimer);
    };
  });

  const current = () =>
    props.assets.find((asset) => asset.platform === selected()) ?? props.assets[0];

  function select(platform: string) {
    setSelected(platform);
  }

  async function copySha() {
    const asset = current();
    if (!asset) return;
    try {
      await navigator.clipboard.writeText(asset.sha256);
      showToast('SHA256 已复制');
    } catch {
      showToast('复制失败，请手动选择');
    }
  }

  function showToast(message: string) {
    setToast(message);
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => setToast(''), 2200);
  }

  return (
    <div class="download-layout">
      <div class="platform-options" aria-label="选择平台">
        {props.assets.map((asset) => {
          const info = meta(asset.platform);
          return (
            <button
              class="platform-option"
              type="button"
              aria-pressed={selected() === asset.platform ? 'true' : 'false'}
              onClick={() => select(asset.platform)}
            >
              <PlatformIcon platform={asset.platform} />
              <span class="platform-option-copy">
                <span class="platform-name">{info.name}</span>
                <span class="platform-arch">{info.arch}</span>
              </span>
              <span class="platform-option-meta">
                <span>{info.format}</span>
                <span>{formatBytes(asset.size)}</span>
              </span>
              <svg class="platform-option-arrow" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M5 12h13M13 6l6 6-6 6" />
              </svg>
            </button>
          );
        })}
      </div>

      {current() && (
        <div class="download-detail">
          <p class="eyebrow">当前选择</p>
          <h2>
            {meta(current()!.platform).name} · {meta(current()!.platform).arch}
          </h2>
          <p class="file-name">{fileName(current()!.url)}</p>
          <a class="btn btn-primary" href={current()!.url}>
            <svg aria-hidden="true">
              <use href="#i-download"></use>
            </svg>
            下载 {meta(current()!.platform).name} 版
          </a>
          <dl class="download-facts">
            <div>
              <dt>版本</dt>
              <dd>{props.version}</dd>
            </div>
            <div>
              <dt>大小</dt>
              <dd>{formatBytes(current()!.size)}</dd>
            </div>
            <div>
              <dt>格式</dt>
              <dd>{meta(current()!.platform).format}</dd>
            </div>
            {props.publishedAt && (
              <div>
                <dt>发布</dt>
                <dd>{formatDate(props.publishedAt)}</dd>
              </div>
            )}
          </dl>
          <div class="sha-block">
            <div class="sha-label">
              <span>SHA256</span>
              <button class="copy-btn" type="button" onClick={copySha}>
                复制
              </button>
            </div>
            <div class="sha-row">
              <code>{current()!.sha256}</code>
            </div>
          </div>
          <p class="detail-note">
            {meta(current()!.platform).note}
          </p>
        </div>
      )}

      <div class={toast() ? 'toast show' : 'toast'} role="status">
        {toast()}
      </div>
    </div>
  );
}
