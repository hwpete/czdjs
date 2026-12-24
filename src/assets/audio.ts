import type {
  Platform,
  PlatformAudioHandle,
  PlatformSubscription,
} from "../platform/types.ts";
import { createResourceCatalog } from "./manifest.ts";
import type { ResourceCatalog } from "./manifest.ts";
import type { AudioEventMeta } from "./types.ts";

export interface AudioSettings {
  readonly music: boolean;
  readonly sfx: boolean;
  readonly musicVolume: number;
  readonly sfxVolume: number;
}

export interface AudioNotice {
  readonly code: "audio_muted";
  readonly message: string;
}

export type AudioSkipReason =
  | "disabled"
  | "deduped"
  | "max_instances"
  | "locked"
  | "hidden"
  | "muted"
  | "already_playing";

export type AudioPlayResult =
  | {
      readonly ok: true;
      readonly played: true;
      readonly event: string;
      readonly bus: "music" | "sfx";
    }
  | {
      readonly ok: true;
      readonly played: false;
      readonly event: string;
      readonly reason: AudioSkipReason;
    }
  | {
      readonly ok: false;
      readonly code: "unknown_event" | "platform_failure" | "invalid_bus";
      readonly event: string;
      readonly message: string;
    };

export interface AudioServiceState {
  readonly unlocked: boolean;
  readonly hidden: boolean;
  readonly muted: boolean;
  readonly settings: AudioSettings;
  readonly desiredBgm: string | null;
  readonly activeSfx: readonly string[];
  readonly preloadedSfx: readonly string[];
  readonly noticeCount: number;
  readonly lastNotice: AudioNotice | null;
}

export interface AudioServiceOptions {
  readonly platform: Platform;
  readonly catalog?: ResourceCatalog;
  readonly settings?: Partial<AudioSettings>;
  readonly now?: () => number;
  readonly onNotice?: (notice: AudioNotice) => void;
}

export interface AudioService {
  unlock(): void;
  playMusic(eventName: string): AudioPlayResult;
  stopMusic(): void;
  preloadSfx(eventName: string): void;
  releaseSfx(eventName: string): void;
  playSfx(eventName: string): AudioPlayResult;
  stopAllSfx(): void;
  setSettings(patch: Partial<AudioSettings>): void;
  getSettings(): AudioSettings;
  getState(): AudioServiceState;
  dispose(): void;
}

const DEFAULT_SETTINGS: AudioSettings = Object.freeze({
  music: true,
  sfx: true,
  musicVolume: 100,
  sfxVolume: 100,
});

const MUSIC_BUS_GAIN = 0.8;
const MUTED_NOTICE: AudioNotice = Object.freeze({
  code: "audio_muted",
  message: "音频加载失败，已静音",
});

function clampVolume(value: number): number {
  if (!Number.isFinite(value)) {
    return 100;
  }
  return Math.max(0, Math.min(100, value));
}

interface ActiveSfx {
  readonly instanceId: number;
  readonly event: AudioEventMeta;
  readonly startedAt: number;
  readonly handle: PlatformAudioHandle;
  readonly errorSubscription: PlatformSubscription | null;
}

interface PreloadedSfx {
  readonly event: AudioEventMeta;
  readonly handle: PlatformAudioHandle;
  readonly errorSubscription: PlatformSubscription | null;
}

