import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createDouyinPlatform } from "../src/platform/douyin/index.ts";
import { createLocalPlatform } from "../src/platform/local/fake.ts";
import { fail, ok } from "../src/platform/types.ts";
import { createPlatformCapabilities } from "../src/core/platform-capabilities.ts";
import {
  AGE_RATING_PENDING_TEXT,
  SCR18_ACTION_LABEL,
  SCR18_CARD_LABEL,
  SCR18_CERTIFIED_TEXT,
  SCR18_DECLARATION,
  SCR18_DEGRADED_TITLE,
  SCR18_PAGE_ID,
  SCR18_PLACEHOLDER_TEXT,
  SCR18_RETURN_LABEL,
  SCR18_RETRY_LABEL,
  SCR18_SCREEN_ID,
  SCR18_STATE_ID,
  SCR18_TITLE,
  resolveAgeRatingPlaceholder,
} from "../src/core/compliance/index.ts";
import {
  computeComplianceLayout,
  createCompliancePage,
  drawCompliance,
  hitTestCompliance,
  openCompliancePage,
} from "../src/view/pages/index.ts";
import { createApp } from "../src/app/index.ts";
import { createTheme } from "../src/view/ui/index.ts";
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  computeViewport,
} from "../src/view/canvas/viewport.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FAILURE_CODES = [
  "cancelled",
  "timeout",
  "failed",
  "unavailable",
  "no_permission",
];

function createDouyinHostMock(overrides = {}) {
  const listeners = { keyDown: [] };
  const calls = [];
  const host = {
    calls,
    listeners,
    login(options) {
      calls.push(["login", options]);
      options.success?.({ code: "temporary-code-should-not-leak" });
    },
    getUserInfo(options) {
      calls.push(["getUserInfo", options]);
      options.success?.({
        userInfo: {
          nickName: "抖音玩家",
          avatarUrl: "https://example.invalid/avatar.png",
          gender: 1,
          city: "上海",
          openId: "openid-should-not-leak",
        },
        rawData: "raw",
        realNameAuthenticationStatus: "certified",
      });
    },
    authenticateRealName(options) {
      calls.push(["authenticateRealName", options]);
      options.success?.({ errMsg: "authenticateRealName:ok" });
    },
    onKeyDown(handler) {
      listeners.keyDown.push(handler);
    },
    offKeyDown(handler) {
      if (handler) {
        listeners.keyDown = listeners.keyDown.filter(
          (item) => item !== handler,
        );
      } else {
        listeners.keyDown = [];
      }
    },
    emitKeyDown(event) {
      for (const handler of [...listeners.keyDown]) {
        handler(event);
      }
    },
    ...overrides,
  };
  return host;
}

test("C-12 Douyin profile authorization returns only avatar/nickname and maps failures", async () => {
  const host = createDouyinHostMock();
  const platform = createDouyinPlatform(host);
  const result = await platform.profile.getUserProfile();
  assert.equal(result.ok, true);
  assert.deepEqual(result.value, {
    nickName: "抖音玩家",
    avatarUrl: "https://example.invalid/avatar.png",
  });
  assert.deepEqual(Object.keys(result.value).sort(), ["avatarUrl", "nickName"]);
  assert.deepEqual(host.calls.map((entry) => entry[0]), ["login", "getUserInfo"]);
  assert.equal(JSON.stringify(result).includes("temporary-code-should-not-leak"), false);
  assert.equal(JSON.stringify(result).includes("openid-should-not-leak"), false);

  const loginFailHost = createDouyinHostMock({
    login(options) {
      options.fail?.({ errMsg: "login:fail user cancel" });
    },
  });
  const loginFail = await createDouyinPlatform(loginFailHost).profile.getUserProfile();
  assert.equal(loginFail.ok, false);
  assert.equal(loginFail.code, "cancelled");
  assert.equal(
    loginFailHost.calls.some((entry) => entry[0] === "getUserInfo"),
    false,
  );

  const denyHost = createDouyinHostMock({
    login(options) {
      options.success?.({ code: "ok" });
    },
    getUserInfo(options) {
      options.fail?.({ errMsg: "getUserInfo:fail auth deny" });
    },
  });
  const denied = await createDouyinPlatform(denyHost).profile.getUserProfile();
  assert.equal(denied.ok, false);
  assert.equal(denied.code, "no_permission");

  const missing = createDouyinHostMock({ getUserInfo: undefined });
  const unavailable = await createDouyinPlatform(missing).profile.getUserProfile();
  assert.equal(unavailable.ok, false);
  assert.equal(unavailable.code, "unavailable");

  const emptyHost = createDouyinHostMock({
    getUserInfo(options) {
      options.success?.({ userInfo: { nickName: " ", avatarUrl: "" } });
    },
  });
  const empty = await createDouyinPlatform(emptyHost).profile.getUserProfile();
  assert.equal(empty.ok, false);
  assert.equal(empty.code, "failed");

  const fallback = await createDouyinPlatform().profile.getUserProfile();
  assert.equal(fallback.ok, false);
  assert.equal(fallback.code, "unavailable");
});

