import { createApp } from "../app/index.ts";
import type { AppShell, FrameScheduler } from "../app/index.ts";
import { APP_VERSION } from "../app/version.ts";
import {
  RUNTIME_RESOURCE_MANIFEST,
  createAudioService,
  createResourceCatalog,
  createVibrationService,
} from "../assets/index.ts";
import type { AudioService } from "../assets/index.ts";
import type { VibrationService } from "../assets/index.ts";
import { runBootLoad } from "../core/boot/index.ts";
import type { BootLoadSources } from "../core/boot/index.ts";
import { createBarracksConfig } from "../core/barracks/index.ts";
import { BOOT_PAGE_ID } from "../core/boot/constants.ts";
import { createTechConfig } from "../core/tech/index.ts";
import { createAiController } from "../core/ai/index.ts";
import type { AiController, AiMatchPort } from "../core/ai/index.ts";
import { AI_LOCK_DELAY_AFTER_PLAYER_MS, createMatch } from "../core/match/index.ts";
import type {
  MatchController,
  MatchLockResult,
  MatchTechCommit,
} from "../core/match/index.ts";
import { createMetaCatalog, createMetaService } from "../core/meta/index.ts";
import type { MetaService } from "../core/meta/index.ts";
import { INITIAL_UNLOCKED_GENERALS, createSaveStore } from "../core/save/index.ts";
import type { SaveStore } from "../core/save/index.ts";
import type {
  Platform,
  PlatformSystemInfo,
} from "../platform/types.ts";
import {
  BATTLE_ENTRY_MS,
  BATTLE_OPENING_MS,
  BATTLE_PAGE_ID,
  DEX_PAGE_ID,
  HOME_PAGE_ID,
  LOADOUT_PAGE_ID,
  MATCH_PAGE_ID,
  PREP_PAGE_ID,
  PROFILE_PAGE_ID,
  RESULT_PAGE_ID,
  SETTINGS_PAGE_ID_VALUE,
  TECH_CHOICE_PAGE_ID,
  TECH_READONLY_PAGE_ID,
  createBattlePage,
  createBootPage,
  createHomePage,
  createLockRevealPage,
  createMatchPage,
  buildEnemyPreviewTokens,
  createPrepActionsPage,
  createPrepSession,
  createResultPage,
  createTechChoicePage,
  createTechReadonlyPage,
  openDexPage,
  openExitConfirm,
  openLoadoutPage,
  openProfilePage,
  openSettingsPage,
  REVEAL_PAGE_ID,
} from "../view/pages/index.ts";
import { createTheme } from "../view/ui/tokens.ts";
import type { UiArtRenderer } from "../view/ui/assets.ts";
import type { UiPreferences } from "../view/ui/tokens.ts";
import type {
  BattleCameraState,
  BattlePage,
  BootPage,
  BootRouteEvent,
  DexPage,
  HomeMatchEvent,
  HomePage,
  LockRevealPage,
  MatchEnterBattleEvent,
  MatchPage,
  MatchPhaseEvent,
  MatchCancelEvent,
  PrepActionEvent,
  PrepActionsPage,
  PrepSession,
  ResultPage,
  ResultReplayEvent,
  ResultReturnHomeEvent,
  ResultOpenDexEvent,
  TechChoicePage,
  TechReadonlyPage,
} from "../view/pages/index.ts";
import { createPlatformTextInput } from "../platform/keyboard.ts";
import { createPlatformClipboard } from "../platform/clipboard.ts";
import { createPlatformCapabilities } from "../core/platform-capabilities.ts";
import type { ProfileIdentityInput } from "../core/profile/index.ts";
import { createMatchTechSession } from "./adapters.ts";

export type GameTableRows = Readonly<
  Record<string, readonly Record<string, unknown>[]>
>;

export interface GameResources {
  loadAll(): Promise<{
    readonly failed: readonly {
      readonly code?: string;
      readonly id?: string;
      readonly message?: string;
    }[];
  }>;
}

export interface GameRuntimeOptions {
  readonly platform: Platform;
  readonly resources: GameResources;
  readonly tables: GameTableRows;
  readonly configVersion: string;
  readonly saveStore?: SaveStore;
  readonly systemInfo?: PlatformSystemInfo;
  readonly now?: () => number;
  readonly scheduler?: FrameScheduler;
  readonly matchSeed?: number;
  readonly sensitiveWords?: readonly string[];
  readonly onLog?: (message: string) => void;
  readonly onError?: (message: string) => void;
  readonly uiArt?: UiArtRenderer | null;
}

export interface GameRuntimePages {
  readonly boot: BootPage;
  readonly home: HomePage | null;
  readonly match: MatchPage | null;
  readonly prep: PrepActionsPage | null;
  readonly tech: TechChoicePage | null;
  readonly techReadonly: TechReadonlyPage | null;
  readonly reveal: LockRevealPage | null;
  readonly battle: BattlePage | null;
  readonly result: ResultPage | null;
  readonly dex: DexPage | null;
}

export interface GameRuntimeState {
  readonly app: ReturnType<AppShell["getState"]>;
  readonly boot: ReturnType<BootPage["getState"]>;
  readonly home: ReturnType<HomePage["getState"]> | null;
  readonly match: ReturnType<MatchPage["getState"]> | null;
  readonly prep: ReturnType<PrepActionsPage["getState"]> | null;
  readonly tech: ReturnType<TechChoicePage["getState"]> | null;
  readonly techReadonly: ReturnType<TechReadonlyPage["getState"]> | null;
  readonly reveal: ReturnType<LockRevealPage["getState"]> | null;
  readonly battle: ReturnType<BattlePage["getState"]> | null;
  readonly result: ReturnType<ResultPage["getState"]> | null;
  readonly session: {
    readonly active: boolean;
    readonly matchId: string | null;
    readonly matchSeed: number | null;
    readonly phase: string | null;
    readonly round: number | null;
    readonly selectedGeneralIds: readonly string[];
  };
}

