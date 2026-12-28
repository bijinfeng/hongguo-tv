import {
  type Accessor,
  batch,
  cleanup,
  effect,
  setColorScheme,
  signal,
  Storage,
  untracked,
} from 'nsh';
import { bindDiagnosticsConsent } from './diagnostics';
import {
  applyLanguage,
  LANGUAGE_PREFERENCES,
  type LanguagePreference,
  type LocalizedText,
  resolveText,
  text,
} from './i18n';

/** Appearance follows the system by default; the two fixed schemes stay explicit choices. */
export type ThemeMode = 'system' | 'dark' | 'light';
/** Bottom navigation material: liquid glass or the opaque classic capsule. */
export type MobileNavStyle = 'glass' | 'classic';
/** Default picture fitting used by the phone player. */
export type PlaybackAspect = 'original' | 'cover' | 'stretch';
/** Speeds the player already offers; a stored value stays one of them. */
export type PlaybackRate = '0.75' | '1' | '1.25' | '1.5' | '2';
/** Common default qualities; a source without the chosen tier falls back to automatic. */
export type PlaybackQuality = 'auto' | '480P' | '720P' | '1080P';
/** Skip distances both player controls and remote commands can request. */
export type PlaybackSeekStep = 5 | 10 | 15 | 30;
/** When release notes are shown around an update. */
export type UpdateContentTiming = 'off' | 'before' | 'after';

export type PlaybackShortcutAction = 'toggle' | 'seekBack' | 'seekForward' | 'reveal';
export type PlaybackShortcutKey = 'space' | 'left' | 'right' | 'tab' | 'up' | 'down';

export type PlaybackShortcuts = Record<PlaybackShortcutAction, PlaybackShortcutKey>;

export const PLAYBACK_RATES: PlaybackRate[] = ['0.75', '1', '1.25', '1.5', '2'];
export const PLAYBACK_QUALITIES: PlaybackQuality[] = ['auto', '480P', '720P', '1080P'];
export const PLAYBACK_SEEK_STEPS: PlaybackSeekStep[] = [5, 10, 15, 30];

export const defaultPlaybackShortcuts: PlaybackShortcuts = {
  toggle: 'space',
  seekBack: 'left',
  seekForward: 'right',
  reveal: 'tab',
};

const PLAYBACK_SHORTCUT_ACTIONS: PlaybackShortcutAction[] = [
  'toggle',
  'seekBack',
  'seekForward',
  'reveal',
];
const PLAYBACK_SHORTCUT_KEYS: PlaybackShortcutKey[] = [
  'space',
  'left',
  'right',
  'tab',
  'up',
  'down',
];

export interface Preferences {
  theme: ThemeMode;
  mobileNavStyle: MobileNavStyle;
  defaultAspect: PlaybackAspect;
  language: LanguagePreference;
  autoplayNext: boolean;
  autoplayNextSeason: boolean;
  backgroundPlayback: boolean;
  rememberPosition: boolean;
  defaultQuality: PlaybackQuality;
  defaultRate: PlaybackRate;
  seekStep: PlaybackSeekStep;
  rememberVolume: boolean;
  volume: number;
  quietWatching: boolean;
  playbackShortcuts: PlaybackShortcuts;
  autoUpdate: boolean;
  updateContentTiming: UpdateContentTiming;
  /** Off until the user turns it on; nothing leaves the device before that. */
  diagnosticsReporting: boolean;
}

/** Only settings with real behavior live here; host-only abilities stay out of the page. */
export const defaultPreferences: Preferences = {
  theme: 'system',
  mobileNavStyle: 'glass',
  defaultAspect: 'original',
  language: 'system',
  autoplayNext: true,
  autoplayNextSeason: true,
  backgroundPlayback: false,
  rememberPosition: true,
  defaultQuality: 'auto',
  defaultRate: '1',
  seekStep: 10,
  rememberVolume: true,
  volume: 0.8,
  quietWatching: false,
  playbackShortcuts: defaultPlaybackShortcuts,
  autoUpdate: true,
  updateContentTiming: 'after',
  diagnosticsReporting: false,
};

export const SETTINGS_STORAGE_KEY = 'settings.v1';