test("C-12 Douyin compliance queries status and maps authenticateRealName outcomes", async () => {
  const host = createDouyinHostMock();
  const platform = createDouyinPlatform(host);

  const certified = await platform.compliance.getRealNameStatus();
  assert.equal(certified.ok, true);
  assert.equal(certified.value, "certified");
  const getUserInfoCall = host.calls.find((entry) => entry[0] === "getUserInfo");
  assert.equal(getUserInfoCall[1].withRealNameAuthenticationInfo, true);
  assert.equal(getUserInfoCall[1].withCredentials, undefined);

  const uncertifiedHost = createDouyinHostMock({
    getUserInfo(options) {
      options.success?.({
        userInfo: { nickName: "玩家", avatarUrl: "https://example.invalid/a.png" },
        realNameAuthenticationStatus: "uncertified",
      });
    },
  });
  const uncertified =
    await createDouyinPlatform(uncertifiedHost).compliance.getRealNameStatus();
  assert.equal(uncertified.ok, true);
  assert.equal(uncertified.value, "uncertified");

  const missingStatusHost = createDouyinHostMock({
    getUserInfo(options) {
      options.success?.({ userInfo: { nickName: "玩家", avatarUrl: "a" } });
    },
  });
  const missingStatus =
    await createDouyinPlatform(missingStatusHost).compliance.getRealNameStatus();
  assert.equal(missingStatus.ok, false);
  assert.equal(missingStatus.code, "failed");

  const authOk = await platform.compliance.requestRealNameAuth();
  assert.equal(authOk.ok, true);

  const errorCases = [
    [{ errNo: 21103, errMsg: "authenticateRealName:fail user already verified" }, true, null],
    [{ errNo: 21101, errMsg: "authenticateRealName:fail user reject" }, false, "no_permission"],
    [{ errNo: 21102, errMsg: "authenticateRealName:fail no user tap action" }, false, "cancelled"],
    [{ errNo: 21000, errMsg: "authenticateRealName:fail no platform support" }, false, "unavailable"],
    [{ errNo: 10103, errMsg: "authenticateRealName:fail network unavailable" }, false, "unavailable"],
    [{ errNo: 21120, errMsg: "authenticateRealName:fail internal error" }, false, "failed"],
    [{ errMsg: "authenticateRealName:fail user cancel" }, false, "cancelled"],
  ];
  for (const [error, expectedOk, expectedCode] of errorCases) {
    const errorHost = createDouyinHostMock({
      authenticateRealName(options) {
        options.fail?.(error);
      },
    });
    const outcome =
      await createDouyinPlatform(errorHost).compliance.requestRealNameAuth();
    assert.equal(outcome.ok, expectedOk, JSON.stringify(error));
    if (!expectedOk) {
      assert.equal(outcome.code, expectedCode, JSON.stringify(error));
    }
  }

  const missingAuthHost = createDouyinHostMock({
    authenticateRealName: undefined,
  });
  const missingAuth =
    await createDouyinPlatform(missingAuthHost).compliance.requestRealNameAuth();
  assert.equal(missingAuth.ok, false);
  assert.equal(missingAuth.code, "unavailable");

  const loginFailHost = createDouyinHostMock({
    login(options) {
      options.fail?.({ errMsg: "login:fail cancel" });
    },
  });
  const loginFail =
    await createDouyinPlatform(loginFailHost).compliance.requestRealNameAuth();
  assert.equal(loginFail.ok, false);
  assert.equal(loginFail.code, "cancelled");
  assert.equal(
    loginFailHost.calls.some((entry) => entry[0] === "authenticateRealName"),
    false,
  );
});