export interface GameRuntime {
  readonly app: AppShell;
  readonly platform: Platform;
  readonly saveStore: SaveStore;
  readonly metaService: MetaService | null;
  readonly audioService: AudioService;
  readonly vibrationService: VibrationService;
  boot(): { readonly ok: boolean; readonly code?: string; readonly message?: string };
  getState(): GameRuntimeState;
  getPages(): GameRuntimePages;
  getMatch(): MatchController | null;
  flushRoutes(): void;
  showResultAgain(): boolean;
  dispose(): void;
}

const consoleScope = globalThis as unknown as {
  console?: {
    log?: (...values: unknown[]) => void;
    error?: (...values: unknown[]) => void;
  };
};

function defaultSeedFor(now: number, matchCounter: number): number {
  const base = Math.floor(Math.abs(now)) % 2147483647;
  return (base + matchCounter * 1009) % 2147483647 || 20261219;
}

export function createGameRuntime(options: GameRuntimeOptions): GameRuntime {
  const platform = options.platform;
  const log = options.onLog ?? ((message: string) => consoleScope.console?.log?.(message));
  const logError =
    options.onError ?? ((message: string) => consoleScope.console?.error?.(message));
  const rawNow = options.now ?? Date.now;
  const now = (): number => {
    const value = rawNow();
    return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
  };
  const systemInfoResult = options.systemInfo
    ? null
    : platform.canvas.getSystemInfo();
  const systemInfo: PlatformSystemInfo | undefined =
    options.systemInfo ??
    (systemInfoResult && systemInfoResult.ok ? systemInfoResult.value : undefined);
  if (systemInfo) {
    const capsule = systemInfo.capsule;
    log(
      `[CZDJS] systemInfo screen=${String(systemInfo.screenWidth ?? "?")}x${String(
        systemInfo.screenHeight ?? "?",
      )} pixelRatio=${String(systemInfo.pixelRatio ?? "?")} capsule=${
        capsule
          ? `${capsule.left},${capsule.top},${capsule.right},${capsule.bottom}`
          : "unavailable"
      }`,
    );
  }
  const dialogTheme = createTheme({});
  const tables = options.tables;
  const requestTextInput = createPlatformTextInput(platform);
  const clipboard = createPlatformClipboard(platform);
  const copyText = async (text: string): Promise<boolean> => {
    try {
      const result = await clipboard.setText(text);
      return result.ok;
    } catch {
      return false;
    }
  };
  let resolvedProfileIdentity: ProfileIdentityInput | null = null;
  let profileIdentityPromise: Promise<ProfileIdentityInput> | null = null;
  const resolveProfileIdentity = (): Promise<ProfileIdentityInput> => {
    if (resolvedProfileIdentity) {
      return Promise.resolve(resolvedProfileIdentity);
    }
    if (profileIdentityPromise) return profileIdentityPromise;
    const nickname =
      saveStore.getState()?.save?.player_profile?.nickname ?? "";
    let capability;
    try {
      capability = createPlatformCapabilities(platform, { now });
    } catch {
      resolvedProfileIdentity = Object.freeze({
        source: "local_default",
        nickname,
        avatarUrl: null,
        failure: Object.freeze({
          code: "failed",
          message: "platform capabilities unavailable",
        }),
      });
      return Promise.resolve(resolvedProfileIdentity);
    }
    profileIdentityPromise = capability
      .resolvePlayerIdentity({ nickname })
      .catch(() =>
        Object.freeze({
          source: "local_default" as const,
          nickname,
          avatarUrl: null,
          failure: Object.freeze({
            code: "failed",
            message: "resolvePlayerIdentity failed",
          }),
        }),
      )
      .then((result) => {
        resolvedProfileIdentity = Object.freeze({
          source: result.source,
          nickname: result.nickname,
          avatarUrl: result.avatarUrl,
          failure: result.failure,
        });
        return resolvedProfileIdentity;
      });
    return profileIdentityPromise;
  };
  const requestProfileIdentity = (
    onResolved: (identity: ProfileIdentityInput) => void,
  ): void => {
    if (resolvedProfileIdentity) {
      onResolved(resolvedProfileIdentity);
      return;
    }
    resolveProfileIdentity().then(
      (identity) => onResolved(identity),
      () => {
        // Resolution failures are cached as local-default identity above.
      },
    );
  };

  const saveStore =
    options.saveStore ??
    createSaveStore(platform, {
      configVersion: options.configVersion,
    });
  let metaLoadoutCatalog: ReturnType<typeof createMetaCatalog>["loadout"] | null =
    null;
  const metaService = (() => {
    try {
      const metaCatalog = createMetaCatalog(tables);
      metaLoadoutCatalog = metaCatalog.loadout;
      return createMetaService({
        store: saveStore,
        platform,
        catalog: metaCatalog,
      });
    } catch (error) {
      logError(
        `[CZDJS] meta service unavailable: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return null;
    }
  })();

  const resourceCatalog = createResourceCatalog(RUNTIME_RESOURCE_MANIFEST);
  const audioService = createAudioService({
    platform,
    catalog: resourceCatalog,
    now,
    onNotice(notice) {
      log(`[CZDJS] audio notice=${notice.code} message=${notice.message}`);
    },
  });
  const vibrationService = createVibrationService({ platform });

  const sfx = (event: string): void => {
    try {
      audioService.playSfx(event);
    } catch (error) {
      logError(
        `[CZDJS] sfx failed event=${event}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  };
  const music = (event: string): void => {
    try {
      audioService.playMusic(event);
    } catch (error) {
      logError(
        `[CZDJS] music failed event=${event}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  };
  const stopMusic = (): void => {
    try {
      audioService.stopMusic();
    } catch {
      // Best-effort audio control; gameplay never blocks on audio failure.
    }
  };
  const vibrate = (cue: "lock" | "formation" | "hit"): void => {
    try {
      vibrationService.vibrateCue(cue);
    } catch {
      // Best-effort haptics; visual feedback remains.
    }
  };

  const applySavedSettings = (): void => {
    const state = saveStore.getState();
    const saved = state?.save?.settings;
    if (!saved) return;
    audioService.setSettings({ music: saved.music, sfx: saved.sfx });
    vibrationService.setEnabled(saved.vibration);
  };

  const readUiPreferences = (): UiPreferences => {
    const saved = saveStore.getState()?.save?.settings;
    return {
      reducedMotion: saved?.reduced_effects === true,
      largeText: saved?.large_text === true,
      highContrast: saved?.high_contrast === true,
    };
  };

  const exitMiniProgram = (source: string): void => {
    const exited = platform.lifecycle.exitMiniProgram();
    if (!exited.ok) {
      logError(
        `[CZDJS] exitMiniProgram failed source=${source} code=${exited.code} message=${exited.message}`,
      );
    }
  };

  let app: AppShell;
  let bootPage: BootPage;
  let homePage: HomePage | null = null;
  let matchPage: MatchPage | null = null;
  let pendingMatchSeed: number | null = null;
  let prepPage: PrepActionsPage | null = null;
  let prepSession: PrepSession | null = null;
  let prepRound: number | null = null;
  let techPage: TechChoicePage | null = null;
  let techReadonlyPage: TechReadonlyPage | null = null;
  let techAutoOpenedRound: number | null = null;
  let revealPage: LockRevealPage | null = null;
  let revealRound: number | null = null;
  let battlePage: BattlePage | null = null;
  let battleRound: number | null = null;
  let battleFinishedHandled = false;
  let lastBattleCamera: BattleCameraState | null = null;
  let resultPage: ResultPage | null = null;
  let dexPage: DexPage | null = null;
  let exitConfirmOpen = false;
  let pendingReconcile = false;
  let disposed = false;

  let match: MatchController | null = null;
  let ai: AiController | null = null;
  let aiTurnRound: number | null = null;
  let matchId: string | null = null;
  let matchSeed: number | null = null;
  let selectedGeneralIds: readonly string[] = Object.freeze([]);
  let matchCounter = 0;
  let lastResult: ReturnType<MatchController["getResult"]> = null;

  let barracksConfig: ReturnType<typeof createBarracksConfig> | null = null;
  let techConfig: ReturnType<typeof createTechConfig> | null = null;
  const getBarracksConfig = () => {
    if (barracksConfig === null) {
      barracksConfig = createBarracksConfig(tables);
    }
    return barracksConfig;
  };
  const getTechConfig = () => {
    if (techConfig === null) {
      techConfig = createTechConfig(tables);
    }
    return techConfig;
  };

  const scheduleReconcile = (): void => {
    if (pendingReconcile || disposed) return;
    pendingReconcile = true;
    Promise.resolve().then(() => {
      pendingReconcile = false;
      if (!disposed) reconcile();
    });
  };

  const clearMatchPages = (): void => {
    prepPage = null;
    prepSession = null;
    prepRound = null;
    techPage = null;
    techReadonlyPage = null;
    revealPage = null;
    revealRound = null;
    battlePage = null;
    battleRound = null;
    battleFinishedHandled = false;
  };

  const clearMatchSession = (): void => {
    audioService.releaseSfx("battle_start");
    match = null;
    ai = null;
    aiTurnRound = null;
    techAutoOpenedRound = null;
    matchId = null;
    matchSeed = null;
    selectedGeneralIds = Object.freeze([]);
    lastResult = null;
    resultPage = null;
    lastBattleCamera = null;
    clearMatchPages();
  };

  const showHome = (): void => {
    const home = ensureHomePage();
    home.refresh();
    applySavedSettings();
    music("bgm_lobby");
    app.replacePage(home);
  };

  const returnHome = (): void => {
    clearMatchSession();
    const home = ensureHomePage();
    home.refresh();
    applySavedSettings();
    music("bgm_lobby");
    const stack = app.getState().pageStack;
    if (stack.includes(HOME_PAGE_ID) && app.getState().currentPageId !== HOME_PAGE_ID) {
      while (
        app.getState().currentPageId !== HOME_PAGE_ID &&
        app.getState().pageStack.length > 1
      ) {
        if (!app.popPage()) break;
      }
      if (app.getState().currentPageId !== HOME_PAGE_ID) {
        app.replacePage(home);
      }
      return;
    }
    if (app.getState().currentPageId !== HOME_PAGE_ID) {
      app.replacePage(home);
    }
  };

  const ensureHomePage = (): HomePage => {
    if (homePage) return homePage;
    homePage = createHomePage({
      app,
      tables,
      saveStore,
      systemInfo,
      now,
      onRequestTextInput: requestTextInput,
      onCopyText: copyText,
      resolveProfileIdentity: requestProfileIdentity,
      sensitiveWords: options.sensitiveWords,
      onStartMatch(event) {
        openMatchFromHome(event);
      },
      onExitConfirmed(event) {
        if (event.action === "confirm") {
          exitMiniProgram("home");
        }
      },
      onNavigate(target) {
        log(`[CZDJS] home navigate=${target}`);
      },
      onNotice(notice) {
        log(`[CZDJS] home notice=${notice.stateId} ${notice.text}`);
      },
      onPreferencesChange(preferences) {
        audioService.setSettings({
          music: preferences.music,
          sfx: preferences.sfx,
        });
        vibrationService.setEnabled(preferences.vibration);
      },
    });
    return homePage;
  };

  const launchMatch = (
    selectedGenerals: readonly string[],
    mode: "push" | "replace",
  ): void => {
    clearMatchSession();
    pendingMatchSeed = null;
    audioService.preloadSfx("battle_start");
    const previewSession = createPrepSession({
      config: getBarracksConfig(),
      selectedGenerals,
      round: 1,
      now,
    });
    const introPrepScene = previewSession.getScene(now());
    matchPage = createMatchPage({
      app,
      tables,
      systemInfo,
      preferences: readUiPreferences(),
      now,
      playerGeneralIds: selectedGenerals,
      playerUnitPoolIds:
        saveStore.getState()?.save?.loadout?.unit_pool ?? [],
      playerMatchesPlayed:
        saveStore.getState()?.save?.meta?.matches_played ?? 0,
      introPrepScene,
      onPhaseChange(phaseEvent: MatchPhaseEvent) {
        log(
          `[CZDJS] match phase=${phaseEvent.phase} state=${phaseEvent.stateId} attempt=${phaseEvent.attempt}`,
        );
        if (phaseEvent.phase === "success") {
          audioService.preloadSfx("battle_start");
          if (pendingMatchSeed === null) {
            pendingMatchSeed =
              options.matchSeed !== undefined
                ? options.matchSeed
                : defaultSeedFor(phaseEvent.at, matchCounter + 1);
          }
        }
      },
      onIntroSeal() {
        sfx("battle_start");
      },
      onCancelMatch(cancelEvent: MatchCancelEvent) {
        audioService.releaseSfx("battle_start");
        log(
          `[CZDJS] match cancel reason=${cancelEvent.reason} resourcesConsumed=${String(cancelEvent.resourcesConsumed)} lossRecorded=${String(cancelEvent.lossRecorded)}`,
        );
      },
      onEnterBattle(enterEvent: MatchEnterBattleEvent) {
        log(
          `[CZDJS] match enter-battle source=${enterEvent.source} player=${enterEvent.playerGeneralIds.join(",")} ai=${enterEvent.aiGeneralIds.join(",")}`,
        );
        startMatchSession(enterEvent);
      },
    });
    if (mode === "replace") {
      app.replacePage(matchPage);
    } else {
      app.pushPage(matchPage);
    }
  };

  const openMatchFromHome = (event: HomeMatchEvent): void => {
    log(
      `[CZDJS] home start-match mode=${event.mode} generals=${event.selectedGeneralIds.join(",")}`,
    );
    audioService.unlock();
    sfx("ui_confirm");
    launchMatch(event.selectedGeneralIds, "push");
  };

  const createDeferredAiPort = (controller: MatchController): AiMatchPort => ({
    getState: (at) => controller.getState(at),
    getSideState: (side, at) => controller.getSideState(side, at),
    recruit: (side, at) => controller.recruit(side, at),
    deploySlot: (side, slotIndex, at) =>
      controller.deploySlot(side, slotIndex, at),
    recruitFarmer: (side, charSlotIndex, farmSlotIndex, at) =>
      controller.recruitFarmer(side, charSlotIndex, farmSlotIndex, at),
    refreshSlot: (side, slotIndex, at) =>
      controller.refreshSlot(side, slotIndex, at),
    confirmTech: (side, optionId, at) =>
      controller.confirmTech(side, optionId, at),
    lock(side, at) {
      if (side === "ai") {
        log(`[CZDJS] ai lock deferred at=${at}`);
        return { ok: true, action: "lock" };
      }
      return controller.lock(side, at);
    },
  });

  const startMatchSession = (event: MatchEnterBattleEvent): void => {
    const introSeed = pendingMatchSeed;
    pendingMatchSeed = null;
    clearMatchSession();
    matchCounter += 1;
    const seed =
      introSeed !== null
        ? introSeed
        : options.matchSeed !== undefined
          ? options.matchSeed
          : defaultSeedFor(now(), matchCounter);
    const id = `match_${seed}_${matchCounter}`;
    selectedGeneralIds = Object.freeze([...event.playerGeneralIds]);
    let created: MatchController;
    try {
      const saveSnapshot = saveStore.getState()?.save ?? null;
      const playerEquipment = saveSnapshot?.loadout?.equipment_by_general ?? {};
      const playerUnitPool = saveSnapshot?.loadout?.unit_pool ?? [];
      const playerUnitStars = saveSnapshot?.progression?.unit_stars ?? {};
      const playerGeneralStars = saveSnapshot?.progression?.general_stars ?? {};
      created = createMatch({
        tables,
        matchSeed: seed,
        playerSelectedGenerals: selectedGeneralIds,
        aiSelectedGenerals: event.aiGeneralIds,
        playerUnitPool,
        playerEquipment,
        playerUnitStars,
        playerGeneralStars,
        onEvent(matchEvent) {
          if (matchEvent.type === "phase") {
            log(
              `[CZDJS] match phase-transition ${matchEvent.from}->${matchEvent.to} round=${matchEvent.round} at=${matchEvent.at}`,
            );
            if (
              matchEvent.to === "lock_wait" ||
              matchEvent.to === "reveal" ||
              matchEvent.to === "battle" ||
              matchEvent.to === "settle"
            ) {
              scheduleReconcile();
            }
          } else if (matchEvent.type === "round_start") {
            sfx("round_start");
          } else if (matchEvent.type === "lock") {
            if (matchEvent.side === "player") {
              sfx("lock_confirm");
              vibrate("lock");
              scheduleReconcile();
            }
          } else if (matchEvent.type === "tech_committed") {
            if (matchEvent.side === "player" && matchEvent.commit.applied) {
              sfx("tech_confirm");
            }
          } else if (matchEvent.type === "reveal_started") {
            scheduleReconcile();
          } else if (matchEvent.type === "battle_started") {
            scheduleReconcile();
          } else if (matchEvent.type === "settled") {
            lastResult = matchEvent.result;
            scheduleReconcile();
          }
        },
      });
      const playerPool = created.getSideResourceState("player").unitPool;
      const aiPool = created.getSideResourceState("ai").unitPool;
      log(
        `[CZDJS] match unit-pool player=${playerPool.length > 0 ? playerPool.join(",") : "all9"} ai=${aiPool.length > 0 ? aiPool.join(",") : "all9"}`,
      );
    } catch (error) {
      logError(
        `[CZDJS] match creation failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      showHome();
      return;
    }
    match = created;
    matchId = id;
    matchSeed = seed;
    ai = createAiController(createDeferredAiPort(created), {
      tables,
      side: "ai",
      onDecision(record) {
        log(
          `[CZDJS] ai decision seq=${record.seq} round=${record.round} action=${record.action} ok=${String(record.ok)} rule=${record.rule}`,
        );
      },
    });
    aiTurnRound = null;
    try {
      created.start(now());
    } catch (error) {
      logError(
        `[CZDJS] match start failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      clearMatchSession();
      showHome();
      return;
    }
    log(
      `[CZDJS] match session started id=${id} seed=${seed} player=${selectedGeneralIds.join(",")} ai=${event.aiGeneralIds.join(",")}`,
    );
    showPrepForCurrentRound(false, true);
  };

  const ensureAiTurnForRound = (): void => {
    if (!match || !ai) return;
    const snapshot = match.getState();
    if (snapshot.phase !== "prep") return;
    if (aiTurnRound === snapshot.round) return;
    aiTurnRound = snapshot.round;
    try {
      const turn = ai.runTurn(now());
      log(
        `[CZDJS] ai turn round=${turn.round} acted=${turn.acted} decisions=${turn.decisions.length}`,
      );
    } catch (error) {
      logError(
        `[CZDJS] ai turn failed round=${snapshot.round}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  };

  const openInGameSettings = (): void => {
    if (app.getState().currentPageId === SETTINGS_PAGE_ID_VALUE) return;
    openSettingsPage(app, {
      saveStore,
      clientVersion: APP_VERSION,
      context: "in_game",
      systemInfo,
      audioService,
      vibrationService,
      now,
      remainingSeconds: () => {
        if (!match) return 0;
        try {
          match.update(now());
          return match.getState().remainingSeconds;
        } catch {
          // Keep last known countdown if the match clock rejects a stale tick.
          return 0;
        }
      },
      onPreferencesChange(nextPreferences) {
        audioService.setSettings({
          music: nextPreferences.music,
          sfx: nextPreferences.sfx,
        });
        vibrationService.setEnabled(nextPreferences.vibration);
      },
      onOpenProfile() {
        const page = openProfilePage(app, {
          saveStore,
          tables,
          systemInfo,
          sensitiveWords: options.sensitiveWords,
          onRequestTextInput: requestTextInput,
          onCopyText: copyText,
        });
        requestProfileIdentity((identity) => {
          page.applyPlatformIdentity(identity);
        });
      },
      onBack() {
        scheduleReconcile();
      },
    });
  };

  const requestMatchExit = (source: "tap" | "system"): void => {
    if (!match || exitConfirmOpen) return;
    if (source === "tap") sfx("ui_back");
    exitConfirmOpen = true;
    openExitConfirm(app, dialogTheme, {
      remainingSeconds: () => {
        if (!match) return 0;
        try {
          match.update(now());
        } catch {
          // Ignore stale clock reads while confirm is being resolved.
        }
        return match.getState().remainingSeconds;
      },
      onResolve(resolveEvent) {
        exitConfirmOpen = false;
        if (resolveEvent.kind !== "confirm") {
          scheduleReconcile();
          return;
        }
        if (!match) return;
        const aborted = match.abort("quit", now());
        if (!aborted.ok) {
          logError(
            `[CZDJS] match abort failed code=${aborted.code} message=${aborted.message}`,
          );
          return;
        }
        lastResult = aborted.result;
        log(`[CZDJS] match aborted reason=quit round=${aborted.result.round}`);
        showResult(aborted.result);
      },
    });
  };

  const closeTechPage = (silent = false): void => {
    if (!silent) sfx("ui_back");
    techPage = null;
    techReadonlyPage = null;
    if (
      app.getState().currentPageId === TECH_CHOICE_PAGE_ID ||
      app.getState().currentPageId === TECH_READONLY_PAGE_ID
    ) {
      app.popPage("none");
    }
    scheduleReconcile();
  };

  const openTechFromPrep = (): void => {
    if (!match) return;
    let sideState;
    try {
      match.update(now());
      sideState = match.getSideState("player");
    } catch (error) {
      logError(
        `[CZDJS] tech state unavailable: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return;
    }
    const scene = prepSession?.getScene(now());
    if (sideState.techOffer) {
      const session = createMatchTechSession({
        match,
        config: getTechConfig(),
        now,
      });
      techPage = createTechChoicePage({
        session,
        tables,
        prepScene: scene,
        prepCamera: prepPage ? prepPage.getMapCamera() : null,
        systemInfo,
        preferences: readUiPreferences(),
        now,
        remainingSeconds: () => {
          try {
            match?.update(now());
          } catch {
            // Ignore clock errors in layout refresh.
          }
          return match?.getState().remainingSeconds ?? 0;
        },
        onResolve(event) {
          log(
            `[CZDJS] tech resolve trigger=${event.trigger} applied=${String(event.applied)} option=${event.optionId ?? "none"} usedProvisional=${String(event.usedProvisional)}`,
          );
          if (!event.applied) return;
          sfx("tech_confirm");
          if (event.trigger !== "confirm" || !match) return;
          try {
            const snapshot = match.getState(now());
            if (snapshot.phase !== "prep" || snapshot.playerLocked) return;
            const locked = match.lock("player", now());
            if (locked.ok) {
              log(
                `[CZDJS] tech confirmed -> auto-lock player round=${snapshot.round} option=${event.optionId ?? "none"}`,
              );
              closeTechPage(true);
            } else {
              logError(
                `[CZDJS] tech auto-lock failed code=${locked.code} message=${locked.message}`,
              );
            }
          } catch (error) {
            logError(
              `[CZDJS] tech auto-lock failed: ${
                error instanceof Error ? error.message : String(error)
              }`,
            );
          }
        },
        onClose() {
          closeTechPage();
        },
      });
      sfx("tech_draw");
      app.pushPage(techPage, "none");
      return;
    }
    techReadonlyPage = createTechReadonlyPage({
      techState: sideState.tech,
      tables,
      prepScene: scene,
      systemInfo,
      onClose() {
        closeTechPage();
      },
    });
    sfx("ui_page");
    app.pushPage(techReadonlyPage);
  };

  const handlePrepAction = (event: PrepActionEvent): void => {
    if (event.type === "tech") {
      openTechFromPrep();
      return;
    }
    if (event.type === "settings") {
      sfx("ui_tap");
      openInGameSettings();
      return;
    }
    if (event.type === "back") {
      requestMatchExit(event.source === "system" ? "system" : "tap");
      return;
    }
    if (event.type === "page") {
      sfx("ui_page");
      return;
    }
    if (event.type === "card-long-press") {
      sfx("card_replace");
      return;
    }
    if (event.type === "recruit") {
      sfx("recruit_draw");
      return;
    }
    if (event.type === "card") {
      const scene = prepSession?.getScene(now());
      const card = event.slotIndex !== undefined ? scene?.barracks[event.slotIndex] : null;
      if (card?.kind === "general") sfx("general_summon");
      else if (card?.kind === "farmer") sfx("farmer_recruit");
      else sfx("unit_deploy");
      return;
    }
    if (event.type === "farm") {
      sfx("farmer_recruit");
      return;
    }
    if (event.type === "lock") {
      sfx("lock_confirm");
      vibrate("lock");
      return;
    }
  };

  const showPrepForCurrentRound = (
    introHandoff = false,
    introHudShown = false,
  ): void => {
    if (!match) return;
    const snapshot = match.getState(now());
    if (snapshot.phase !== "prep") {
      routeToCurrentPhase(false);
      return;
    }
    // §6.3: during prep the opponent's current-round deployment is private.
    // Only units already present in the public battlefield snapshot (survivors
    // and previously revealed pending units) may be previewed.
    const publicEnemyUnitIds = new Set(
      snapshot.battlefield
        .filter((unit) => unit.side === "ai")
        .map((unit) => unit.id),
    );
    ensureAiTurnForRound();
    if (battlePage !== null) {
      const camera = battlePage.getState();
      lastBattleCamera = Object.freeze({
        zoom: camera.zoom,
        panX: camera.panX,
        panY: camera.panY,
      });
    }
    const round = match.getState().round;
    revealPage = null;
    revealRound = null;
    battlePage = null;
    battleRound = null;
    battleFinishedHandled = false;
    techPage = null;
    techReadonlyPage = null;
    resultPage = null;
    prepSession = createPrepSession({
      config: getBarracksConfig(),
      match,
      matchSide: "player",
      selectedGenerals: selectedGeneralIds,
      enemyTokens: buildEnemyPreviewTokens(
        getBarracksConfig(),
        match
          .getSideResourceState("ai")
          .units.filter((unit) => publicEnemyUnitIds.has(unit.id)),
      ),
      now,
    });
    prepRound = round;
    prepPage = createPrepActionsPage({
      session: prepSession,
      tables,
      systemInfo,
      preferences: readUiPreferences(),
      selectedGeneralIds: selectedGeneralIds,
      loadoutCatalog: metaLoadoutCatalog,
      mapCamera: lastBattleCamera,
      introHandoff,
      introCamera: (introHandoff && round === 1) || introHudShown,
      skipDrawerAnimation: introHudShown,
      now,
      onAction: handlePrepAction,
      onCameraChange(camera) {
        lastBattleCamera = camera;
      },
      onBack(source) {
        requestMatchExit(source);
      },
      onLock() {
        scheduleReconcile();
      },
    });
    log(
      `[CZDJS] route prep round=${round} gold=${match.getSideResourceState("player").gold}`,
    );
    app.replacePage(
      prepPage,
      introHandoff || introHudShown ? "none" : undefined,
    );
    if (
      techAutoOpenedRound !== round &&
      match.getSideState("player").techOffer !== null
    ) {
      techAutoOpenedRound = round;
      openTechFromPrep();
    }
  };

  const showRevealForRound = (round: number): void => {
    if (!match) return;
    const backgroundPrepPage = prepPage;
    prepPage = null;
    prepSession = null;
    prepRound = null;
    techPage = null;
    techReadonlyPage = null;
    revealRound = round;
    revealPage = createLockRevealPage({
      controller: match,
      tables,
      app,
      systemInfo,
      now,
      autoLockAi: true,
      aiLockDelayMs: AI_LOCK_DELAY_AFTER_PLAYER_MS,
      presentation: "modal",
      background(frame, drawerProgress) {
        backgroundPrepPage?.render(frame, {
          suppressLockedCover: true,
          suppressRulesModal: true,
          drawerProgressOverride: drawerProgress,
        });
      },
      onStateChange(event) {
        log(`[CZDJS] reveal state=${event.stateId} phase=${event.phase} round=${event.round}`);
      },
      onEnterBattle(event) {
        log(`[CZDJS] reveal enter-battle notice round=${event.round}`);
        scheduleReconcile();
      },
      onSettings() {
        sfx("ui_tap");
        openInGameSettings();
      },
      onExitConfirmed(event) {
        log(`[CZDJS] reveal exit confirmed round=${event.result.round}`);
        lastResult = event.result;
        showResult(event.result);
      },
    });
    music("bgm_lobby");
    app.replacePage(revealPage, "none");
  };

  const showBattleForRound = (round: number): void => {
    if (!match) return;
    prepPage = null;
    prepSession = null;
    prepRound = null;
    techPage = null;
    techReadonlyPage = null;
    revealPage = null;
    revealRound = null;
    resultPage = null;
    battleRound = round;
    battleFinishedHandled = false;
    battlePage = createBattlePage({
      controller: match,
      tables,
      app,
      systemInfo,
      now,
      round,
      preferences: readUiPreferences(),
      entryOpeningMs: BATTLE_ENTRY_MS,
      initialCamera: lastBattleCamera,
      onCameraChange(camera) {
        lastBattleCamera = camera;
      },
      onSettings() {
        sfx("ui_tap");
        openInGameSettings();
      },
      onUnitSelect() {
        sfx("ui_select");
      },
      onExitConfirmed(event) {
        log(`[CZDJS] battle exit confirmed round=${event.result.round}`);
        battleFinishedHandled = true;
        lastResult = event.result;
        showResult(event.result);
      },
      onBattleFinished(event) {
        if (battleFinishedHandled) return;
        battleFinishedHandled = true;
        log(
          `[CZDJS] battle finished round=${event.round} result=${event.result} reason=${event.reason} outcome=${event.outcome ?? "none"}`,
        );
        const settled = match?.getResult() ?? null;
        if (settled) {
          lastResult = settled;
          showResult(settled);
          return;
        }
        if (match && match.getState().phase === "prep") {
          showPrepForCurrentRound(true);
          return;
        }
        routeToCurrentPhase(true);
      },
    });
    sfx("battle_start");
    music("bgm_battle");
    app.replacePage(battlePage, "none");
  };

  const showResult = (
    result: NonNullable<ReturnType<MatchController["getResult"]>>,
  ): void => {
    prepPage = null;
    prepSession = null;
    prepRound = null;
    techPage = null;
    techReadonlyPage = null;
    revealPage = null;
    revealRound = null;
    battlePage = null;
    battleRound = null;
    const snapshot = match?.getState() ?? null;
    const walls = snapshot
      ? {
          player: {
            hp: snapshot.walls.player.hp,
            maxHp: snapshot.walls.player.maxHp,
          },
          enemy: {
            hp: snapshot.walls.ai.hp,
            maxHp: snapshot.walls.ai.maxHp,
          },
        }
      : null;
    if (result.outcome === "player_win") {
      stopMusic();
      sfx("ui_reward");
      music("stinger_victory");
    } else if (result.outcome === "ai_win") {
      stopMusic();
      music("stinger_defeat");
    } else {
      stopMusic();
      music("stinger_draw");
    }
    resultPage = createResultPage({
      entranceMotion: true,
      result,
      matchId: matchId ?? `match_unknown_${matchCounter}`,
      matchSeed: matchSeed ?? undefined,
      walls,
      wallRatios: walls
        ? { player: walls.player.hp, enemy: walls.enemy.hp }
        : undefined,
      wallMaxHp: walls ? Math.max(walls.player.maxHp, walls.enemy.maxHp) : undefined,
      mode: "ai",
      selectedGeneralIds,
      meta: metaService ?? undefined,
      systemInfo,
      now,
      onReplay(event: ResultReplayEvent) {
        log(
          `[CZDJS] result replay generals=${event.selectedGeneralIds.join(",")}`,
        );
        sfx("ui_confirm");
        audioService.unlock();
        launchMatch(event.selectedGeneralIds, "replace");
      },
      onReturnHome(event: ResultReturnHomeEvent) {
        log(`[CZDJS] result return-home source=${event.source}`);
        sfx("ui_back");
        returnHome();
      },
      onOpenDex(event: ResultOpenDexEvent) {
        log(`[CZDJS] result open-dex source=${event.source}`);
        sfx("ui_page");
        dexPage = openDexPage(app, {
          tables,
          saveStore,
          systemInfo,
          onNavigate(target) {
            if (target === "battle") {
              returnHome();
              return;
            }
            if (target === "lineup") {
              openLoadoutPage(app, {
                tables,
                saveStore,
                systemInfo,
                onBack() {
                  if (app.getState().currentPageId === "SCR-02") {
                    app.popPage();
                  }
                },
              });
            }
          },
        });
      },
    });
    log(
      `[CZDJS] route result matchId=${matchId ?? "unknown"} outcome=${result.outcome} reason=${result.reason} round=${result.round} rewardsEligible=${String(result.rewardsEligible)}`,
    );
    app.replacePage(resultPage, "none");
  };

  const routeToCurrentPhase = (forceReplace: boolean): void => {
    if (!match) return;
    let snapshot;
    try {
      snapshot = match.getState(now());
    } catch (error) {
      logError(
        `[CZDJS] match state unavailable: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return;
    }
    const currentId = app.getState().currentPageId;
    if (currentId === SETTINGS_PAGE_ID_VALUE) return;
    if (
      currentId === BOOT_PAGE_ID ||
      currentId === HOME_PAGE_ID ||
      currentId === MATCH_PAGE_ID
    ) {
      return;
    }
    if (
      currentId === BATTLE_PAGE_ID &&
      battlePage !== null &&
      !battleFinishedHandled
    ) {
      return;
    }
    if (currentId === RESULT_PAGE_ID && resultPage !== null) {
      return;
    }
    if (currentId === DEX_PAGE_ID || currentId === "SCR-02") return;

    if (snapshot.phase === "lock_wait") {
      if (
        currentId === TECH_CHOICE_PAGE_ID ||
        currentId === TECH_READONLY_PAGE_ID
      ) {
        app.popPage("none");
      }
      if (currentId === PREP_PAGE_ID && prepPage) return;
      if (prepPage) {
        app.replacePage(prepPage, "none");
      }
      return;
    }
    if (snapshot.phase === "battle" || snapshot.phase === "round_check") {
      if (!forceReplace && currentId === BATTLE_PAGE_ID && battlePage) return;
      showBattleForRound(snapshot.round);
      return;
    }
    if (snapshot.phase === "settle" || snapshot.phase === "abort") {
      if (resultPage && currentId === RESULT_PAGE_ID) return;
      const result = snapshot.result ?? match.getResult();
      if (result) {
        lastResult = result;
        showResult(result);
      }
      return;
    }
    if (snapshot.phase === "prep") {
      if (
        !forceReplace &&
        currentId === PREP_PAGE_ID &&
        prepPage &&
        prepRound === snapshot.round
      ) {
        return;
      }
      if (
        currentId === TECH_CHOICE_PAGE_ID ||
        currentId === TECH_READONLY_PAGE_ID
      ) {
        app.popPage();
      }
      showPrepForCurrentRound();
    }
  };

  const reconcile = (): void => {
    if (!match || disposed) return;
    const currentId = app.getState().currentPageId;
    if (currentId === RESULT_PAGE_ID && resultPage) return;
    routeToCurrentPhase(false);
  };

  const ensureAllGeneralsUnlocked = (): void => {
    const storeState = saveStore.getState();
    if (!storeState) return;
    const unlocked = storeState.save.unlocked.generals;
    const missing = INITIAL_UNLOCKED_GENERALS.filter(
      (generalId) => !unlocked.includes(generalId),
    );
    if (missing.length === 0) return;
    const updated = saveStore.update((draft) => {
      draft.unlocked.generals = [
        ...new Set([...draft.unlocked.generals, ...INITIAL_UNLOCKED_GENERALS]),
      ];
    });
    if (updated.ok) {
      log(`[CZDJS] unlocked all generals granted=${missing.join(",")}`);
    } else {
      logError(
        `[CZDJS] unlock all generals failed code=${updated.code} message=${updated.message}`,
      );
    }
  };

  bootPage = createBootPage({
    load: async () => {
      const result = await runBootLoad({
        resources: options.resources,
        save: saveStore,
      });
      if (result.ok) {
        await options.uiArt?.preload();
        ensureAllGeneralsUnlocked();
      }
      return result;
    },
    now,
    systemInfo,
    onBack(event) {
      exitMiniProgram(event.source);
    },
    onRoute(event: BootRouteEvent) {
      log(`[CZDJS] boot route=${event.route}`);
      applySavedSettings();
      showHome();
    },
  });

  const fadePageIds = new Set<string>([
    LOADOUT_PAGE_ID,
    DEX_PAGE_ID,
    SETTINGS_PAGE_ID_VALUE,
    PROFILE_PAGE_ID,
    MATCH_PAGE_ID,
  ]);
  app = createApp({
    platform,
    root: bootPage,
    now,
    scheduler: options.scheduler,
    uiArt: options.uiArt ?? null,
    motion: {
      reducedMotion: () => readUiPreferences().reducedMotion === true,
      pageDurationMs: 260,
      fadeDurationMs: 300,
      popDurationMs: 220,
      overlayDurationMs: 180,
      reducedDurationMs: 60,
    },
    transitionResolver: ({ fromPageId, toPageId }) =>
      (fromPageId !== null && fadePageIds.has(fromPageId)) ||
      (toPageId !== null && fadePageIds.has(toPageId))
        ? "fade"
        : undefined,
  });

  const touchSubscription = platform.input.onTouch((phase) => {
    if (phase === "start" || phase === "end") {
      audioService.unlock();
    }
  });
  const backSubscription = platform.lifecycle.onBack(() => {
    app.back();
  });
  if (!backSubscription.ok) {
    logError(
      `[CZDJS] system back binding unavailable code=${backSubscription.code} message=${backSubscription.message}`,
    );
  }
  const hideSubscription = platform.lifecycle.onHide(() => {
    if (!match || match.getState().result !== null) return;
    try {
      match.onAppHide(now());
    } catch (error) {
      logError(
        `[CZDJS] match onAppHide failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  });
  const showSubscription = platform.lifecycle.onShow(() => {
    if (!match || match.getState().result !== null) return;
    try {
      match.onAppShow(now());
      scheduleReconcile();
    } catch (error) {
      logError(
        `[CZDJS] match onAppShow failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  });

  const boot = (): ReturnType<GameRuntime["boot"]> => {
    const booted = app.boot();
    if (!booted.ok) {
      logError(
        `[CZDJS] app boot degraded code=${booted.code} message=${booted.message}`,
      );
      return booted;
    }
    return { ok: true };
  };

  const getPages = (): GameRuntimePages => ({
    boot: bootPage,
    home: homePage,
    match: matchPage,
    prep: prepPage,
    tech: techPage,
    techReadonly: techReadonlyPage,
    reveal: revealPage,
    battle: battlePage,
    result: resultPage,
    dex: app.getState().currentPageId === DEX_PAGE_ID ? dexPage : null,
  });

  const getState = (): GameRuntimeState => {
    let phase: string | null = null;
    let round: number | null = null;
    if (match) {
      try {
        const snapshot = match.getState();
        phase = snapshot.phase;
        round = snapshot.round;
      } catch {
        phase = null;
      }
    }
    return {
      app: app.getState(),
      boot: bootPage.getState(),
      home: homePage ? homePage.getState() : null,
      match: matchPage ? matchPage.getState() : null,
      prep: prepPage ? prepPage.getState() : null,
      tech: techPage ? techPage.getState() : null,
      techReadonly: techReadonlyPage ? techReadonlyPage.getState() : null,
      reveal: revealPage ? revealPage.getState() : null,
      battle: battlePage ? battlePage.getState() : null,
      result: resultPage ? resultPage.getState() : null,
      session: {
        active: match !== null,
        matchId,
        matchSeed,
        phase,
        round,
        selectedGeneralIds,
      },
    };
  };

  const flushRoutes = (): void => {
    pendingReconcile = false;
    reconcile();
  };

  const showResultAgain = (): boolean => {
    if (!match || !lastResult) return false;
    showResult(lastResult);
    return true;
  };

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    touchSubscription.ok && touchSubscription.value.dispose();
    backSubscription.ok && backSubscription.value.dispose();
    hideSubscription.ok && hideSubscription.value.dispose();
    showSubscription.ok && showSubscription.value.dispose();
    audioService.dispose();
    app.dispose();
  };

  return {
    app,
    platform,
    saveStore,
    metaService,
    audioService,
    vibrationService,
    boot,
    getState,
    getPages,
    getMatch: () => match,
    flushRoutes,
    showResultAgain,
    dispose,
  };
}

export { createMatchTechSession } from "./adapters.ts";
export type { MatchTechSessionOptions } from "./adapters.ts";
export type { MatchLockResult, MatchTechCommit };
