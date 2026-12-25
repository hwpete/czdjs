import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "evidence", "f08", "ux-proposal");
const FONT = "Microsoft YaHei, PingFang SC, Noto Sans SC, sans-serif";

const C = {
  paper: "#F3E4BD",
  paper2: "#E9D8B4",
  paper3: "#DECBA4",
  ink: "#182B31",
  ink2: "#4C4234",
  line: "#8A7355",
  red: "#8F463B",
  red2: "#8A3B33",
  blue: "#2F6478",
  gold: "#7A5A1A",
  green: "#3F6B4F",
  white: "#F8EFD6",
  mask: "#182B31",
};

function esc(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function rect(x, y, w, h, fill, stroke = "none", sw = 1, rx = 0, opacity = 1) {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" opacity="${opacity}"/>`;
}

function text(x, y, value, size = 20, fill = C.ink, opts = {}) {
  const anchor = opts.anchor ?? "start";
  const weight = opts.bold ? "bold" : "normal";
  const family = opts.serif ? "SimSun, Songti SC, serif" : FONT;
  return `<text x="${x}" y="${y}" font-family="${family}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}" dominant-baseline="${opts.baseline ?? "middle"}">${esc(value)}</text>`;
}

function line(x1, y1, x2, y2, stroke = C.line, sw = 2, dash = "") {
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${sw}"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`;
}

function arrow(x1, y1, x2, y2, label = "", color = C.red) {
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  return [
    line(x1, y1, x2, y2, color, 3),
    `<polygon points="${x2},${y2} ${x2 - 12},${y2 - 7} ${x2 - 12},${y2 + 7}" fill="${color}"/>`,
    label ? text(mx, my - 14, label, 16, color, { anchor: "middle", bold: true }) : "",
  ].join("\n");
}

function screenFrame(title, subtitle, body) {
  return [
    `<g>`,
    rect(0, 0, 750, 1334, C.paper, C.line, 3),
    rect(0, 0, 750, 88, C.paper2),
    line(0, 88, 750, 88, C.line, 2),
    text(24, 44, title, 26, C.ink, { bold: true }),
    text(726, 44, subtitle, 18, C.ink2, { anchor: "end" }),
    body,
    `</g>`,
  ].join("\n");
}

function topBarPrep() {
  return [
    rect(8, 8, 88, 72, C.paper, C.line, 2, 6),
    text(52, 44, "‹", 30, C.ink, { anchor: "middle", bold: true }),
    rect(104, 8, 104, 72, C.paper, C.red, 3, 8),
    text(156, 44, "科技", 22, C.red, { anchor: "middle", bold: true }),
    rect(216, 8, 72, 72, C.paper, C.line, 2, 6),
    text(252, 44, "置", 22, C.ink, { anchor: "middle" }),
    rect(296, 8, 72, 72, C.paper, C.line, 2, 6),
    text(332, 44, "规", 22, C.ink, { anchor: "middle" }),
    rect(392, 22, 230, 44, C.paper3, C.line, 1, 22),
    text(507, 44, "第 3/10 回合 · 备战", 18, C.ink2, { anchor: "middle", bold: true }),
    text(730, 44, "30s", 34, C.ink, { anchor: "end", bold: true }),
  ].join("\n");
}

function prepScreen() {
  const body = [
    topBarPrep(),
    // field
    rect(12, 176, 726, 718, C.paper2, C.line, 2),
    text(375, 210, "折峡回阵地图（可拖动 / 缩放）", 20, C.ink2, { anchor: "middle" }),
    // wall bands
    rect(20, 184, 710, 44, C.red2, "none", 0, 4, 0.85),
    text(32, 206, "敌墙 5000 · 100%", 18, C.white, { bold: true }),
    rect(20, 842, 710, 44, C.blue, "none", 0, 4, 0.85),
    text(32, 864, "己墙 4858 · 97% · 待入场 2", 18, C.white, { bold: true }),
    // team rails
    rect(16, 240, 64, 560, C.paper, C.line, 2, 6, 0.9),
    text(48, 268, "敌 3", 18, C.ink, { anchor: "middle", bold: true }),
    rect(24, 288, 48, 44, C.paper3, C.line, 1, 4),
    rect(24, 336, 48, 44, C.paper3, C.line, 1, 4),
    rect(24, 384, 48, 44, C.paper3, C.line, 1, 4),
    rect(670, 240, 64, 560, C.paper, C.line, 2, 6, 0.9),
    text(702, 268, "我 5", 18, C.ink, { anchor: "middle", bold: true }),
    rect(678, 288, 48, 44, C.paper3, C.line, 1, 4),
    rect(678, 336, 48, 44, C.paper3, C.line, 1, 4),
    rect(678, 384, 48, 44, C.paper3, C.line, 1, 4),
    rect(678, 432, 48, 44, C.paper3, C.line, 1, 4),
    rect(678, 480, 48, 44, C.paper3, C.line, 1, 4),
    text(702, 560, "项高≥28", 14, C.red, { anchor: "middle", bold: true }),
    // farm row
    rect(12, 894, 726, 100, C.paper2, C.line, 2),
    ...[0, 1, 2, 3, 4].map((i) => rect(24 + i * 112, 902, 100, 84, C.paper3, C.line, 1, 6)),
    text(700, 922, "每回合 +1 粮", 16, C.ink2, { anchor: "end" }),
    // ops
    rect(0, 994, 750, 308, C.paper2, C.line, 2),
    text(24, 1030, "金 12", 22, C.ink, { bold: true }),
    text(120, 1030, "粮 3/5", 22, C.ink, { bold: true }),
    text(726, 1030, "单击出战/招农 · 长按换字 4 金", 18, C.ink2, { anchor: "end" }),
    ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) =>
      rect(39 + i * 90, 1082, 84, 106, C.paper, C.line, 2, 6),
    ),
    text(81, 1135, "关", 34, C.ink, { anchor: "middle", bold: true, serif: true }),
    text(171, 1135, "张", 34, C.ink, { anchor: "middle", bold: true, serif: true }),
    text(261, 1135, "赵", 34, C.ink, { anchor: "middle", bold: true, serif: true }),
    text(351, 1135, "空位", 18, C.ink2, { anchor: "middle" }),
    rect(16, 1204, 355, 88, C.paper, C.line, 2, 8),
    text(193, 1248, "征兵 · 4金币", 24, C.ink, { anchor: "middle", bold: true }),
    rect(379, 1204, 355, 88, C.red, C.gold, 2, 8),
    text(556, 1248, "锁定本回合", 24, C.white, { anchor: "middle", bold: true }),
    text(375, 1318, "底部安全区 32", 14, C.ink2, { anchor: "middle" }),
  ].join("\n");
  return screenFrame("SCR-05 备战（方案 A）", "顶栏科技改文字 chip · 提示合并一行 · 侧栏项高≥28", body);
}