test("C-12 Douyin back-key adapter uses PC onKeyDown Escape and degrades when unavailable", () => {
  const host = createDouyinHostMock();
  const platform = createDouyinPlatform(host);
  let backs = 0;
  const subscribed = platform.lifecycle.onBack(() => {
    backs += 1;
  });
  assert.equal(subscribed.ok, true);
  host.emitKeyDown({ key: "Enter" });
  assert.equal(backs, 0);
  host.emitKeyDown({ key: "Escape" });
  assert.equal(backs, 1);
  subscribed.value.dispose();
  host.emitKeyDown({ key: "Escape" });
  assert.equal(backs, 1);
  assert.equal(host.listeners.keyDown.length, 0);

  const missing = createDouyinPlatform(createDouyinHostMock({ onKeyDown: undefined }));
  const unavailable = missing.lifecycle.onBack(() => {});
  assert.equal(unavailable.ok, false);
  assert.equal(unavailable.code, "unavailable");
});

test("C-12 local fake covers profile/compliance/back with injectable outcomes", async () => {
  const fake = createLocalPlatform();
  const profile = await fake.profile.getUserProfile();
  assert.equal(profile.ok, true);
  assert.equal(profile.value.nickName, "本地玩家");

  const complianceDefault = await fake.compliance.getRealNameStatus();
  assert.equal(complianceDefault.ok, false);
  assert.equal(complianceDefault.code, "unavailable");
  const authDefault = await fake.compliance.requestRealNameAuth();
  assert.equal(authDefault.ok, false);
  assert.equal(authDefault.code, "unavailable");

  fake.enqueue("compliance.getRealNameStatus", ok("certified"));
  assert.equal((await fake.compliance.getRealNameStatus()).value, "certified");
  fake.enqueue("compliance.requestRealNameAuth", ok(undefined));
  assert.equal((await fake.compliance.requestRealNameAuth()).ok, true);

  for (const code of FAILURE_CODES) {
    fake.failNext("profile.getUserProfile", code);
    assert.equal((await fake.profile.getUserProfile()).code, code);
    fake.failNext("compliance.getRealNameStatus", code);
    assert.equal((await fake.compliance.getRealNameStatus()).code, code);
    fake.failNext("compliance.requestRealNameAuth", code);
    assert.equal((await fake.compliance.requestRealNameAuth()).code, code);
  }

  let backs = 0;
  const backSub = fake.lifecycle.onBack(() => {
    backs += 1;
  });
  assert.equal(backSub.ok, true);
  fake.emitBack();
  assert.equal(backs, 1);
  backSub.value.dispose();
  fake.emitBack();
  assert.equal(backs, 1);

  fake.failNext("lifecycle.onBack", "no_permission");
  assert.equal(fake.lifecycle.onBack(() => {}).code, "no_permission");

  assert.ok(fake.calls.some((call) => call.method === "profile.getUserProfile"));
  assert.ok(fake.calls.some((call) => call.method === "compliance.requestRealNameAuth"));
});