export function createAudioService(options: AudioServiceOptions): AudioService {
  const { platform } = options;
  const catalog = options.catalog ?? createResourceCatalog();
  const now = options.now ?? Date.now;

  let settings: AudioSettings = Object.freeze({
    music: options.settings?.music ?? DEFAULT_SETTINGS.music,
    sfx: options.settings?.sfx ?? DEFAULT_SETTINGS.sfx,
    musicVolume: clampVolume(
      options.settings?.musicVolume ?? DEFAULT_SETTINGS.musicVolume,
    ),
    sfxVolume: clampVolume(
      options.settings?.sfxVolume ?? DEFAULT_SETTINGS.sfxVolume,
    ),
  });

  let unlocked = false;
  let hidden = false;
  let muted = false;
  let noticeCount = 0;
  let lastNotice: AudioNotice | null = null;
  let desiredBgm: string | null = null;
  let bgmHandle: PlatformAudioHandle | null = null;
  let bgmEvent: AudioEventMeta | null = null;
  let bgmErrorSubscription: PlatformSubscription | null = null;
  let nextInstanceId = 1;
  let activeSfx: ActiveSfx[] = [];
  const preloadedSfx = new Map<string, PreloadedSfx>();
  const lastPlayedAt = new Map<string, number>();
  let disposed = false;
  let lifecycleSubscription: PlatformSubscription | null = null;

  const notifyMutedOnce = (): void => {
    if (noticeCount > 0) {
      return;
    }
    noticeCount = 1;
    lastNotice = MUTED_NOTICE;
    options.onNotice?.(MUTED_NOTICE);
  };

  const destroyBgm = (): void => {
    bgmErrorSubscription?.dispose();
    bgmErrorSubscription = null;
    if (bgmHandle) {
      try {
        bgmHandle.stop();
      } catch {
        // Best-effort cleanup; degradation never throws.
      }
      bgmHandle.destroy();
      bgmHandle = null;
    }
    bgmEvent = null;
  };

  const destroySfx = (instance: ActiveSfx): void => {
    instance.errorSubscription?.dispose();
    try {
      instance.handle.stop();
    } catch {
      // Best-effort cleanup.
    }
    instance.handle.destroy();
  };

  const clearActiveSfx = (): void => {
    for (const instance of activeSfx) {
      destroySfx(instance);
    }
    activeSfx = [];
  };

  const destroyPreloaded = (entry: PreloadedSfx): void => {
    entry.errorSubscription?.dispose();
    try {
      entry.handle.stop();
    } catch {
      // Best-effort cleanup; preloaded handles are never audible until play().
    }
    entry.handle.destroy();
  };

  const clearPreloadedSfx = (): void => {
    for (const entry of preloadedSfx.values()) {
      destroyPreloaded(entry);
    }
    preloadedSfx.clear();
  };

  const degrade = (): void => {
    const wasMuted = muted;
    muted = true;
    destroyBgm();
    clearPreloadedSfx();
    clearActiveSfx();
    if (!wasMuted) {
      notifyMutedOnce();
    }
  };

  const startBgm = (eventName: string): AudioPlayResult => {
    const event = catalog.getAudioEvent(eventName);
    if (!event) {
      return {
        ok: false,
        code: "unknown_event",
        event: eventName,
        message: `unknown audio event: ${eventName}`,
      };
    }
    if (event.bus !== "music") {
      return {
        ok: false,
        code: "invalid_bus",
        event: eventName,
        message: `event is not a music event: ${eventName}`,
      };
    }
    if (!settings.music) {
      return { ok: true, played: false, event: eventName, reason: "disabled" };
    }
    if (muted) {
      return { ok: true, played: false, event: eventName, reason: "muted" };
    }
    if (hidden) {
      return { ok: true, played: false, event: eventName, reason: "hidden" };
    }
    if (!unlocked) {
      return { ok: true, played: false, event: eventName, reason: "locked" };
    }
    if (bgmHandle && bgmEvent?.event === eventName) {
      return {
        ok: true,
        played: false,
        event: eventName,
        reason: "already_playing",
      };
    }

    destroyBgm();
    const created = platform.audio.createAudio({
      src: event.path,
      loop: event.loop,
      autoplay: false,
      volume: MUSIC_BUS_GAIN * (settings.musicVolume / 100),
    });
    if (!created.ok) {
      degrade();
      return {
        ok: false,
        code: "platform_failure",
        event: eventName,
        message: created.message,
      };
    }
    const handle = created.value;
    const errorSubscription = handle.onError(() => {
      degrade();
    });
    const played = handle.play();
    if (!played.ok) {
      errorSubscription.ok && errorSubscription.value.dispose();
      handle.destroy();
      degrade();
      return {
        ok: false,
        code: "platform_failure",
        event: eventName,
        message: played.message,
      };
    }
    bgmHandle = handle;
    bgmEvent = event;
    bgmErrorSubscription = errorSubscription.ok ? errorSubscription.value : null;
    return { ok: true, played: true, event: eventName, bus: "music" };
  };

  const pruneExpiredSfx = (at: number): void => {
    const remaining: ActiveSfx[] = [];
    for (const instance of activeSfx) {
      if (at - instance.startedAt >= instance.event.durationMs) {
        instance.errorSubscription?.dispose();
        instance.handle.destroy();
      } else {
        remaining.push(instance);
      }
    }
    activeSfx = remaining;
  };

  const releaseSfxEntries = (eventName: string): void => {
    const cached = preloadedSfx.get(eventName);
    if (cached) {
      preloadedSfx.delete(eventName);
      destroyPreloaded(cached);
    }
    const remaining: ActiveSfx[] = [];
    for (const instance of activeSfx) {
      if (instance.event.event === eventName) {
        destroySfx(instance);
      } else {
        remaining.push(instance);
      }
    }
    activeSfx = remaining;
  };

  const service: AudioService = {
    unlock() {
      if (disposed || unlocked) {
        return;
      }
      unlocked = true;
      if (desiredBgm && !hidden && !muted && settings.music) {
        startBgm(desiredBgm);
      }
    },

    playMusic(eventName) {
      const event = catalog.getAudioEvent(eventName);
      if (!event) {
        return {
          ok: false,
          code: "unknown_event",
          event: eventName,
          message: `unknown audio event: ${eventName}`,
        };
      }
      if (event.bus !== "music") {
        return {
          ok: false,
          code: "invalid_bus",
          event: eventName,
          message: `event is not a music event: ${eventName}`,
        };
      }
      if (disposed) {
        return {
          ok: false,
          code: "platform_failure",
          event: eventName,
          message: "audio service has been disposed",
        };
      }
      desiredBgm = eventName;
      return startBgm(eventName);
    },

    stopMusic() {
      desiredBgm = null;
      destroyBgm();
    },

    preloadSfx(eventName) {
      if (disposed) {
        return;
      }
      const event = catalog.getAudioEvent(eventName);
      if (!event || event.bus !== "sfx") {
        return;
      }
      if (!settings.sfx || muted || hidden) {
        return;
      }
      if (preloadedSfx.has(eventName)) {
        return;
      }
      const created = platform.audio.createAudio({
        src: event.path,
        loop: false,
        autoplay: false,
        volume: settings.sfxVolume / 100,
      });
      if (!created.ok) {
        degrade();
        return;
      }
      const handle = created.value;
      const errorSubscription = handle.onError(() => {
        preloadedSfx.delete(eventName);
        degrade();
      });
      preloadedSfx.set(eventName, {
        event,
        handle,
        errorSubscription: errorSubscription.ok ? errorSubscription.value : null,
      });
    },

    releaseSfx(eventName) {
      if (disposed) {
        return;
      }
      releaseSfxEntries(eventName);
    },

    playSfx(eventName) {
      const event = catalog.getAudioEvent(eventName);
      if (!event) {
        return {
          ok: false,
          code: "unknown_event",
          event: eventName,
          message: `unknown audio event: ${eventName}`,
        };
      }
      if (event.bus !== "sfx") {
        return {
          ok: false,
          code: "invalid_bus",
          event: eventName,
          message: `event is not a sfx event: ${eventName}`,
        };
      }
      if (disposed) {
        return {
          ok: false,
          code: "platform_failure",
          event: eventName,
          message: "audio service has been disposed",
        };
      }
      if (!settings.sfx) {
        return { ok: true, played: false, event: eventName, reason: "disabled" };
      }
      if (muted) {
        return { ok: true, played: false, event: eventName, reason: "muted" };
      }
      if (hidden) {
        return { ok: true, played: false, event: eventName, reason: "hidden" };
      }

      const at = now();
      pruneExpiredSfx(at);
      const last = lastPlayedAt.get(eventName);
      if (last !== undefined && at - last < event.dedupeMs) {
        return { ok: true, played: false, event: eventName, reason: "deduped" };
      }

      if (event.preempt) {
        const victims = activeSfx.filter(
          (instance) => instance.event.priority < event.priority,
        );
        if (victims.length > 0) {
          activeSfx = activeSfx.filter(
            (instance) => !victims.includes(instance),
          );
          for (const victim of victims) {
            destroySfx(victim);
          }
        }
      }

      const sameEvent = activeSfx.filter(
        (instance) => instance.event.event === eventName,
      );
      if (sameEvent.length >= event.maxInstances) {
        let victim: ActiveSfx | null = null;
        if (event.maxInstances === 1 || event.preempt) {
          for (const instance of sameEvent) {
            if (
              !victim ||
              instance.startedAt < victim.startedAt ||
              (instance.startedAt === victim.startedAt &&
                instance.instanceId < victim.instanceId)
            ) {
              victim = instance;
            }
          }
        }
        if (!victim) {
          return {
            ok: true,
            played: false,
            event: eventName,
            reason: "max_instances",
          };
        }
        activeSfx = activeSfx.filter((instance) => instance !== victim);
        destroySfx(victim);
      }

      const preloaded = preloadedSfx.get(eventName);
      if (preloaded) {
        preloadedSfx.delete(eventName);
        const played = preloaded.handle.play();
        if (!played.ok) {
          destroyPreloaded(preloaded);
          degrade();
          return {
            ok: false,
            code: "platform_failure",
            event: eventName,
            message: played.message,
          };
        }
        activeSfx.push({
          instanceId: nextInstanceId,
          event: preloaded.event,
          startedAt: at,
          handle: preloaded.handle,
          errorSubscription: preloaded.errorSubscription,
        });
        nextInstanceId += 1;
        lastPlayedAt.set(eventName, at);
        return { ok: true, played: true, event: eventName, bus: "sfx" };
      }

      const created = platform.audio.createAudio({
        src: event.path,
        loop: false,
        autoplay: false,
        volume: settings.sfxVolume / 100,
      });
      if (!created.ok) {
        degrade();
        return {
          ok: false,
          code: "platform_failure",
          event: eventName,
          message: created.message,
        };
      }
      const handle = created.value;
      const errorSubscription = handle.onError(() => {
        degrade();
      });
      const played = handle.play();
      if (!played.ok) {
        errorSubscription.ok && errorSubscription.value.dispose();
        handle.destroy();
        degrade();
        return {
          ok: false,
          code: "platform_failure",
          event: eventName,
          message: played.message,
        };
      }
      activeSfx.push({
        instanceId: nextInstanceId,
        event,
        startedAt: at,
        handle,
        errorSubscription: errorSubscription.ok ? errorSubscription.value : null,
      });
      nextInstanceId += 1;
      lastPlayedAt.set(eventName, at);
      return { ok: true, played: true, event: eventName, bus: "sfx" };
    },

    stopAllSfx() {
      clearActiveSfx();
    },

    setSettings(patch) {
      const next: AudioSettings = {
        music: patch.music ?? settings.music,
        sfx: patch.sfx ?? settings.sfx,
        musicVolume: clampVolume(patch.musicVolume ?? settings.musicVolume),
        sfxVolume: clampVolume(patch.sfxVolume ?? settings.sfxVolume),
      };
      const musicChanged = next.music !== settings.music;
      settings = Object.freeze(next);

      if (musicChanged) {
        if (!settings.music) {
          destroyBgm();
        } else if (desiredBgm && unlocked && !hidden && !muted) {
          startBgm(desiredBgm);
        }
      }
      if (!settings.sfx) {
        clearPreloadedSfx();
        clearActiveSfx();
      }
    },

    getSettings() {
      return settings;
    },

    getState() {
      return Object.freeze({
        unlocked,
        hidden,
        muted,
        settings,
        desiredBgm,
        activeSfx: Object.freeze(activeSfx.map((instance) => instance.event.event)),
        preloadedSfx: Object.freeze([...preloadedSfx.keys()]),
        noticeCount,
        lastNotice,
      });
    },

    dispose() {
      if (disposed) {
        return;
      }
      disposed = true;
      lifecycleSubscription?.dispose();
      lifecycleSubscription = null;
      destroyBgm();
      clearPreloadedSfx();
      clearActiveSfx();
    },
  };

  const hideResult = platform.lifecycle.onHide(() => {
    if (disposed || hidden) {
      return;
    }
    hidden = true;
    if (bgmHandle) {
      bgmHandle.pause();
    }
    clearPreloadedSfx();
    clearActiveSfx();
  });
  const showResult = platform.lifecycle.onShow(() => {
    if (disposed || !hidden) {
      return;
    }
    hidden = false;
    if (desiredBgm && settings.music && !muted && unlocked) {
      if (bgmHandle && bgmEvent?.event === desiredBgm) {
        const resumed = bgmHandle.play();
        if (!resumed.ok) {
          degrade();
        }
      } else {
        startBgm(desiredBgm);
      }
    }
  });

  if (hideResult.ok && showResult.ok) {
    const hideSub = hideResult.value;
    const showSub = showResult.value;
    lifecycleSubscription = {
      dispose() {
        hideSub.dispose();
        showSub.dispose();
      },
    };
  } else {
    if (hideResult.ok) {
      hideResult.value.dispose();
    }
    if (showResult.ok) {
      showResult.value.dispose();
    }
  }

  return service;
}