const themes: ThemeMode[] = ['system', 'dark', 'light'];
const mobileNavStyles: MobileNavStyle[] = ['glass', 'classic'];
const playbackAspects: PlaybackAspect[] = ['original', 'cover', 'stretch'];
const updateContentTimings: UpdateContentTiming[] = ['off', 'before', 'after'];

/**
 * Reads each field on its own so a value stored before a preference existed still loads the
 * others: a missing or mistyped field takes its default and keeps the rest as saved. Only a
 * non-object payload is unrecognized.
 */
const readPreferences = (
  value: unknown,
  defaults: Preferences = defaultPreferences,
): Preferences | undefined => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const input = value as Record<string, unknown>;
  const pick = <K extends keyof Preferences>(key: K): Preferences[K] => {
    const stored = input[key];
    const fallback = defaults[key];
    return typeof stored === typeof fallback ? (stored as Preferences[K]) : fallback;
  };
  const theme = themes.includes(input.theme as ThemeMode)
    ? (input.theme as ThemeMode)
    : defaults.theme;
  const mobileNavStyle = mobileNavStyles.includes(input.mobileNavStyle as MobileNavStyle)
    ? (input.mobileNavStyle as MobileNavStyle)
    : defaults.mobileNavStyle;
  const defaultAspect = playbackAspects.includes(input.defaultAspect as PlaybackAspect)
    ? (input.defaultAspect as PlaybackAspect)
    : defaults.defaultAspect;
  const language = LANGUAGE_PREFERENCES.includes(input.language as LanguagePreference)
    ? (input.language as LanguagePreference)
    : defaults.language;
  const defaultRate = PLAYBACK_RATES.includes(input.defaultRate as PlaybackRate)
    ? (input.defaultRate as PlaybackRate)
    : defaults.defaultRate;
  const shortcutInput = input.playbackShortcuts;
  const playbackShortcuts =
    shortcutInput && typeof shortcutInput === 'object' && !Array.isArray(shortcutInput)
      ? PLAYBACK_SHORTCUT_ACTIONS.reduce((result, action) => {
        const value = (shortcutInput as Record<string, unknown>)[action];
        result[action] = PLAYBACK_SHORTCUT_KEYS.includes(value as PlaybackShortcutKey)
          ? value as PlaybackShortcutKey
          : defaultPlaybackShortcuts[action];
        return result;
      }, {} as PlaybackShortcuts)
      : defaultPlaybackShortcuts;
  const defaultQuality = PLAYBACK_QUALITIES.includes(input.defaultQuality as PlaybackQuality)
    ? (input.defaultQuality as PlaybackQuality)
    : defaults.defaultQuality;
  const seekStep = PLAYBACK_SEEK_STEPS.includes(input.seekStep as PlaybackSeekStep)
    ? (input.seekStep as PlaybackSeekStep)
    : defaults.seekStep;
  const volume = typeof input.volume === 'number' && Number.isFinite(input.volume)
    ? Math.min(1, Math.max(0, input.volume))
    : defaults.volume;
  // Older builds stored this preference as autoCheckUpdates; keep a saved "off" choice.
  const autoUpdate = typeof input.autoUpdate === 'boolean'
    ? input.autoUpdate
    : typeof input.autoCheckUpdates === 'boolean'
    ? input.autoCheckUpdates
    : defaults.autoUpdate;
  const updateContentTiming = updateContentTimings.includes(
      input.updateContentTiming as UpdateContentTiming,
    )
    ? (input.updateContentTiming as UpdateContentTiming)
    : defaults.updateContentTiming;
  return {
    theme,
    mobileNavStyle,
    defaultAspect,
    language,
    autoplayNext: pick('autoplayNext'),
    autoplayNextSeason: pick('autoplayNextSeason'),
    backgroundPlayback: pick('backgroundPlayback'),
    rememberPosition: pick('rememberPosition'),
    defaultQuality,
    defaultRate,
    seekStep,
    rememberVolume: pick('rememberVolume'),
    volume,
    quietWatching: pick('quietWatching'),
    playbackShortcuts,
    autoUpdate,
    updateContentTiming,
    diagnosticsReporting: pick('diagnosticsReporting'),
  };
};