test("C-12 capabilities record degradation and keep local profile fallback on failure", async () => {
  const fake = createLocalPlatform();
  const events = [];
  let clock = 100;
  const capabilities = createPlatformCapabilities(fake, {
    now: () => {
      clock += 1;
      return clock;
    },
    onDegrade(record) {
      events.push(record);
    },
  });

  const authorized = await capabilities.resolvePlayerIdentity({
    nickname: "主公0000",
  });
  assert.equal(authorized.source, "platform");
  assert.equal(authorized.nickname, "本地玩家");
  assert.equal(authorized.failure, null);
  assert.equal(capabilities.getDegradations().length, 0);

  for (const code of FAILURE_CODES) {
    fake.failNext("profile.getUserProfile", code, `host ${code}`);
    const fallback = await capabilities.resolvePlayerIdentity({
      nickname: "主公1234",
      avatarUrl: null,
    });
    assert.equal(fallback.source, "local_default");
    assert.equal(fallback.nickname, "主公1234");
    assert.equal(fallback.avatarUrl, null);
    assert.equal(fallback.failure.code, code);
  }
  assert.equal(capabilities.getDegradations().length, FAILURE_CODES.length);
  assert.equal(events.length, FAILURE_CODES.length);
  for (const record of capabilities.getDegradations()) {
    assert.equal(record.capability, "profile");
    assert.equal(record.operation, "getUserProfile");
    assert.ok(record.userMessage.includes("本地默认资料"));
  }

  fake.failNext("compliance.getRealNameStatus", "no_permission", "denied");
  const status = await capabilities.checkRealNameStatus();
  assert.equal(status.ok, false);
  assert.equal(status.code, "no_permission");

  fake.failNext("compliance.requestRealNameAuth", "cancelled", "user cancel");
  const auth = await capabilities.requestRealNameAuth();
  assert.equal(auth.ok, false);
  assert.equal(auth.code, "cancelled");

  fake.failNext("lifecycle.onBack", "unavailable", "pc only");
  const back = capabilities.bindBack(() => {});
  assert.equal(back.ok, false);
  assert.equal(back.code, "unavailable");

  const quota = capabilities.recordStorageFailure(
    "storage.setItem",
    fail("failed", "setStorageSync:fail quota exceeded"),
  );
  assert.equal(quota.capability, "storage");
  assert.equal(quota.code, "failed");
  assert.equal(quota.userMessage, "存储空间不足，请清理后重试");
  const generic = capabilities.recordStorageFailure(
    "storage.setItem",
    fail("failed", "setStorageSync:fail io error"),
  );
  assert.equal(generic.userMessage, "进度暂不可保存，请重试");

  const capabilitiesList = capabilities.getDegradations();
  assert.deepEqual(
    capabilitiesList.map((record) => `${record.capability}:${record.operation}`),
    [
      ...Array.from({ length: FAILURE_CODES.length }, () => "profile:getUserProfile"),
      "compliance:getRealNameStatus",
      "compliance:requestRealNameAuth",
      "back:onBack",
      "storage:storage.setItem",
      "storage:storage.setItem",
    ],
  );

  fake.enqueue("lifecycle.onBack", ok({ dispose() {} }));
  const bound = capabilities.bindBack(() => {});
  assert.equal(bound.ok, true);
});

function createRecordingContext() {
  const ops = [];
  const make = (op) =>
    function (...args) {
      const entry = {
        op,
        args,
        fillStyle: this.fillStyle,
        font: this.font,
        textAlign: this.textAlign,
        textBaseline: this.textBaseline,
      };
      if (op === "fillText") {
        entry.text = args[0];
      }
      ops.push(entry);
    };
  const context = {
    fillStyle: "#000000",
    strokeStyle: "#000000",
    lineWidth: 1,
    globalAlpha: 1,
    font: "10px sans-serif",
    textAlign: "left",
    textBaseline: "top",
    setTransform: make("setTransform"),
    save: make("save"),
    restore: make("restore"),
    fillRect: make("fillRect"),
    strokeRect: make("strokeRect"),
    beginPath: make("beginPath"),
    arc: make("arc"),
    fill: make("fill"),
    stroke: make("stroke"),
    fillText: make("fillText"),
  };
  return { context, ops };
}