function techScreen() {
  const body = [
    // dimmed prep backdrop
    rect(0, 88, 750, 1246, C.paper2, "none", 0, 0, 0.55),
    rect(0, 88, 750, 88, C.paper2, C.line, 2),
    text(24, 132, "第 3/10 回合 · 科技", 22, C.ink, { bold: true }),
    text(430, 132, "金 12 · 粮 3/5", 18, C.ink2),
    text(660, 132, "28s", 30, C.red, { anchor: "end", bold: true }),
    text(722, 132, "×", 30, C.ink, { anchor: "end", bold: true }),
    // sheet
    rect(12, 360, 726, 700, C.paper, C.line, 3, 12),
    text(40, 408, "选择科技", 30, C.ink, { bold: true, serif: true }),
    text(716, 408, "默认项：未选时自动采用", 16, C.ink2, { anchor: "end" }),
    // cards
    rect(40, 448, 224, 260, C.paper2, C.red, 3, 8),
    text(152, 486, "默认", 16, C.red, { anchor: "middle", bold: true }),
    text(152, 540, "强弩", 30, C.ink, { anchor: "middle", bold: true, serif: true }),
    text(152, 590, "军事 · 二阶", 18, C.ink2, { anchor: "middle" }),
    text(152, 640, "攻击 +14%", 24, C.ink, { anchor: "middle", bold: true }),
    text(152, 684, "弓兵", 18, C.ink2, { anchor: "middle" }),
    rect(276, 448, 224, 260, C.paper2, C.red, 4, 8),
    text(388, 486, "暂选", 16, C.red, { anchor: "middle", bold: true }),
    text(388, 540, "加固", 30, C.ink, { anchor: "middle", bold: true, serif: true }),
    text(388, 590, "城防 · 一阶", 18, C.ink2, { anchor: "middle" }),
    text(388, 640, "城墙减伤 +8%", 24, C.ink, { anchor: "middle", bold: true }),
    text(388, 684, "己方城墙", 18, C.ink2, { anchor: "middle" }),
    rect(512, 448, 224, 260, C.paper2, C.line, 2, 8),
    text(624, 540, "广屯", 30, C.ink, { anchor: "middle", bold: true, serif: true }),
    text(624, 590, "农业 · 一阶", 18, C.ink2, { anchor: "middle" }),
    text(624, 640, "屯田位 +1", 24, C.ink, { anchor: "middle", bold: true }),
    text(624, 684, "屯田位", 18, C.ink2, { anchor: "middle" }),
    // confirm
    rect(40, 740, 670, 88, C.red, C.gold, 2, 8),
    text(375, 784, "确认科技并锁定本回合", 26, C.white, { anchor: "middle", bold: true }),
    text(375, 864, "确认后本轮立即生效，不可改选", 18, C.ink2, { anchor: "middle", bold: true }),
    text(375, 898, "关闭不确认，倒计时继续 · 到点自动采用暂选/默认项", 16, C.ink2, { anchor: "middle" }),
    text(375, 1010, "面板自下滑入 240ms · 底图/倒计时保持可见", 18, C.red, { anchor: "middle", bold: true }),
  ].join("\n");
  return screenFrame("SCR-06 科技（方案 A）", "备战上方滑入纸卷面板 · 确认语义明确", body);
}