/** The storage slice this module needs; the host implementation is the app's device storage. */
export interface SettingsStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

export interface SettingsOptions {
  storage?: SettingsStorage;
  /** Applying appearance is the host's job; tests can observe it without a native window. */
  applyColorScheme?: (theme: ThemeMode) => void;
  /** Applying the language is the host's job; tests can observe it without a native surface. */
  applyLocale?: (value: LanguagePreference) => void;
  /**
   * Tells the host whether diagnostics reporting is on. Resolving keeps the preference; a
   * rejection (or a non-boolean answer) leaves it unchanged and reports the row's error.
   */
  applyDiagnosticsConsent?: (enabled: boolean) => Promise<boolean>;
  /** Mobile keeps auto-update opt-in so the first update needs an explicit download action. */
  defaultAutoUpdate?: boolean;
}

export interface Settings {
  readonly theme: Accessor<ThemeMode>;
  readonly mobileNavStyle: Accessor<MobileNavStyle>;
  readonly defaultAspect: Accessor<PlaybackAspect>;
  readonly language: Accessor<LanguagePreference>;
  readonly autoplayNext: Accessor<boolean>;
  readonly autoplayNextSeason: Accessor<boolean>;
  readonly backgroundPlayback: Accessor<boolean>;
  readonly rememberPosition: Accessor<boolean>;
  readonly defaultQuality: Accessor<PlaybackQuality>;
  readonly defaultRate: Accessor<PlaybackRate>;
  readonly seekStep: Accessor<PlaybackSeekStep>;
  readonly rememberVolume: Accessor<boolean>;
  readonly volume: Accessor<number>;
  readonly quietWatching: Accessor<boolean>;
  readonly playbackShortcuts: Accessor<PlaybackShortcuts>;
  readonly autoUpdate: Accessor<boolean>;
  readonly updateContentTiming: Accessor<UpdateContentTiming>;
  readonly diagnosticsReporting: Accessor<boolean>;
  /** True once stored values (or their absence) were read; writes wait for it. */
  readonly loaded: Accessor<boolean>;
  /** Last read or write failure, shown next to the setting it affects. */
  readonly error: Accessor<string>;
  /** The preference whose save failed, or undefined when the failure is a read. */
  readonly failedKey: Accessor<keyof Preferences | undefined>;
  setTheme(theme: ThemeMode): void;
  setMobileNavStyle(value: MobileNavStyle): void;
  setDefaultAspect(value: PlaybackAspect): void;
  setLanguage(value: LanguagePreference): void;
  setAutoplayNext(value: boolean): void;
  setAutoplayNextSeason(value: boolean): void;
  setBackgroundPlayback(value: boolean): void;
  setRememberPosition(value: boolean): void;
  setDefaultQuality(value: PlaybackQuality): void;
  setDefaultRate(value: PlaybackRate): void;
  setSeekStep(value: PlaybackSeekStep): void;
  setRememberVolume(value: boolean): void;
  setVolume(value: number): void;
  setQuietWatching(value: boolean): void;
  setPlaybackShortcut(action: PlaybackShortcutAction, key: PlaybackShortcutKey): void;
  resetPlaybackShortcuts(): void;
  setAutoUpdate(value: boolean): void;
  setUpdateContentTiming(value: UpdateContentTiming): void;
  /**
   * Turns diagnostics reporting on or off, asking the host first: a host that refuses leaves
   * the stored preference as it was, so the surface never shows a state the host did not take.
   */
  setDiagnosticsReporting(value: boolean): Promise<boolean>;
  /** True while every preference equals its default, so a reset cannot pretend to act. */
  isDefault(): boolean;
  reset(): void;
  /** Reads again after a failed read, or retries the latest failed write. */
  retry(): void;
  /** Resolves after the queued writes settle, so shutdown does not drop a preference. */
  flush(): Promise<void>;
}

/**
 * One installation's real preferences: device storage is the only source, and the
 * surface never claims success the storage did not confirm.
 */