function renderedTexts(ops) {
  return ops
    .filter((entry) => entry.op === "fillText")
    .map((entry) => String(entry.text));
}

function touchEvent(x, y) {
  return { changedTouches: [{ identifier: 1, screenX: x, screenY: y }] };
}

function tapLogical(fake, logicalX, logicalY) {
  fake.emitTouch("start", touchEvent(logicalX * 0.5, logicalY * 0.5));
  fake.emitTouch("end", touchEvent(logicalX * 0.5, logicalY * 0.5));
}

test("TC-UI-07 / UI-AC-130 SCR-18 layout, copy, hit targets and degradation states", async () => {
  assert.equal(SCR18_SCREEN_ID, "SCR-18");
  assert.equal(SCR18_PAGE_ID, "SCR-18");
  assert.equal(SCR18_STATE_ID, "SCR18-P01");
  assert.equal(SCR18_PLACEHOLDER_TEXT, "调用平台组件，本稿略");
  assert.ok(SCR18_DECLARATION.includes("不自绘身份表单"));
  assert.ok(SCR18_DECLARATION.includes("不采集证件信息"));
  assert.ok(SCR18_DECLARATION.includes("按平台实时规则"));
  assert.equal(/20:00|21:00|20–21|20-21/.test(SCR18_DECLARATION), false);

  for (const preferences of [
    {},
    { largeText: true },
    { highContrast: true },
    { largeText: true, highContrast: true, reducedMotion: true },
  ]) {
    const theme = createTheme(preferences);
    for (const phase of ["placeholder", "checking", "certified", "degraded"]) {
      for (const insets of [
        { safeTop: 0, safeBottom: 0 },
        { safeTop: 80, safeBottom: 68 },
      ]) {
        const layout = computeComplianceLayout(theme, {
          ...insets,
          phase,
          explanation:
            phase === "degraded"
              ? "当前环境暂不支持平台实名/防沉迷组件，未获得实名结果；可重试或返回。"
              : null,
        });
        assert.equal(layout.titleBar.backRect.width, 88);
        assert.equal(layout.titleBar.backRect.height, 88);
        assert.equal(layout.titleBar.title, SCR18_TITLE);
        assert.ok(layout.cardRect.x >= 0);
        assert.ok(layout.cardRect.x + layout.cardRect.width <= LOGICAL_WIDTH);
        assert.ok(layout.cardRect.y >= layout.titleBar.totalHeight);
        assert.ok(layout.cardRect.y + layout.cardRect.height <= LOGICAL_HEIGHT - insets.safeBottom);
        assert.ok(layout.returnButton.rect.height >= 88);
        if (phase === "certified") {
          assert.equal(layout.primaryButton, null);
        } else {
          assert.ok(layout.primaryButton);
          assert.ok(layout.primaryButton.rect.height >= 88);
          assert.ok(layout.returnButton.rect.height >= 88);
          assert.equal(layout.returnButton.rect.x + layout.returnButton.rect.width / 2, LOGICAL_WIDTH / 2 + 140);
        }
        assert.ok(layout.statusLines.length >= 1);
      }
    }
  }

  const theme = createTheme();
  const placeholderLayout = computeComplianceLayout(theme, {});
  const { context, ops } = createRecordingContext();
  drawCompliance(context, theme, placeholderLayout);
  const texts = renderedTexts(ops);
  assert.ok(texts.includes(SCR18_TITLE));
  assert.ok(texts.includes(SCR18_CARD_LABEL));
  assert.ok(texts.includes(SCR18_PLACEHOLDER_TEXT));
  assert.ok(texts.includes(SCR18_ACTION_LABEL));
  assert.ok(texts.includes(SCR18_RETURN_LABEL));
  for (const line of placeholderLayout.declarationLines) {
    assert.ok(texts.includes(line));
  }
  const joined = texts.join("\n");
  for (const forbidden of [
    "已通过实名认证",
    SCR18_CERTIFIED_TEXT,
    "身份证号",
    "真实姓名",
    "手机号",
    "请输入",
    "20:00",
    "21:00",
  ]) {
    assert.equal(joined.includes(forbidden), false, forbidden);
  }

  assert.equal(hitTestCompliance(placeholderLayout, 52, 44), "back");
  assert.equal(
    hitTestCompliance(
      placeholderLayout,
      placeholderLayout.primaryButton.rect.x + placeholderLayout.primaryButton.rect.width / 2,
      placeholderLayout.primaryButton.rect.y + placeholderLayout.primaryButton.rect.height / 2,
    ),
    "primary",
  );
  assert.equal(
    hitTestCompliance(
      placeholderLayout,
      placeholderLayout.returnButton.rect.x + placeholderLayout.returnButton.rect.width / 2,
      placeholderLayout.returnButton.rect.y + placeholderLayout.returnButton.rect.height / 2,
    ),
    "return",
  );

  const fake = createLocalPlatform();
  const capabilities = createPlatformCapabilities(fake);
  const page = createCompliancePage(capabilities, { theme });
  page.render({
    context: createRecordingContext().context,
    viewport: computeViewport(),
    logicalWidth: LOGICAL_WIDTH,
    logicalHeight: LOGICAL_HEIGHT,
    now: 0,
  });
  assert.equal(page.getState().phase, "placeholder");

  const degraded = await page.invokeAuth();
  assert.equal(degraded.phase, "degraded");
  assert.equal(degraded.lastCode, "unavailable");
  assert.match(degraded.explanation, /未获得实名结果/);
  assert.notEqual(degraded.realNameStatus, "certified");
  assert.equal(degraded.invokeCount, 1);
  const degradedLayout = computeComplianceLayout(theme, {
    phase: "degraded",
    explanation: degraded.explanation,
  });
  const degradedDraw = createRecordingContext();
  drawCompliance(degradedDraw.context, theme, degradedLayout);
  const degradedTexts = renderedTexts(degradedDraw.ops);
  assert.ok(degradedTexts.includes(SCR18_DEGRADED_TITLE));
  assert.ok(degradedTexts.includes(SCR18_RETRY_LABEL));
  assert.equal(degradedTexts.join("\n").includes(SCR18_CERTIFIED_TEXT), false);
  assert.ok(capabilities.getDegradations().some((record) => record.capability === "compliance"));

  fake.enqueue("compliance.requestRealNameAuth", ok(undefined));
  const certified = await page.invokeAuth();
  assert.equal(certified.phase, "certified");
  assert.equal(certified.realNameStatus, "certified");
  assert.equal(certified.explanation, null);
  assert.equal(certified.lastCode, null);
  assert.equal(certified.invokeCount, 2);

  fake.failNext("compliance.requestRealNameAuth", "no_permission", "user reject");
  const deniedPage = createCompliancePage(
    createPlatformCapabilities(fake),
    { theme },
  );
  const denied = await deniedPage.invokeAuth();
  assert.equal(denied.phase, "degraded");
  assert.equal(denied.lastCode, "no_permission");
  assert.match(denied.explanation, /被拒绝或权限不足/);
  assert.match(denied.explanation, /未获得实名结果/);

  fake.enqueue("compliance.requestRealNameAuth", fail("cancelled", "user cancel"));
  const cancelPage = createCompliancePage(
    createPlatformCapabilities(fake),
    { theme },
  );
  const cancelled = await cancelPage.invokeAuth();
  assert.equal(cancelled.phase, "degraded");
  assert.equal(cancelled.lastCode, "cancelled");
  assert.match(cancelled.explanation, /已取消平台组件调用/);

  fake.enqueue("compliance.getRealNameStatus", ok("certified"));
  const statusPage = createCompliancePage(
    createPlatformCapabilities(fake),
    { theme },
  );
  const statusCertified = await statusPage.refreshStatus();
  assert.equal(statusCertified.phase, "certified");
  assert.equal(statusCertified.realNameStatus, "certified");

  fake.enqueue("compliance.getRealNameStatus", ok("uncertified"));
  const statusUncertified = await statusPage.refreshStatus();
  assert.equal(statusUncertified.phase, "placeholder");
  assert.equal(statusUncertified.realNameStatus, "uncertified");

  const initialCertified = createCompliancePage(
    createPlatformCapabilities(createLocalPlatform()),
    { theme, initialStatus: "certified" },
  ).getState();
  assert.equal(initialCertified.phase, "certified");
  assert.equal(initialCertified.realNameStatus, "certified");
});

