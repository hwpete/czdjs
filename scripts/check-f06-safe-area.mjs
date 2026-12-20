import { computeViewport } from "../src/view/canvas/viewport.ts";
import {
  computeSafeAreaInsets,
  getCapsuleAwareContentRight,
} from "../src/view/ui/safe-area.ts";

const devices = [
  {
    name: "xiaomi-400x890",
    screenWidth: 400,
    screenHeight: 890,
    pixelRatio: 3,
    safeArea: { left: 0, top: 24, right: 400, bottom: 890, width: 400, height: 866 },
    capsule: { left: 312.8, right: 392, top: 10, bottom: 42, width: 79.2, height: 32 },
  },
  {
    name: "360x800",
    screenWidth: 360,
    screenHeight: 800,
    pixelRatio: 3,
    safeArea: { left: 0, top: 24, right: 360, bottom: 800, width: 360, height: 776 },
    capsule: { left: 272.8, right: 352, top: 10, bottom: 42, width: 79.2, height: 32 },
  },
  {
    name: "390x844",
    screenWidth: 390,
    screenHeight: 844,
    pixelRatio: 3,
    safeArea: { left: 0, top: 24, right: 390, bottom: 844, width: 390, height: 820 },
    capsule: { left: 302.8, right: 382, top: 10, bottom: 42, width: 79.2, height: 32 },
  },
  {
    name: "393x852",
    screenWidth: 393,
    screenHeight: 852,
    pixelRatio: 3,
    safeArea: { left: 0, top: 24, right: 393, bottom: 852, width: 393, height: 828 },
    capsule: { left: 305.8, right: 385, top: 10, bottom: 42, width: 79.2, height: 32 },
  },
  {
    name: "iphone-375x812-no-capsule",
    screenWidth: 375,
    screenHeight: 812,
    pixelRatio: 3,
    safeArea: { left: 0, top: 122.5, right: 375, bottom: 778, width: 375, height: 655.5 },
  },
];

const results = devices.map((device) => {
  const viewport = computeViewport(device);
  const insets = computeSafeAreaInsets(device, viewport);
  return {
    name: device.name,
    logicalHeight: insets.logicalHeight,
    rawTop: insets.top,
    topStart: insets.topStart,
    bottomSafe: insets.bottomSafe,
    capsule: insets.capsule ?? null,
    contentRightAtTop: getCapsuleAwareContentRight(
      insets.capsule,
      insets.topStart,
      insets.topStart + 88,
    ),
    contentRightMissingCapsule: getCapsuleAwareContentRight(undefined, 88, 176),
  };
});

console.log(JSON.stringify({ results }, null, 2));

const xiaomi = results[0];
if (!(xiaomi.topStart >= 86.75 && xiaomi.topStart <= 87)) process.exit(1);
if (!(xiaomi.bottomSafe >= 32)) process.exit(1);
if (xiaomi.contentRightAtTop !== 734) process.exit(1);
for (const entry of results) {
  if (!(entry.topStart >= 0 && entry.topStart < entry.logicalHeight)) {
    process.exit(1);
  }
  if (!(entry.bottomSafe >= 32)) process.exit(1);
  if (entry.contentRightAtTop !== 734) process.exit(1);
}