function lockScreen() {
  const body = [
    topBarPrep(),
    rect(12, 176, 726, 718, C.paper2, C.line, 2),
    text(375, 210, "折峡回阵地图（保持可见，不压暗整屏）", 20, C.ink2, { anchor: "middle" }),
    rect(20, 184, 710, 44, C.red2, "none", 0, 4, 0.85),
    text(32, 206, "敌墙 5000 · 100%", 18, C.white, { bold: true }),
    rect(20, 842, 710, 44, C.blue, "none", 0, 4, 0.85),
    text(32, 864, "己墙 4858 · 97% · 待入场 2", 18, C.white, { bold: true }),
    // seal
    rect(185, 470, 380, 116, C.red, C.red2, 3, 4),
    text(375, 528, "已 锁 定", 48, C.white, { anchor: "middle", bold: true, serif: true }),
    // status
    rect(180, 300, 390, 56, C.paper, C.line, 2, 28),
    text(375, 328, "等待对手 1s  ◔ 进度环", 22, C.ink, { anchor: "middle", bold: true }),
    rect(180, 650, 180, 48, C.paper, C.red, 2, 24),
    text(270, 674, "己方 已锁定 ✓", 18, C.red, { anchor: "middle", bold: true }),
    rect(390, 650, 180, 48, C.paper, C.line, 2, 24),
    text(480, 674, "对手 准备中…", 18, C.ink2, { anchor: "middle" }),
    rect(0, 994, 750, 308, C.paper2, C.line, 2),
    text(375, 1100, "等待对手…（不可操作 · 返回/设置保留）", 24, C.ink2, { anchor: "middle" }),
    text(375, 1180, "原地封阵：朱印 180ms + 1s 进度环；无整页 replace / 无 55% 深色遮罩", 18, C.red, { anchor: "middle", bold: true }),
  ].join("\n");
  return screenFrame("SCR-07 锁定等待（方案 A）", "原地封阵 · 不切页 · 不黑屏", body);
}