test("C-12 SCR-18 page integrates app back, retry via tap, and stays boundary-safe", async () => {
  const fake = createLocalPlatform();
  const capabilities = createPlatformCapabilities(fake);
  const theme = createTheme();
  const scheduler = {
    request() {
      return 1;
    },
    cancel() {},
  };

  const root = {
    id: "root",
    render() {},
    handleBack() {
      return false;
    },
  };
  const app = createApp({ platform: fake, root, scheduler, now: () => 0 });
  assert.equal(app.boot().ok, true);

  const backs = [];
  const page = openCompliancePage(app, capabilities, {
    theme,
    onBack(event) {
      backs.push(event.source);
    },
  });
  assert.equal(app.getState().currentPageId, "SCR-18");
  assert.equal(page.getState().entered, true);

  const layout = computeComplianceLayout(theme, {
    safeTop: 88,
    safeBottom: 32,
  });
  tapLogical(
    fake,
    layout.primaryButton.rect.x + layout.primaryButton.rect.width / 2,
    layout.primaryButton.rect.y + layout.primaryButton.rect.height / 2,
  );
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(page.getState().phase, "degraded");

  fake.enqueue("compliance.requestRealNameAuth", ok(undefined));
  tapLogical(
    fake,
    layout.primaryButton.rect.x + layout.primaryButton.rect.width / 2,
    layout.primaryButton.rect.y + layout.primaryButton.rect.height / 2,
  );
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(page.getState().phase, "certified");
  assert.equal(page.getState().invokeCount, 2);

  assert.equal(app.back(), true);
  assert.equal(app.getState().currentPageId, "root");
  assert.deepEqual(backs, ["system"]);
  app.dispose();

  const source = await readFile(
    path.join(ROOT, "src", "view", "pages", "compliance.ts"),
    "utf8",
  );
  for (const line of source.split("\n").filter((item) => item.includes("import "))) {
    assert.equal(/platform\/douyin|\btt\.|\bwx\./.test(line), false, line);
  }
  const service = await readFile(
    path.join(ROOT, "src", "core", "platform-capabilities.ts"),
    "utf8",
  );
  assert.equal(/platform\/douyin|\btt\.|\bwx\./.test(service), false);
});

test("C-12 age-rating placeholder never hardcodes a final level or fabricates a standard icon", () => {
  const pending = resolveAgeRatingPlaceholder();
  assert.equal(pending.status, "pending_issuer");
  assert.equal(pending.label, "适龄提示");
  assert.equal(pending.text, AGE_RATING_PENDING_TEXT);
  assert.equal(pending.level, null);
  assert.equal(pending.iconAsset, null);
  assert.notEqual(pending.level, "8+");
  assert.equal(pending.text, "适龄提示 · 待发行合规确认（8+/12+ 复核）");
  assert.match(pending.owner, /HuangWei/);

  const incomplete = resolveAgeRatingPlaceholder({
    level: "8+",
    text: "适龄提示 8+",
  });
  assert.equal(incomplete.status, "pending_issuer");
  assert.equal(incomplete.level, null);

  const provided = resolveAgeRatingPlaceholder({
    level: "12+",
    text: "适龄提示 12+",
    iconAsset: "assets/compliance/cadpa_12plus.png",
  });
  assert.equal(provided.status, "provided");
  assert.equal(provided.level, "12+");
  assert.equal(provided.iconAsset, "assets/compliance/cadpa_12plus.png");
});