export function createSettings(options: SettingsOptions = {}): Settings {
  const storage = options.storage ?? Storage;
  const applyColorScheme = options.applyColorScheme ?? setColorScheme;
  const applyLocale = options.applyLocale ?? applyLanguage;
  const applyDiagnosticsConsent = options.applyDiagnosticsConsent;
  const defaults: Preferences = {
    ...defaultPreferences,
    autoUpdate: options.defaultAutoUpdate ?? defaultPreferences.autoUpdate,
  };
  const theme = signal<ThemeMode>(defaults.theme);
  const mobileNavStyle = signal<MobileNavStyle>(defaults.mobileNavStyle);
  const defaultAspect = signal<PlaybackAspect>(defaults.defaultAspect);
  const language = signal<LanguagePreference>(defaults.language);
  const autoplayNext = signal(defaults.autoplayNext);
  const autoplayNextSeason = signal(defaults.autoplayNextSeason);
  const backgroundPlayback = signal(defaults.backgroundPlayback);
  let confirmed = defaults;
  let retryValues: Partial<Preferences> = {};
  const rememberPosition = signal(defaults.rememberPosition);
  const defaultQuality = signal<PlaybackQuality>(defaults.defaultQuality);
  const defaultRate = signal<PlaybackRate>(defaults.defaultRate);
  const seekStep = signal<PlaybackSeekStep>(defaults.seekStep);
  const rememberVolume = signal(defaults.rememberVolume);
  const volume = signal(defaults.volume);
  const quietWatching = signal(defaults.quietWatching);
  const playbackShortcuts = signal<PlaybackShortcuts>({ ...defaultPlaybackShortcuts });
  const autoUpdate = signal(defaults.autoUpdate);
  const updateContentTiming = signal(defaults.updateContentTiming);
  const diagnosticsReporting = signal(defaults.diagnosticsReporting);
  const loaded = signal(false);
  const error = signal<LocalizedText | undefined>(undefined);
  /** A failed read keeps its own state so writes never mistake defaults for saved values. */
  const loadFailed = signal(false);
  /** Which preference the last save failure belongs to, so the row can own the message. */
  const failedKey = signal<keyof Preferences | undefined>(undefined);
  let writes = Promise.resolve();
  let revision = 0;
  let disposed = false;

  const current = (): Preferences => ({
    theme: theme(),
    mobileNavStyle: mobileNavStyle(),
    defaultAspect: defaultAspect(),
    language: language(),
    autoplayNext: autoplayNext(),
    autoplayNextSeason: autoplayNextSeason(),
    backgroundPlayback: backgroundPlayback(),
    rememberPosition: rememberPosition(),
    defaultQuality: defaultQuality(),
    defaultRate: defaultRate(),
    seekStep: seekStep(),
    rememberVolume: rememberVolume(),
    volume: volume(),
    quietWatching: quietWatching(),
    playbackShortcuts: playbackShortcuts(),
    autoUpdate: autoUpdate(),
    updateContentTiming: updateContentTiming(),
    diagnosticsReporting: diagnosticsReporting(),
  });
  const apply = (values: Preferences) => {
    theme.set(values.theme);
    mobileNavStyle.set(values.mobileNavStyle);
    defaultAspect.set(values.defaultAspect);
    language.set(values.language);
    autoplayNext.set(values.autoplayNext);
    autoplayNextSeason.set(values.autoplayNextSeason);
    backgroundPlayback.set(values.backgroundPlayback);
    rememberPosition.set(values.rememberPosition);
    defaultQuality.set(values.defaultQuality);
    defaultRate.set(values.defaultRate);
    seekStep.set(values.seekStep);
    rememberVolume.set(values.rememberVolume);
    volume.set(values.volume);
    quietWatching.set(values.quietWatching);
    playbackShortcuts.set({ ...values.playbackShortcuts });
    autoUpdate.set(values.autoUpdate);
    updateContentTiming.set(values.updateContentTiming);
    diagnosticsReporting.set(values.diagnosticsReporting);
  };
  const preferenceKeys = Object.keys(defaults) as (keyof Preferences)[];
  const sameValue = (left: Preferences[keyof Preferences], right: Preferences[keyof Preferences]) =>
    JSON.stringify(left) === JSON.stringify(right);
  const persist = (key?: keyof Preferences, values = current()) => {
    // After a failed read the values in memory are defaults, not what the user saved: writing
    // them back would silently replace stored preferences. The read must succeed first.
    if (!loaded() || loadFailed()) return;
    const owned = ++revision;
    const raw = JSON.stringify(values);
    writes = writes.then(async () => {
      try {
        await storage.setItem(SETTINGS_STORAGE_KEY, raw);
        confirmed = values;
        if (owned === revision) {
          backgroundPlayback.set(values.backgroundPlayback);
          for (const field of preferenceKeys) {
            const failed = retryValues[field];
            if (failed !== undefined && sameValue(failed, values[field])) delete retryValues[field];
          }
          const remaining = preferenceKeys.filter((field) => retryValues[field] !== undefined);
          if (remaining.length) {
            const owner = failedKey();
            failedKey.set(owner && remaining.includes(owner) ? owner : remaining[0]);
            error.set(text('settings.error.saveFailed'));
          } else {
            error.set(undefined);
            failedKey.set(undefined);
          }
        }
      } catch {
        if (owned === revision) {
          for (const field of preferenceKeys) {
            if (!sameValue(values[field], confirmed[field])) {
              retryValues = { ...retryValues, [field]: values[field] };
            }
          }
          batch(() => {
            backgroundPlayback.set(confirmed.backgroundPlayback);
            failedKey.set(key);
            error.set(text('settings.error.saveFailed'));
          });
        }
      }
    });
  };
  const change = <K extends keyof Preferences>(key: K, value: Preferences[K]) => {
    delete retryValues[key];
    // Apply for this session so the control answers, but never persist over an unread store.
    apply({ ...current(), [key]: value });
    if (key === 'theme') applyColorScheme(value as ThemeMode);
    if (key === 'language') applyLocale(value as LanguagePreference);
    if (loadFailed()) error.set(text('settings.error.readFailedChange'));
    persist(key);
  };
  /**
   * Tells the host the stored choice after a read. The host owns the reporter and starts with
   * none, so a consent saved in an earlier session has to be replayed or it silently lapses.
   */
  const replayConsent = (on: boolean) => {
    if (!applyDiagnosticsConsent) return;
    // A host that refuses is not a read failure: the app keeps showing what the user chose,
    // but nothing is reported, which is the safe side of a disagreement.
    void applyDiagnosticsConsent(on).catch(() => undefined);
  };
  const load = async () => {
    try {
      const raw = await storage.getItem(SETTINGS_STORAGE_KEY);
      if (disposed) return;
      error.set(undefined);
      loadFailed.set(false);
      if (!raw) {
        applyColorScheme(theme());
        applyLocale(language());
        replayConsent(diagnosticsReporting());
        loaded.set(true);
        return;
      }
      const stored = readPreferences(JSON.parse(raw), defaults);
      if (!stored) {
        error.set(text('settings.error.unrecognized'));
        applyColorScheme(theme());
        applyLocale(language());
        replayConsent(diagnosticsReporting());
        loaded.set(true);
        return;
      }
      apply(stored);
      confirmed = stored;
      retryValues = {};
      applyColorScheme(stored.theme);
      applyLocale(stored.language);
      replayConsent(stored.diagnosticsReporting);
      loaded.set(true);
    } catch {
      if (disposed) return;
      error.set(text('settings.error.readFailed'));
      loadFailed.set(true);
      applyColorScheme(theme());
      applyLocale(language());
      replayConsent(diagnosticsReporting());
      loaded.set(true);
    }
  };
  cleanup(() => {
    disposed = true;
    revision++;
  });
  effect(() => {
    untracked(() => void load());
  });
  // Report sites live in feature modules far from here; they read this one signal.
  bindDiagnosticsConsent(() => diagnosticsReporting());
  return {
    theme: () => theme(),
    mobileNavStyle: () => mobileNavStyle(),
    defaultAspect: () => defaultAspect(),
    language: () => language(),
    autoplayNext: () => autoplayNext(),
    autoplayNextSeason: () => autoplayNextSeason(),
    backgroundPlayback: () => backgroundPlayback(),
    rememberPosition: () => rememberPosition(),
    defaultQuality: () => defaultQuality(),
    defaultRate: () => defaultRate(),
    seekStep: () => seekStep(),
    rememberVolume: () => rememberVolume(),
    volume: () => volume(),
    quietWatching: () => quietWatching(),
    playbackShortcuts: () => playbackShortcuts(),
    autoUpdate: () => autoUpdate(),
    updateContentTiming: () => updateContentTiming(),
    diagnosticsReporting: () => diagnosticsReporting(),
    loaded: () => loaded(),
    error: () => resolveText(error()),
    failedKey: () => failedKey(),
    setTheme(value) {
      change('theme', value);
    },
    setMobileNavStyle(value) {
      change('mobileNavStyle', value);
    },
    setDefaultAspect(value) {
      change('defaultAspect', value);
    },
    setLanguage(value) {
      change('language', value);
    },
    setAutoplayNext(value) {
      change('autoplayNext', value);
    },
    setAutoplayNextSeason(value) {
      change('autoplayNextSeason', value);
    },
    setBackgroundPlayback(value) {
      change('backgroundPlayback', value);
    },
    setRememberPosition(value) {
      change('rememberPosition', value);
    },
    setDefaultQuality(value) {
      change('defaultQuality', value);
    },
    setDefaultRate(value) {
      change('defaultRate', value);
    },
    setSeekStep(value) {
      change('seekStep', value);
    },
    setRememberVolume(value) {
      change('rememberVolume', value);
    },
    setVolume(value) {
      if (!Number.isFinite(value)) return;
      change('volume', Math.min(1, Math.max(0, value)));
    },
    setQuietWatching(value) {
      change('quietWatching', value);
    },
    setPlaybackShortcut(action, key) {
      const current = playbackShortcuts();
      if (current[action] === key) return;
      if (
        PLAYBACK_SHORTCUT_ACTIONS.some((candidate) =>
          candidate !== action && current[candidate] === key
        )
      ) {
        return;
      }
      change('playbackShortcuts', { ...current, [action]: key });
    },
    resetPlaybackShortcuts() {
      if (
        PLAYBACK_SHORTCUT_ACTIONS.every((action) =>
          playbackShortcuts()[action] === defaultPlaybackShortcuts[action]
        )
      ) {
        return;
      }
      change('playbackShortcuts', { ...defaultPlaybackShortcuts });
    },
    setAutoUpdate(value) {
      change('autoUpdate', value);
    },
    setUpdateContentTiming(value) {
      if (!updateContentTimings.includes(value)) return;
      change('updateContentTiming', value);
    },
    async setDiagnosticsReporting(value) {
      // The host owns the reporter, so it answers first: a refusal must not look like consent.
      if (applyDiagnosticsConsent) {
        try {
          const taken = await applyDiagnosticsConsent(value);
          if (!taken) {
            failedKey.set('diagnosticsReporting');
            error.set(text('settings.error.diagnosticsRefused'));
            return false;
          }
        } catch {
          failedKey.set('diagnosticsReporting');
          error.set(text('settings.error.diagnosticsFailed'));
          return false;
        }
      }
      change('diagnosticsReporting', value);
      return true;
    },
    isDefault() {
      const values = current();
      return (Object.keys(defaults) as (keyof Preferences)[]).every((key) => {
        if (key === 'playbackShortcuts') {
          return PLAYBACK_SHORTCUT_ACTIONS.every(
            (action) => values.playbackShortcuts[action] === defaultPlaybackShortcuts[action],
          );
        }
        return values[key] === defaults[key];
      });
    },
    reset() {
      retryValues = {};
      apply(defaults);
      applyColorScheme(defaults.theme);
      applyLocale(defaults.language);
      persist();
    },
    retry() {
      // A failed read must be read again, never turned into a write of the defaults: that would
      // overwrite a saved preference the user never touched. Only a failed save republishes.
      if (!loaded() || loadFailed()) {
        loaded.set(false);
        revision++;
        void load();
        return;
      }
      const values = { ...current(), ...retryValues };
      retryValues = {};
      apply(values);
      error.set(undefined);
      persist(failedKey(), values);
    },
    flush() {
      return writes;
    },
  };
}