function battleScreen() {
  const body = [
    rect(8, 8, 88, 72, C.paper, C.line, 2, 6),
    text(52, 44, "‹", 30, C.ink, { anchor: "middle", bold: true }),
    rect(104, 8, 72, 72, C.paper, C.line, 2, 6),
    text(140, 44, "置", 22, C.ink, { anchor: "middle" }),
    rect(200, 22, 300, 44, C.paper3, C.line, 1, 22),
    text(350, 44, "第 3/10 回合 · 战斗", 20, C.ink2, { anchor: "middle", bold: true }),
    text(730, 44, "8.7s", 34, C.ink, { anchor: "end", bold: true }),
    // field
    rect(12, 176, 726, 1054, C.paper2, C.line, 2),
    text(375, 210, "折峡回阵地图（同底推镜 320ms · 无黑遮罩）", 20, C.ink2, { anchor: "middle" }),
    rect(20, 184, 710, 44, C.red2, "none", 0, 4, 0.85),
    text(32, 206, "敌墙 5000 · 100%", 18, C.white, { bold: true }),
    rect(20, 1178, 710, 44, C.blue, "none", 0, 4, 0.85),
    text(32, 1200, "己墙 4858 · 97% · 待入场 2", 18, C.white, { bold: true }),
    // tokens
    ...[
      [240, 420, "关", C.blue],
      [330, 470, "张", C.blue],
      [420, 520, "赵", C.blue],
      [300, 760, "曹", C.red2],
      [390, 810, "诸", C.red2],
      [480, 860, "吕", C.red2],
    ].map(([x, y, g, color]) =>
      [
        `<circle cx="${x}" cy="${y}" r="26" fill="${C.paper}" stroke="${color}" stroke-width="4"/>`,
        text(x, y + 1, g, 26, C.ink, { anchor: "middle", bold: true, serif: true }),
      ].join("\n"),
    ),
    // ops
    rect(0, 1230, 750, 72, C.paper2, C.line, 2),
    text(20, 1266, "自动战斗中 · 第 3/10 回合 · 剩余 8.7s", 20, C.ink, { bold: true }),
    rect(560, 1244, 170, 44, C.paper, C.red, 2, 22),
    text(645, 1266, "已选科技 2", 18, C.red, { anchor: "middle", bold: true }),
    text(375, 1318, "底部安全区 32", 14, C.ink2, { anchor: "middle" }),
  ].join("\n");
  return screenFrame("SCR-08 战斗（方案 A）", "顶栏精简 · 操作条去 tick · 同底入场", body);
}

function resultScreen() {
  const body = [
    text(375, 150, "胜 利", 64, C.red, { anchor: "middle", bold: true, serif: true }),
    rect(235, 196, 280, 44, C.paper2, C.red, 2, 22),
    text(375, 218, "拆墙胜利 · 第 10 回合", 20, C.ink, { anchor: "middle", bold: true }),
    // wall panel
    rect(16, 260, 718, 136, C.paper2, C.line, 2, 8),
    text(32, 284, "城墙余量", 20, C.ink, { bold: true }),
    text(32, 330, "己 4858 / 5000 · 97%", 20, C.blue, { bold: true }),
    text(32, 372, "敌 0 / 5000 · 0%", 20, C.red2, { bold: true }),
    // reward panel
    rect(16, 408, 718, 300, C.paper2, C.line, 2, 8),
    text(32, 440, "获得碎片", 22, C.ink, { bold: true }),
    rect(32, 462, 686, 66, C.paper, C.line, 1, 6),
    text(52, 495, "关羽碎片 +1", 22, C.ink, { bold: true }),
    text(52, 560, "首胜额外 +1", 18, C.red, { bold: true }),
    text(52, 610, "查看新解锁 ›", 20, C.red, { bold: true }),
    text(52, 660, "奖励含随机加成 ⓘ", 18, C.ink2),
    text(52, 692, "奖励已保存", 16, C.green, { bold: true }),
    // detail toggle
    rect(16, 720, 718, 88, C.paper, C.line, 2, 8),
    text(375, 764, "查看详细数据 ›", 22, C.ink, { anchor: "middle", bold: true }),
    // buttons
    rect(16, 1124, 718, 96, C.red, C.gold, 2, 8),
    text(375, 1172, "再来一局", 28, C.white, { anchor: "middle", bold: true }),
    rect(16, 1232, 718, 88, C.paper, C.line, 2, 8),
    text(375, 1276, "返回主界面", 24, C.ink, { anchor: "middle", bold: true }),
    text(375, 1318, "底部安全区 32", 14, C.ink2, { anchor: "middle" }),
  ].join("\n");
  return screenFrame("SCR-09 结算（方案 A）", "单层错层入场 320ms · 奖励已保存", body);
}

function flowOverview() {
  const W = 1800;
  const H = 860;
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`,
    rect(0, 0, W, H, "#FBF6E8"),
    text(40, 48, "字战三国 · 对局全程体验优化（方案 A：纸墨同底 · 阶段化对局流）", 30, C.ink, { bold: true }),
    text(40, 86, "正常模式时长；reduced_effects 统一 60–80ms 纯淡入/无位移；不改玩法/数值/存档/随机/资源", 18, C.ink2),
  ];
  // Row 1: entry
  const y1 = 150;
  const stages1 = [
    ["首页", "SCR-01", 200],
    ["匹配中", "1.5s · SCR-04a", 220],
    ["匹配成功", "1.0s · SCR-04b", 220],
    ["纸墨入场", "2.0s · 推镜 320→1500 定格", 280],
    ["首轮备战", "30s · SCR-05", 240],
  ];
  let x = 40;
  for (let i = 0; i < stages1.length; i += 1) {
    const [name, sub, w] = stages1[i];
    parts.push(rect(x, y1, w, 96, C.paper2, C.line, 2, 10));
    parts.push(text(x + w / 2, y1 + 34, name, 22, C.ink, { anchor: "middle", bold: true }));
    parts.push(text(x + w / 2, y1 + 66, sub, 15, C.ink2, { anchor: "middle" }));
    if (i < stages1.length - 1) {
      parts.push(arrow(x + w + 6, y1 + 48, x + w + 54, y1 + 48, i === 0 ? "fade 240" : i === 2 ? "同底交接" : "", C.red));
    }
    x += w + 60;
  }
  // Row 2: round loop
  const y2 = 360;
  parts.push(text(40, y2 - 26, "回合循环（第 1–10 回合；第 3/6/9 回合科技三选一）", 22, C.ink, { bold: true }));
  const stages2 = [
    ["备战", "30s", 170],
    ["科技面板", "3/6/9 回合 · 滑入 240ms", 260],
    ["原地封阵", "1s · 朱印 + 进度环", 230],
    ["战斗", "13s / 130 tick · 同底推镜 320ms", 300],
    ["回合结束", "600ms · 城墙摘要", 210],
    ["下一轮备战", "同底交接 200ms", 220],
  ];
  x = 40;
  for (let i = 0; i < stages2.length; i += 1) {
    const [name, sub, w] = stages2[i];
    parts.push(rect(x, y2, w, 96, i === 2 ? C.paper3 : C.paper2, i === 2 ? C.red : C.line, 2, 10));
    parts.push(text(x + w / 2, y2 + 34, name, 22, C.ink, { anchor: "middle", bold: true }));
    parts.push(text(x + w / 2, y2 + 66, sub, 15, C.ink2, { anchor: "middle" }));
    if (i < stages2.length - 1) {
      parts.push(arrow(x + w + 6, y2 + 48, x + w + 54, y2 + 48, "", C.red));
    }
    x += w + 60;
  }
  // loop back arrow
  parts.push(`<path d="M ${x - 60} ${y2 + 110} C ${x - 60} ${y2 + 170}, 120 ${y2 + 170}, 120 ${y2 + 110}" fill="none" stroke="${C.red}" stroke-width="3" stroke-dasharray="8 6"/>`);
  parts.push(`<polygon points="120,${y2 + 110} 113,${y2 + 122} 127,${y2 + 122}" fill="${C.red}"/>`);
  parts.push(text(620, y2 + 160, "回合循环（第 10 回合后进入结算）", 16, C.red, { anchor: "middle", bold: true }));
  // Row 3: result
  const y3 = 610;
  parts.push(text(40, y3 - 26, "对局结束", 22, C.ink, { bold: true }));
  const stages3 = [
    ["战斗末帧定格", "纸墨覆盖 200ms", 240],
    ["结算 SCR-09", "错层入场 320ms · 奖励已保存", 320],
    ["再来一局", "纸墨擦除 240ms → 匹配页", 260],
    ["返回主界面", "纸墨擦除 240ms", 220],
  ];
  x = 40;
  for (let i = 0; i < stages3.length; i += 1) {
    const [name, sub, w] = stages3[i];
    parts.push(rect(x, y3, w, 96, C.paper2, C.line, 2, 10));
    parts.push(text(x + w / 2, y3 + 34, name, 22, C.ink, { anchor: "middle", bold: true }));
    parts.push(text(x + w / 2, y3 + 66, sub, 15, C.ink2, { anchor: "middle" }));
    if (i < stages3.length - 1) {
      parts.push(arrow(x + w + 6, y3 + 48, x + w + 54, y3 + 48, "", C.red));
    }
    x += w + 60;
  }
  // legend
  parts.push(rect(40, 770, 1720, 56, C.paper, C.line, 1, 8));
  parts.push(text(60, 798, "动效：反馈<100ms · 小元素150–200ms · 面板200–240ms · 全屏阶段240–320ms · 出场≈入场2/3 · ease-out入/ease-in出 · reduced 60–80ms 纯淡入", 17, C.ink2));
  parts.push(`</svg>`);
  return parts.join("\n");
}

function wireframesAll() {
  const screens = [
    ["备战 SCR-05", prepScreen()],
    ["科技 SCR-06", techScreen()],
    ["锁定等待 SCR-07", lockScreen()],
    ["战斗 SCR-08", battleScreen()],
    ["结算 SCR-09", resultScreen()],
  ];
  const scale = 0.6;
  const sw = 750 * scale;
  const sh = 1334 * scale;
  const gapX = 40;
  const gapY = 70;
  const W = 40 + sw * 3 + gapX * 2 + 40;
  const H = 90 + (sh + gapY) * 2 + 20;
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`,
    rect(0, 0, W, H, "#FBF6E8"),
    text(40, 44, "字战三国 · 对局全程优化方案 A 线框（750×1334 逻辑视口示意，非真机截图）", 26, C.ink, { bold: true }),
  ];
  const positions = [
    [40, 90],
    [40 + sw + gapX, 90],
    [40 + (sw + gapX) * 2, 90],
    [40 + (sw + gapX) * 0.5, 90 + sh + gapY],
    [40 + (sw + gapX) * 1.5, 90 + sh + gapY],
  ];
  screens.forEach(([label, svg], index) => {
    const [x, y] = positions[index];
    parts.push(text(x, y - 16, label, 20, C.red, { bold: true }));
    parts.push(`<g transform="translate(${x},${y}) scale(${scale})">${svg}</g>`);
  });
  parts.push(`</svg>`);
  return parts.join("\n");
}

await mkdir(OUT_DIR, { recursive: true });
await writeFile(path.join(OUT_DIR, "flow-overview.svg"), `${flowOverview()}\n`, "utf8");
await writeFile(path.join(OUT_DIR, "wireframes-all.svg"), `${wireframesAll()}\n`, "utf8");
console.log("wrote evidence/f08/ux-proposal/flow-overview.svg and wireframes-all.svg");
