import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DESIGN_DIR =
  process.env.ZZDJS_DESIGN_DIR ?? path.resolve(ROOT, "..", "zzdjs_design");
const ACCEPTANCE_PATH = path.join(
  DESIGN_DIR,
  "sys_design",
  "字战三国_验收用例_v2.0.md",
);
const UI_SPEC_PATH = path.join(
  DESIGN_DIR,
  "ui_design",
  "字战三国_UI设计规格_v0.1.md",
);
const UI_STATE_PATH = path.join(
  DESIGN_DIR,
  "ui_design",
  "字战三国_UI状态表_v0.1.csv",
);
const OUTPUT_PATH = path.join(ROOT, "tests", "case-map.csv");

const HEADER = [
  "case_id",
  "source",
  "source_ref",
  "type",
  "summary",
  "owner_ticket",
  "owner_task",
  "related_tasks",
  "automation",
  "test_files",
  "evidence_path",
  "status",
  "notes",
];

const TASK_TO_TICKET = Object.freeze({
  "D-01": "JYKJ-45",
  "D-02": "JYKJ-46",
  "D-03": "JYKJ-47",
  "D-04": "JYKJ-48",
  "T-00": "JYKJ-52",
  "E-07": "JYKJ-50",
  "E-08": "JYKJ-51",
  "A-01": "JYKJ-53",
  "C-01": "JYKJ-54",
  "B-00": "JYKJ-55",
  "A-02": "JYKJ-56",
  "C-02": "JYKJ-57",
  "C-04": "JYKJ-58",
  "B-07": "JYKJ-59",
  "B-09": "JYKJ-60",
  "C-03": "JYKJ-61",
  "C-07": "JYKJ-62",
  "C-12": "JYKJ-63",
  "B-04": "JYKJ-64",
  "B-03": "JYKJ-65",
  "B-17": "JYKJ-66",
  "B-10": "JYKJ-67",
  "B-01": "JYKJ-68",
  "B-05": "JYKJ-69",
  "B-06": "JYKJ-70",
  "B-11": "JYKJ-71",
  "B-12": "JYKJ-72",
  "C-05": "JYKJ-73",
  "B-02": "JYKJ-74",
  "C-06": "JYKJ-75",
  "C-09": "JYKJ-76",
  "B-08": "JYKJ-77",
  "C-08": "JYKJ-78",
  "C-10": "JYKJ-79",
  "C-11": "JYKJ-80",
  "B-13": "JYKJ-81",
  "B-14": "JYKJ-82",
  "B-16": "JYKJ-83",
  "B-15": "JYKJ-84",
  "E-09": "JYKJ-85",
  "T-01": "JYKJ-86",
  "F-14": "JYKJ-115",
  "F-17": "JYKJ-123",
  "B-03R": "JYKJ-124",
});
const KNOWN_TICKETS = new Set(Object.values(TASK_TO_TICKET));

const SCREEN_TO_TASK = Object.freeze({
  "SCR-00": "B-01",
  "SCR-01": "B-02",
  "SCR-02": "B-04",
  "SCR-03": "B-03",
  "SCR-04": "B-08",
  "SCR-05": "B-10",
  "SCR-06": "B-12",
  "SCR-07": "B-13",
  "SCR-08": "B-14",
  "SCR-09": "B-15",
  "SCR-10": "B-05",
  "SCR-11": "B-16",
  "SCR-12": "B-17",
  "SCR-13": "B-09",
  "SCR-15": "B-07",
  "SCR-16": "B-07",
  "SCR-17": "B-07",
  "SCR-18": "C-12",
  "OVL-02": "B-14",
  "OVL-03": "B-00",
  "OVL-04": "B-09",
  "OVL-05": "B-12",
  "OVL-06": "B-06",
  "OVL-07": "B-04",
});

const UI_SECTION_RELATED = Object.freeze({
  "12.1": ["B-01", "B-08", "B-09"],
  "12.2": ["B-03", "C-01"],
  "12.3": ["B-11", "C-04", "C-07"],
  "12.4": ["C-07", "C-09"],
  "12.5": ["C-05", "C-06", "B-10"],
  "12.6": ["C-10", "C-12"],
  "12.7": ["B-00", "E-09", "B-14"],
});

const UI_SECTION_DEFAULT = Object.freeze({
  "12.1": "B-02",
  "12.2": "B-04",
  "12.3": "B-10",
  "12.4": "B-12",
  "12.5": "B-14",
  "12.6": "B-15",
  "12.7": "B-00",
});

const UI_ID_TASK_OVERRIDES = Object.freeze({
  "UI-AC-08": "B-03R",
  "UI-AC-113": "B-03R",
  "UI-AC-132": "B-03R",
  "UI-AC-11": "B-11",
  "UI-AC-12": "B-11",
  "UI-AC-13": "B-11",
  "UI-AC-14": "B-11",
  "UI-AC-15": "B-11",
  "UI-AC-17": "C-09",
  "UI-AC-44": "B-17",
  "UI-AC-45": "B-11",
  "UI-AC-50": "B-09",
  "UI-AC-57": "B-17",
  "UI-AC-61": "B-00",
  "UI-AC-62": "B-00",
  "UI-AC-63": "B-00",
  "UI-AC-64": "B-00",
  "UI-AC-65": "B-00",
  "UI-AC-66": "B-00",
  "UI-AC-67": "B-00",
  "UI-AC-69": "B-10",
  "UI-AC-70": "B-10",
  "UI-AC-71": "B-10",
  "UI-AC-72": "B-12",
  "UI-AC-73": "E-09",
  "UI-AC-74": "E-09",
  "UI-AC-75": "E-09",
  "UI-AC-76": "E-09",
  "UI-AC-77": "D-01",
  "UI-AC-78": "D-01",
  "UI-AC-79": "D-01",
  "UI-AC-80": "B-02",
  "UI-AC-81": "B-10",
  "UI-AC-82": "B-12",
  "UI-AC-83": "B-14",
  "UI-AC-84": "B-15",
  "UI-AC-85": "B-00",
  "UI-AC-86": "E-09",
  "UI-AC-87": "B-14",
  "UI-AC-88": "B-05",
  "UI-AC-89": "B-02",
  "UI-AC-90": "B-02",
  "UI-AC-91": "B-07",
  "UI-AC-92": "B-07",
  "UI-AC-93": "B-07",
  "UI-AC-94": "B-06",
  "UI-AC-95": "B-02",
  "UI-AC-96": "D-01",
  "UI-AC-97": "D-01",
  "UI-AC-98": "B-00",
  "UI-AC-99": "B-14",
  "UI-AC-100": "B-14",
  "UI-AC-101": "B-07",
  "UI-AC-102": "B-01",
  "UI-AC-103": "B-12",
  "UI-AC-104": "B-10",
  "UI-AC-105": "B-00",
  "UI-AC-106": "B-10",
  "UI-AC-107": "B-00",
  "UI-AC-108": "B-14",
  "UI-AC-109": "B-02",
  "UI-AC-115": "B-11",
  "UI-AC-116": "B-11",
  "UI-AC-117": "B-11",
  "UI-AC-118": "B-11",
  "UI-AC-119": "B-10",
  "UI-AC-120": "B-02",
  "UI-AC-121": "B-14",
  "UI-AC-122": "B-00",
  "UI-AC-123": "B-10",
  "UI-AC-124": "B-10",
  "UI-AC-125": "B-10",
  "UI-AC-126": "B-14",
  "UI-AC-41": "F-14",
  "UI-AC-127": "F-14",
  "UI-AC-111": "F-17",
  "UI-AC-128": "B-04",
  "UI-AC-129": "B-03",
  "UI-AC-130": "C-12",
  "UI-AC-131": "B-01",
});

const UI_STATUS_OVERRIDES = Object.freeze({
  "UI-AC-30": {
    status: "阻塞（待确认）",
    notes: "首版无地形效果，仅保留后续版本定义；不纳入首版验收",
  },
  "UI-AC-33": {
    status: "阻塞（待确认）",
    notes: "首版无拒马，仅保留后续版本定义；不纳入首版验收",
  },
  "UI-AC-42": {
    status: "阻塞（待确认）",
    notes: "B-17 保留页，首版无联网/重连入口，不纳入首版验收",
  },
  "UI-AC-43": {
    status: "阻塞（待确认）",
    notes: "B-17 保留页，首版无联网/重连入口，不纳入首版验收",
  },
  "UI-AC-44": {
    status: "阻塞（待确认）",
    notes: "B-17 保留页，首版无联网/重连入口，不纳入首版验收",
  },
  "UI-AC-56": {
    status: "阻塞（待确认）",
    notes: "B-17 保留页，首版无联网/重连入口，不纳入首版验收",
  },
  "UI-AC-57": {
    status: "阻塞（待确认）",
    notes: "B-17 保留页，首版无联网/重连入口，不纳入首版验收",
  },
  "UI-AC-46": {
    status: "部分覆盖",
    notes: "B-01 本地单测+状态帧覆盖 LD01/LD02/LD03 错误原因主位/错误码辅助/重试返回/版本不兼容不覆盖旧存档；抖音真机与真实平台环境未验证",
  },
  "UI-AC-41": {
    status: "部分覆盖",
    notes: "F-14 首启直达主界面：tests/flow-e2e.test.mjs、tests/boot.test.mjs、tests/home.test.mjs；截图证据 evidence/f14/；抖音真机未验证",
  },
  "UI-AC-127": {
    status: "部分覆盖",
    notes: "F-14 轻量规则引导：备战规则弹窗与页内常驻提示行（tests/prep.test.mjs、tests/prep-actions.test.mjs）；抖音真机未验证",
  },
  "UI-AC-131": {
    status: "部分覆盖",
    notes: "B-01 本地单测+状态帧覆盖三号信息「待发行提供」、适龄占位不写死 8+、健康忠告全文、最短 3s 默认；实际编号/最终适龄等级/平台 CADPA 标准图标待发行合规提供，真机未验证",
  },
  "UI-AC-94": {
    status: "部分覆盖",
    notes: "B-06 本地单测+状态帧覆盖 OVL-06 已授权/未授权/无存档/改名成功失败与 88 热区；tests/profile.test.mjs；B-02 主界面头像入口、平台输入法与真机未验证",
  },
  "UI-AC-22": {
    status: "部分覆盖",
    notes: "B-12 本地单测+状态帧覆盖 SCR-06 三卡/默认项角标/共用倒计时展示（tests/tech-ui.test.mjs、evidence/b12）；C-09 状态机计时与真机未验证",
  },
  "UI-AC-23": {
    status: "部分覆盖",
    notes: "B-12 本地单测覆盖暂选后关闭再打开保留暂选与共用倒计时不变；状态帧 SCR06-T02/T06；C-09 实机计时与真机未验证",
  },
  "UI-AC-24": {
    status: "部分覆盖",
    notes: "B-12 本地单测覆盖超时自动确认暂选并提示（调用 C-07 resolveTechDeadline）；C-09 时钟驱动与真机未验证",
  },
  "UI-AC-25": {
    status: "部分覆盖",
    notes: "B-12 本地单测+状态帧覆盖超时无暂选应用默认项并提示「已应用默认项」；C-09 时钟驱动与真机未验证",
  },
  "UI-AC-26": {
    status: "部分覆盖",
    notes: "B-12 本地单测覆盖已确认后其他卡禁用不可改选、重复确认不重复应用；真机未验证",
  },
  "UI-AC-27": {
    status: "部分覆盖",
    notes: "B-12 本地单测+详情覆盖同族升阶显示替换旧档与差值（当前 T1 → T2 替换旧档）；复用 C-07 事务；真机未验证",
  },
  "UI-AC-28": {
    status: "部分覆盖",
    notes: "B-12 本地单测+状态帧覆盖池不足 2 卡提示与空池跳过提示、不报错卡死；C-09 池耗尽实际流程与真机未验证",
  },
  "UI-AC-49": {
    status: "部分覆盖",
    notes: "B-12 本地单测+状态帧覆盖 OVL-05 方向/等级/效果/目标/档位变化/叠加/时长/生效；×(88)/点空白收起；真机未验证",
  },
  "UI-AC-72": {
    status: "部分覆盖",
    notes: "B-12 本地单测+状态帧覆盖点详情按钮/长按展开、关闭≠确认/放弃、计时不重置；OVL-05 详情内确认该卡；真机未验证",
  },
  "UI-AC-38": {
    status: "部分覆盖",
    notes: "B-05 本地单测+状态帧覆盖 SCR-10 设置项即时生效/跨局持久化/恢复默认只重置偏好/88 热区（tests/settings.test.mjs、evidence/b05）；B-02 主界面与局内入口接线、抖音真机未验证",
  },
  "UI-AC-39": {
    status: "部分覆盖",
    notes: "B-05 本地单测覆盖局内打开设置不暂停倒计时（state.countdownPaused=false 且调用方倒计时继续）；C-09 真实回合计时与抖音真机未验证",
  },
  "UI-AC-68": {
    status: "阻塞（待确认）",
    notes: "U17 默认不做；未获游戏设计师/决策人批准前不实现 +5s；B-05 仅在帮助与提示以非控件说明展示待确认口径，不提供开关",
  },
  "UI-AC-111": {
    status: "部分覆盖",
    notes: "F-17 UX-01 v0.2：本地单测覆盖标题/徽标/装备摘要/筛选空态+查看全部/底部详情面板限高滚动与命中/当前装备项/底栏三态/离开自动保存失败留页/Q4 装备保留/大字无重叠与面板滚动（tests/loadout.test.mjs、tests/flow-e2e.test.mjs、evidence/ux01/ux01-v0.2-*）；真机胶囊/安全区/字体/拖拽手感/对比度未验证",
  },
  "UI-AC-08": {
    status: "部分覆盖",
    notes: "B-03R UX-02 方案 B：图鉴可解锁项静态 3px 朱红 +「解锁」主按钮（无发光/角标/旧胶囊），直接解锁无确认弹窗、不扣碎片、不自动改阵容/装备（tests/dex.test.mjs、evidence/ux02/）；B-04 阵容部分与原真机项另计",
  },
  "UI-AC-113": {
    status: "部分覆盖",
    notes: "B-03R UX-02 方案 B：本地单测覆盖 3 列 3:4、Tab 已拥有/总数、状态/槽位筛选与稳定解锁优先排序、条件提示、无结果清除、三态与未上阵/已装备、详情底部抽屉、直接解锁与成功/失败反馈、溢出碎片、滚动、大字仍 3 列、空池/配置错误兜底（tests/dex.test.mjs、evidence/ux02/ux02-render-summary.json）；真机触控/滚动/安全区/对比度未验证",
  },
  "UI-AC-132": {
    status: "部分覆盖",
    notes: "B-03R UX-02 方案 B：本地单测覆盖 3 列网格/筛选排序/三态/条件提示/详情抽屉/直接解锁/溢出/无结果/空池/配置错误/大字不重叠（tests/dex.test.mjs、evidence/ux02/ux02-render-summary.json）；真机触控/滚动/安全区/对比度未验证",
  },
});

const TC_UI_TASK = Object.freeze({
  "TC-UI-01": "B-10",
  "TC-UI-02": "B-01",
  "TC-UI-03": "B-10",
  "TC-UI-04": "C-10",
  "TC-UI-05": "B-00",
  "TC-UI-06": "B-01",
  "TC-UI-07": "C-12",
  "TC-UI-08": "F-17",
  "TC-UI-09": "B-03R",
});

const TC_PREFIX_RULES = Object.freeze({
  OCC: { task: "C-03", related: ["C-01", "C-02", "E-07"] },
  AV: { task: "C-03", related: ["C-01", "C-02", "E-07"] },
  PATH: { task: "C-03", related: ["C-01", "C-02", "E-07"] },
  TGT: { task: "C-05", related: ["C-03", "E-07"] },
  CBT: { task: "C-05", related: ["C-03", "E-07"] },
  WIN: { task: "C-05", related: ["C-03", "E-07"] },
  SHLD: { task: "C-05", related: ["C-03", "E-07"] },
  ORD: { task: "C-05", related: ["C-03", "E-07"] },
  FORM: { task: "C-06", related: ["C-05", "C-01"] },
  SCT: { task: "C-06", related: ["C-05", "C-01"] },
  BAR: { task: "C-04", related: ["C-10", "B-11", "E-07"] },
  PITY: { task: "C-04", related: ["E-07", "C-02"] },
  ECON: { task: "C-04", related: ["C-05", "C-09"] },
  FARM: { task: "C-04", related: ["B-10"] },
  FOOD: { task: "C-04", related: ["B-10"] },
  DROP: { task: "C-10", related: ["C-04", "E-07"] },
  TECH: { task: "C-07", related: ["C-09", "C-04"] },
  TUT: { task: "F-14", related: ["B-01", "B-02", "B-10", "C-04", "C-09"] },
  ERR: { task: "B-11", related: ["C-04", "B-10"] },
  DET: { task: "C-11", related: ["E-07", "E-08", "C-09"] },
  SAVE: { task: "E-08", related: ["E-07", "C-10", "C-11"] },
  PRE: { task: "B-04", related: ["B-02", "C-01"] },
  RES: { task: "B-15", related: ["C-10", "C-11", "B-03"] },
  META: { task: "B-03", related: ["C-10", "B-04"] },
});

const COVERED = Object.freeze({
  "TC-TUT-01": {
    status: "部分覆盖",
    test_files: "tests/flow-e2e.test.mjs;tests/boot.test.mjs;tests/home.test.mjs",
    evidence_path: "evidence/f14/verification.md",
    notes: "F-14 本地覆盖：清空存储首启直接进入 SCR-01、无教程入口/SCR-11、人机可开局、玩家仍禁用、无合法阵容拦截；抖音开发者工具/真机未验证",
  },
  "TC-TUT-02": {
    status: "部分覆盖",
    test_files: "tests/prep.test.mjs;tests/prep-actions.test.mjs",
    evidence_path: "evidence/f14/verification.md",
    notes: "F-14 本地覆盖：备战规则弹窗可开关、页内常驻提示行可见、不弹窗不暂停倒计时；抖音真机未验证",
  },
  "TC-TUT-03": {
    status: "部分覆盖",
    test_files: "tests/save.test.mjs;tests/flow-e2e.test.mjs;tests/home.test.mjs;tests/boot.test.mjs",
    evidence_path: "evidence/f14/verification.md",
    notes: "F-14 本地覆盖：含 teaching 字段旧档加载/迁移与结算回放回归；教程页/SCR-11/SCR-01c/探针清理及无残留引用；抖音真机未验证",
  },
  "TC-UI-06": {
    status: "已覆盖（本地单测）",
    test_files: "tests/boot.test.mjs",
    evidence_path: "evidence/b01/verification.md",
    notes: "B-01 本地单测覆盖三号标签齐全、值「待发行提供」不伪造编号、健康忠告全文、适龄「待发行合规确认（8+/12+ 复核）」不写死 8+、最短展示 3s 默认、无假百分比；实际发行编号/最终适龄等级/平台 CADPA 标准图标与抖音真机未验证",
  },
  "TC-UI-08": {
    status: "已覆盖（本地单测）",
    test_files: "tests/loadout.test.mjs;tests/flow-e2e.test.mjs",
    evidence_path: "evidence/ux01/ux01-v0.2-render-summary.json",
    notes: "F-17 UX-01 v0.2：标题阵容居中无返回、槽位徽标+装备摘要、筛选空态+查看全部、底部详情面板贴底限高/拖拽滚动/裁剪命中/关闭方式/无新增上阵按钮、当前装备项描边、底栏三态与手动保存失败、离开自动保存失败留页与重试、Q4 替换/下阵/互换保留装备与持久化、大字无重叠且面板可滚动；真机胶囊/安全区/字体/拖拽手感/对比度未验证",
  },
  "TC-UI-09": {
    status: "已覆盖（本地单测）",
    test_files: "tests/dex.test.mjs",
    evidence_path: "evidence/ux02/ux02-render-summary.json",
    notes: "B-03R UX-02 方案 B：3 列 3:4 网格（231.33×308.44、可见 2 行/6 格、>6 拖动滚动）、Tab 已拥有/总数、状态筛选+稳定解锁优先排序+装备槽位交集、条件提示、三态（未解锁保留灰名/可解锁静态 3px 朱红+解锁按钮/已拥有未上阵或已装备）、详情底部抽屉、直接解锁无确认弹窗、成功高亮≤350ms+页内提示可点、失败状态不变可重试、溢出碎片、无结果清除/空池与配置错误返回、大字仍 3 列不重叠；真机触控/滚动/安全区/对比度未验证",
  },
  "TC-MAP-01": {
    test_files: "tests/map.test.mjs",
    evidence_path: "evidence/c02/verification.md",
    notes: "C-02 加载固定折峡回阵 v0.1：20×30、600 逻辑格、墙/部署/战线行带与冻结 D-02 哈希绑定",
  },
  "TC-MAP-02": {
    test_files: "tests/map.test.mjs",
    evidence_path: "evidence/c02/verification.md",
    notes: "C-02 校验 80 个 mountain 全部 blocked 且按 (19-col,29-row) 成对镜像",
  },
  "TC-MAP-03": {
    status: "部分覆盖",
    test_files: "tests/map.test.mjs",
    evidence_path: "evidence/c02/verification.md",
    notes: "C-02 覆盖数据侧：terrainEffects 为空、地形系数恒 1、无拒马；资料页「首版无地形效果」标注由后续页面承接",
  },
  "TC-MAP-06": {
    test_files: "tests/map.test.mjs",
    evidence_path: "evidence/c02/verification.md",
    notes: "C-02 校验 4 门格纯视觉 blocked、双方唯一内入场格可通行、80 墙体格不可走及墙前 20 格",
  },
  "TC-MAP-07": {
    test_files: "tests/map.test.mjs",
    evidence_path: "evidence/c02/verification.md",
    notes: "C-02 校验行列外与非整数坐标返回非格且 isBlocked=true，BFS 不越界",
  },
  "TC-MAP-08": {
    status: "部分覆盖",
    test_files: "tests/map.test.mjs",
    evidence_path: "evidence/c02/verification.md",
    notes: "C-02 覆盖地图侧：战线 320 可通行、100/120 单位可占部署/战线格且不阻断内入场格与连通性；实际移动/模拟整合由 C-03/C-05 承接",
  },
  "TC-MAP-09": {
    test_files: "tests/map.test.mjs",
    evidence_path: "evidence/c02/verification.md",
    notes: "C-02 校验 600−80墙−80岩岸=440 可通行、战线 320、100/320=31.25%、120/320=37.5%",
  },
  "TC-MAP-04": {
    test_files: "tests/hex.test.mjs",
    evidence_path: "evidence/c01/verification.md",
    notes: "C-01 odd-r/axial 与 hex 距离纯函数；全 600 格与距离公式单测；地图加载/连通性由 C-02 承接",
  },
  "TC-MAP-05": {
    test_files: "tests/hex.test.mjs",
    evidence_path: "evidence/c01/verification.md",
    notes: "C-01 定点像素换算与 18px/31177/27px/628×819 常量单测；渲染缩放由后续战斗页承接",
  },
  "TC-SAVE-01": {
    test_files: "tests/save.test.mjs",
    evidence_path: "evidence/e08/verification.md",
    notes: "E-08 默认档案首次落盘与重载；UI 展示由 B-01/B-02 后续承接",
  },
  "TC-SAVE-05": {
    test_files: "tests/save.test.mjs",
    evidence_path: "evidence/e08/verification.md",
    notes: "E-08 结算幂等与重载保留；C-10 奖励计算由后续接入",
  },
  "TC-SAVE-06": {
    test_files: "tests/save.test.mjs",
    evidence_path: "evidence/e08/verification.md",
    notes: "E-08 双槽损坏/清档确认/回退备份；后续 UI 确认弹窗由 B-09 接入",
  },
  "TC-BAR-01": {
    test_files: "tests/barracks.test.mjs",
    evidence_path: "evidence/c04/verification.md",
    notes: "C-04 兵营固定 12 格全可用、唯一持字区，无候选区/库存/存字取字字段",
  },
  "TC-BAR-02": {
    test_files: "tests/barracks.test.mjs",
    evidence_path: "evidence/c04/verification.md",
    notes: "C-04 回合推进不补字，上轮未用字仍在原槽",
  },
  "TC-BAR-03": {
    test_files: "tests/barracks.test.mjs",
    evidence_path: "evidence/c04/verification.md",
    notes: "C-04 征兵扣 4 金抽 1 张入空槽；12 格满失败不扣金、不消耗随机",
  },
  "TC-BAR-04": {
    test_files: "tests/barracks.test.mjs",
    evidence_path: "evidence/c04/verification.md",
    notes: "C-04 兵种字出战 0 金、占粮并进 pending_entry 队列；无人数硬上限；阵亡释放占用不回退容量",
  },
  "TC-BAR-05": {
    test_files: "tests/barracks.test.mjs",
    evidence_path: "evidence/c04/verification.md",
    notes: "C-04 字牌跨回合原槽保留，后续回合仍可出战",
  },
  "TC-BAR-06": {
    test_files: "tests/barracks.test.mjs",
    evidence_path: "evidence/c04/verification.md",
    notes: "C-04 农字 0 金招农、姓名字 0 金自动合成/召将、齐名才可召、同字取最小槽 ID",
  },
  "TC-BAR-07": {
    test_files: "tests/barracks.test.mjs",
    evidence_path: "evidence/c04/verification.md",
    notes: "C-04 单张置换 4 金、可抽回同字、空槽不可置换、无丢弃接口",
  },
  "TC-BAR-08": {
    test_files: "tests/barracks.test.mjs",
    evidence_path: "evidence/c04/verification.md",
    notes: "C-04 缺金/满营/空槽/粮不足/田位满/缺字/容量满/非 prep 阶段均失败回滚且不消耗随机",
  },
  "TC-BAR-09": {
    test_files: "tests/barracks.test.mjs",
    evidence_path: "evidence/c04/verification.md",
    notes: "C-04 首版无招贤/扩槽，兵营固定 12 格",
  },
  "TC-BAR-10": {
    test_files: "tests/barracks.test.mjs",
    evidence_path: "evidence/c04/verification.md",
    notes: "C-04 同名在场/排队不可再召、阵亡后姓名重新入池、容量满不扣配方/金币",
  },
  "TC-BAR-11": {
    status: "部分覆盖",
    test_files: "tests/barracks.test.mjs",
    evidence_path: "evidence/c04/verification.md",
    notes: "C-04 持字结构仅 barracks_slots[]、无 candidate/inventory，同 seed 抽字可复现；回放/存档集成由 C-11 承接",
  },
  "TC-BAR-12": {
    test_files: "tests/barracks.test.mjs",
    evidence_path: "evidence/c04/verification.md",
    notes: "C-04 校验 characters/units cost_gold=0，抽字 4 金只取 recruit_draw_cost_gold，出战/招农 0 金",
  },
  "TC-BAR-14": {
    test_files: "tests/barracks.test.mjs",
    evidence_path: "evidence/c04/verification.md",
    notes: "C-04 有效池按逐字权重 16/8/4 归一化，非先抽类别再抽字",
  },
  "TC-BAR-15": {
    test_files: "tests/barracks.test.mjs",
    evidence_path: "evidence/c04/verification.md",
    notes: "C-04 未齐姓名占槽、无免费清槽、齐名自动合成释放一槽、仅 4 金置换",
  },
  "TC-BAR-16": {
    test_files: "tests/barracks.test.mjs",
    evidence_path: "evidence/c04/verification.md",
    notes: "C-04 武将部署后按部署区最前两行 col 升序同列 row 升序取空格；无位等待重试；不走入场队列",
  },
  "TC-PITY-01": {
    test_files: "tests/barracks.test.mjs",
    evidence_path: "evidence/c04/verification.md",
    notes: "C-04 K=6 后下一次征兵直接触发保底，必出该将缺失高分字、不消耗常规抽样；多将按已选顺序",
  },
  "TC-FARM-01": {
    status: "部分覆盖",
    test_files: "tests/barracks.test.mjs",
    evidence_path: "evidence/c04/verification.md",
    notes: "C-04 核心：基础 4 位、广屯最多 7 位、农夫不入单位/目标池；UI 屯田条带显示由 B-10 承接",
  },
  "TC-FARM-02": {
    status: "部分覆盖",
    test_files: "tests/barracks.test.mjs",
    evidence_path: "evidence/c04/verification.md",
    notes: "C-04 双方农场状态独立、农夫不计入食物/单位；敌方不显示与公开信息过滤由 B-10 承接",
  },
  "TC-FOOD-01": {
    test_files: "tests/barracks.test.mjs",
    evidence_path: "evidence/c04/verification.md",
    notes: "C-04 每产粮位每周期 +8 只加 food_capacity_current、到 food_cap 溢出丢弃、招募后下轮首产",
  },
  "TC-FOOD-02": {
    test_files: "tests/barracks.test.mjs",
    evidence_path: "evidence/c04/verification.md",
    notes: "C-04 food_cap_add 同加当前/上限；farm_yield_add 只改每产粮位产量并只加当前容量；阵亡释放占用不回退容量",
  },
  "TC-DROP-01": {
    test_files: "tests/barracks.test.mjs",
    evidence_path: "evidence/c04/verification.md",
    notes: "C-04 预校验配置掉落权重 0–1、drop_bonus_chance=0.30、归一化比例一致；实际掉落发放在 C-10 接入",
  },
  "TC-OCC-01": {
    test_files: "tests/movement.test.mjs",
    evidence_path: "evidence/c03/verification.md",
    notes: "C-03 同格竞争按 order_key 仅高优先级预留成功，低优先级等待/改道，不叠放",
  },
  "TC-OCC-02": {
    test_files: "tests/movement.test.mjs",
    evidence_path: "evidence/c03/verification.md",
    notes: "C-03 快照占位禁止同 tick 交换位置/相向穿越，双方等待",
  },
  "TC-OCC-03": {
    test_files: "tests/movement.test.mjs",
    evidence_path: "evidence/c03/verification.md",
    notes: "C-03 每 tick 仅 1 格且不可进入占用/预留格，无穿行；只能侧移或等待",
  },
  "TC-OCC-04": {
    test_files: "tests/movement.test.mjs",
    evidence_path: "evidence/c03/verification.md",
    notes: "C-03 planTick 阶段旧格仍占用、新格为预留；commitTick 后切换占用并清预留",
  },
  "TC-OCC-05": {
    test_files: "tests/movement.test.mjs",
    evidence_path: "evidence/c03/verification.md",
    notes: "C-03 deadUnitIds 当 tick 释放占格；cancelReservation 立即释放预留且单位等待",
  },
  "TC-OCC-06": {
    test_files: "tests/movement.test.mjs",
    evidence_path: "evidence/c03/verification.md",
    notes: "C-03 岩岸/墙/门格不进流场与 A*；内入场格仅可出发不参与中途穿行；阵位不额外阻挡",
  },
  "TC-AV-01": {
    test_files: "tests/movement.test.mjs",
    evidence_path: "evidence/c03/verification.md",
    notes: "C-03 同格竞争按 (confirm_seq, unit_id) 升序预留",
  },
  "TC-AV-02": {
    test_files: "tests/movement.test.mjs",
    evidence_path: "evidence/c03/verification.md",
    notes: "C-03 异常同 order_key 按目标距离→坐标(row,q)→unit_id 稳定破平",
  },
  "TC-AV-03": {
    test_files: "tests/movement.test.mjs",
    evidence_path: "evidence/c03/verification.md",
    notes: "C-03 前向被挡按 ((q+r)%2+2)%2 先右/先左选择前斜候选，不后退",
  },
  "TC-AV-04": {
    test_files: "tests/movement.test.mjs",
    evidence_path: "evidence/c03/verification.md",
    notes: "C-03 纯侧移后下一 tick 优先回前向，禁止立即反向侧移抖动",
  },
  "TC-AV-05": {
    test_files: "tests/movement.test.mjs",
    evidence_path: "evidence/c03/verification.md",
    notes: "C-03 连续被挡累计 stuck_ticks≥3 解锁非后退横向绕行；仍无路继续等待且进度封顶 1000",
  },
  "TC-AV-06": {
    test_files: "tests/movement.test.mjs",
    evidence_path: "evidence/c03/verification.md",
    notes: "C-03 连锁争同一格按优先级顺序预留，失败者等待/重算；不重叠不互换",
  },
  "TC-AV-08": {
    test_files: "tests/movement.test.mjs",
    evidence_path: "evidence/c03/verification.md",
    notes: "C-03 前向候选仅己方 (q,r-1)/(q+1,r-1)、敌方 (q,r+1)/(q-1,r+1)，距离均 1",
  },
  "TC-PATH-01": {
    test_files: "tests/movement.test.mjs",
    evidence_path: "evidence/c03/verification.md",
    notes: "C-03 每阵营共享缓存流场；1 与 20 单位首 tick 均仅构建 1 次，流场表大小与单位数无关",
  },
  "TC-PATH-02": {
    test_files: "tests/movement.test.mjs",
    evidence_path: "evidence/c03/verification.md",
    notes: "C-03 局部目标 A* 每 tick 上限 8 条，按 order_key 顺序/游标轮转服务",
  },
  "TC-PATH-03": {
    test_files: "tests/movement.test.mjs",
    evidence_path: "evidence/c03/verification.md",
    notes: "C-03 流场周期每 10 tick 重建、目标变化立即重建；A* 在目标变化/卡住阈值后重算",
  },
  "TC-PATH-04": {
    test_files: "tests/movement.test.mjs",
    evidence_path: "evidence/c03/verification.md",
    notes: "C-03 35/40/45/70 px/s→112/128/144/224 milli-hex/tick；累计 1000 落 1 格，余数保留，单 tick 不落 2 格，全整数",
  },
  "TC-PATH-05": {
    test_files: "tests/movement.test.mjs",
    evidence_path: "evidence/c03/verification.md",
    notes: "C-03 障碍前方保持流场主方向，受阻后确定性按奇偶侧移、不左右抖动",
  },
  "TC-PATH-06": {
    test_files: "tests/movement.test.mjs",
    evidence_path: "evidence/c03/verification.md",
    notes: "C-03 双引擎同输入/同脚本 12 tick 的移动摘要、流场距离、A* 路径与统计完全一致（模块不消耗 RNG）",
  },
  "TC-PATH-07": {
    test_files: "tests/movement.test.mjs",
    evidence_path: "evidence/c03/verification.md",
    notes: "C-03 流场目标为敌方墙前可攻击开放格（每方 19 格），排除门格/墙体/内入场格/出生格与岩岸",
  },
  "TC-META-01": {
    status: "部分覆盖",
    test_files: "tests/dex.test.mjs",
    evidence_path: "evidence/b03/verification.md",
    notes: "图鉴部分已本地覆盖：武将+装备两 tab、碎片进度 n/N、三态与解锁门槛来自 drops_unlocks、装备归属/槽位与允许留空；资料页 4 兵种/3 阵法/地图信息/科技族数值由后续资料页与 B-02 承接",
  },
  "TC-META-02": {
    test_files: "tests/dex.test.mjs",
    evidence_path: "evidence/b03/verification.md",
    notes: "B-03 校验张飞盔甲、诸葛亮武器槽为「允许留空」，详情不标记为缺失",
  },
  "TC-META-03": {
    status: "待实现",
    test_files: "tests/dex.test.mjs",
    evidence_path: "evidence/b03/verification.md",
    notes: "连续解锁按门槛排队/逐条确认或跳过属于结算奖励流（C-10/B-15）；本单仅提供单对象解锁确认与可解锁清单",
  },
  "TC-PRE-01": {
    status: "部分覆盖",
    test_files: "tests/loadout.test.mjs",
    evidence_path: "evidence/b04/verification.md",
    notes: "校验/缺项提示/一键回退默认已本地覆盖；主界面开局入口拦截由 B-02 承接",
  },
  "TC-PRE-02": {
    status: "待实现",
    test_files: "tests/loadout.test.mjs",
    evidence_path: "evidence/b04/verification.md",
    notes: "单套预设保存/重启沿用已由 tests/loadout.test.mjs 覆盖；多带武将姓名池提示由 B-02 承接",
  },
  "TC-TECH-01": {
    test_files: "tests/tech.test.mjs;tests/tech-ui.test.mjs",
    evidence_path: "evidence/c07/verification.md",
    notes: "C-07 提前锁定/超时同一原子事务取暂选（无则默认通用项）并立即生效；已确认科技不重复应用；科技不占金币；B-12 tests/tech-ui.test.mjs 补充提前锁定/超时与 SCR-06 面板联动；C-09 状态机接入/真机待后续",
  },
  "TC-CBT-01": {
    test_files: "tests/combat.test.mjs",
    evidence_path: "evidence/c05/verification.md",
    notes: "C-05 第 130 tick 攻击先结算再判胜负；未破墙 non-final 返回 ongoing/tick_limit",
  },
  "TC-CBT-02": {
    test_files: "tests/combat.test.mjs",
    evidence_path: "evidence/c05/verification.md",
    notes: "C-05 同 tick 互杀双方合法出手均结算；双墙同破判平",
  },
  "TC-ORD-01": {
    test_files: "tests/combat.test.mjs",
    evidence_path: "evidence/c05/verification.md",
    notes: "C-05 同 confirm_seq 跨方按 unit_id 排序不使用阵营序；同输入重放摘要一致",
  },
  "TC-ORD-02": {
    test_files: "tests/combat.test.mjs",
    evidence_path: "evidence/c05/verification.md",
    notes: "C-05 视觉门格恒空；每 tick 每方内入场格最多放行 1 单位且被占时留队列",
  },
  "TC-SHLD-01": {
    test_files: "tests/combat.test.mjs",
    evidence_path: "evidence/c05/verification.md",
    notes: "C-05 护盾档位 500/1000/1800、升级补差 120→620、跨轮保留且不自动恢复",
  },
  "TC-SHLD-02": {
    test_files: "tests/combat.test.mjs",
    evidence_path: "evidence/c05/verification.md",
    notes: "C-05 护盾先承伤再溢出扣墙血、不计入墙血比例、不吸收单位伤害",
  },
  "TC-TGT-01": {
    test_files: "tests/combat.test.mjs",
    evidence_path: "evidence/c05/verification.md",
    notes: "C-05 目标优先级距离→靠前→低 HP→order_key",
  },
  "TC-TGT-02": {
    test_files: "tests/combat.test.mjs",
    evidence_path: "evidence/c05/verification.md",
    notes: "C-05 近战仅六邻接距离 1 可打",
  },
  "TC-TGT-03": {
    test_files: "tests/combat.test.mjs",
    evidence_path: "evidence/c05/verification.md",
    notes: "C-05 远程 range_value 按 hex 距离判定",
  },
  "TC-TGT-04": {
    test_files: "tests/combat.test.mjs",
    evidence_path: "evidence/c05/verification.md",
    notes: "C-05 攻墙距离 1 hex；远程不越射程内敌兵攻墙",
  },
  "TC-TGT-05": {
    test_files: "tests/combat.test.mjs",
    evidence_path: "evidence/c05/verification.md",
    notes: "C-05 首版禁拒马；目标选择仅有单位/城墙两类",
  },
  "TC-TGT-06": {
    test_files: "tests/combat.test.mjs",
    evidence_path: "evidence/c05/verification.md",
    notes: "C-05 农夫不可选中、不占战场格/目标池/占位",
  },
  "TC-WIN-01": {
    test_files: "tests/combat.test.mjs",
    evidence_path: "evidence/c05/verification.md",
    notes: "C-05 末轮墙血比例相同判平、交叉相乘、无加赛无次级判据",
  },
});

const ALLOWED_STATUS = new Set([
  "已覆盖（本地单测）",
  "待实现",
  "部分覆盖",
  "阻塞（待确认）",
]);

function fail(message) {
  console.error(`test-map: ${message}`);
  process.exitCode = 1;
}

function parseMarkdownRow(line) {
  const trimmed = line.trim();
  if (!trimmed.startsWith("|") || !trimmed.endsWith("|")) {
    return null;
  }
  const inner = trimmed.slice(1, -1);
  const cells = inner.split("|").map((cell) => cell.trim());
  return cells;
}

function cleanText(value) {
  return value.replace(/\s+/g, " ").trim();
}

function taskDir(task) {
  if (task === "B-03R") return "ux02";
  return task.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function relatedOf(tasks, primary) {
  return [...new Set(tasks.filter((task) => task && task !== primary))]
    .sort()
    .join(";");
}

function buildTcRows(acceptanceText) {
  const rows = [];
  let section = "";
  for (const line of acceptanceText.split(/\r?\n/)) {
    const heading = line.match(/^##\s+([A-Z])\.\s*(.+?)\s*$/);
    if (heading) {
      section = heading[1];
      continue;
    }
    const cells = parseMarkdownRow(line);
    if (!cells || cells.length < 4) {
      continue;
    }
    const id = cells[0];
    if (!/^TC-[A-Z]+-\d+$/.test(id)) {
      continue;
    }
    const type = cells[1];
    const expected = cleanText(cells[3]);
    if (!["N", "E"].includes(type) || expected.length === 0) {
      throw new Error(`无法解析验收用例行: ${line}`);
    }
    const prefix = id.replace(/^TC-([A-Z]+)-\d+$/, "$1");
    let task;
    let related;
    if (id in TC_UI_TASK) {
      task = TC_UI_TASK[id];
      related = ["B-09", "C-12"].concat(
        prefix === "TUT" ? ["C-04", "C-05", "C-06", "C-07", "C-09"] : [],
      );
    } else if (prefix === "MAP") {
      if (id === "TC-MAP-04" || id === "TC-MAP-05") {
        task = "C-01";
        related = ["C-02", "D-02"];
      } else {
        task = "C-02";
        related = ["C-01", "D-02"];
      }
    } else if (prefix === "BAR" && id === "TC-BAR-13") {
      task = "B-11";
      related = ["B-10", "C-04"];
    } else if (prefix in TC_PREFIX_RULES) {
      task = TC_PREFIX_RULES[prefix].task;
      related = TC_PREFIX_RULES[prefix].related;
    } else {
      throw new Error(`无工单映射规则: ${id}`);
    }
    const isUiLike =
      id.startsWith("TC-UI-") || id.startsWith("TC-TUT-") || id === "TC-ERR-01";
    const automation =
      id.startsWith("TC-UI-") || id.startsWith("TC-TUT-")
        ? "node:test + 抖音开发者工具/真机"
        : id === "TC-ERR-01"
          ? "node:test + 抖音开发者工具/真机"
          : "node:test";
    const covered = COVERED[id];
    rows.push({
      case_id: id,
      source: "验收用例 v2.0.1",
      source_ref: `§${section}`,
      type,
      summary: expected,
      owner_ticket: TASK_TO_TICKET[task],
      owner_task: task,
      related_tasks: relatedOf(related, task),
      automation,
      test_files: covered?.test_files ?? "",
      evidence_path:
        covered?.evidence_path ??
        `evidence/${taskDir(task)}/verification.md`,
      status: covered ? (covered.status ?? "已覆盖（本地单测）") : "待实现",
      notes: covered?.notes ?? (isUiLike ? "需 UI 状态帧/真机或模拟器证据" : ""),
    });
  }
  return rows;
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field);
      field = "";
      if (row.some((cell) => cell.length > 0)) {
        rows.push(row);
      }
      row = [];
    } else if (char !== "\r") {
      field += char;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((cell) => cell.length > 0)) {
      rows.push(row);
    }
  }
  if (rows.length === 0) {
    return [];
  }
  const header = rows[0].map((key, index) =>
    index === 0 ? key.replace(/^\uFEFF/, "") : key,
  );
  return rows.slice(1).map((cells) => {
    const record = {};
    header.forEach((key, index) => {
      record[key] = cells[index] ?? "";
    });
    return record;
  });
}

function buildUiRows(uiSpecText, uiStateCsv) {
  const stateRows = parseCsv(uiStateCsv);
  const acToStates = new Map();
  for (const state of stateRows) {
    const refs = `${state["关联验收"] ?? ""}`.match(/UI-AC-\d+/g) ?? [];
    for (const raw of refs) {
      const id = `UI-AC-${String(Number(raw.split("-").pop())).padStart(2, "0")}`;
      if (!acToStates.has(id)) {
        acToStates.set(id, []);
      }
      acToStates.get(id).push({
        screen: state["屏幕ID"],
        stateId: state["状态ID"],
      });
    }
  }

  const definitions = [];
  let section = "";
  for (const line of uiSpecText.split(/\r?\n/)) {
    const heading = line.match(/^###\s+(12\.\d+)\b(.*)$/);
    if (heading) {
      section = heading[1];
      continue;
    }
    if (/^##\s+/.test(line) && !/^###\s+12\./.test(line)) {
      if (section) {
        break;
      }
      continue;
    }
    const cells = parseMarkdownRow(line);
    if (!cells || cells.length < 4) {
      continue;
    }
    const id = cells[0];
    if (!/^UI-AC-\d+$/.test(id)) {
      continue;
    }
    definitions.push({
      id,
      section,
      step: cleanText(cells[1]),
      expected: cleanText(cells[2]),
      ref: cleanText(cells[3]),
    });
  }

  const rows = [];
  for (const definition of definitions) {
    const stateRefs = acToStates.get(definition.id) ?? [];
    const csvScreens = stateRefs.map((entry) => entry.screen);
    const textScreens =
      `${definition.step} ${definition.expected}`.match(
        /(?:SCR|OVL)-\d+/g,
      ) ?? [];
    const screens = [...new Set([...csvScreens, ...textScreens])];
    let primaryScreen = screens.find((screen) => screen in SCREEN_TO_TASK);
    let task =
      UI_ID_TASK_OVERRIDES[definition.id] ??
      (primaryScreen ? SCREEN_TO_TASK[primaryScreen] : null);

    const text = `${definition.step} ${definition.expected}`;
    if (!task) {
      if (/教学/.test(text)) {
        task = "B-16";
      } else if (/断线|重连/.test(text)) {
        task = "B-17";
      } else if (/设置/.test(text)) {
        task = "B-05";
      } else if (/退出|离局/.test(text)) {
        task = "B-09";
      } else if (/匹配/.test(text)) {
        task = "B-08";
      } else if (/结算|碎片|首胜|解锁/.test(text)) {
        task = "B-15";
      } else {
        task = UI_SECTION_DEFAULT[definition.section];
      }
    }
    if (!task || !(task in TASK_TO_TICKET)) {
      throw new Error(`无工单映射规则: ${definition.id} (§${definition.section})`);
    }
    const sectionRelated =
      definition.section === "12.7" && definition.id in UI_ID_TASK_OVERRIDES
        ? []
        : UI_SECTION_RELATED[definition.section] ?? [];
    const related = [
      ...sectionRelated,
      ...screens.map((screen) => SCREEN_TO_TASK[screen]).filter(Boolean),
    ];
    const stateNote = stateRefs.length
      ? `状态: ${stateRefs.map((entry) => `${entry.screen}/${entry.stateId}`).join(", ")}`
      : screens.length
        ? `涉及屏幕: ${screens.join(", ")}`
        : "";
    const statusOverride = UI_STATUS_OVERRIDES[definition.id];
    rows.push({
      case_id: definition.id,
      source: "UI设计规格 v0.1",
      source_ref: `§${definition.section}`,
      type: "UI",
      summary: definition.expected,
      owner_ticket: TASK_TO_TICKET[task],
      owner_task: task,
      related_tasks: relatedOf(related, task),
      automation: "抖音开发者工具/真机",
      test_files: "",
      evidence_path: `evidence/${taskDir(task)}/verification.md`,
      status: statusOverride?.status ?? "待实现",
      notes: statusOverride
        ? [stateNote, statusOverride.notes].filter(Boolean).join("；")
        : stateNote,
    });
  }
  return rows;
}

function naturalCompare(left, right) {
  const leftMatch = left.match(/^([A-Z]+(?:-[A-Z]+)?)-(\d+)$/);
  const rightMatch = right.match(/^([A-Z]+(?:-[A-Z]+)?)-(\d+)$/);
  if (leftMatch && rightMatch) {
    if (leftMatch[1] !== rightMatch[1]) {
      return leftMatch[1] < rightMatch[1] ? -1 : 1;
    }
    const diff = Number(leftMatch[2]) - Number(rightMatch[2]);
    if (diff !== 0) {
      return diff;
    }
  }
  return left < right ? -1 : left > right ? 1 : 0;
}

function csvEscape(value) {
  const text = String(value ?? "");
  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function serializeRows(rows) {
  const lines = [HEADER.join(",")];
  for (const row of rows) {
    lines.push(HEADER.map((key) => csvEscape(row[key])).join(","));
  }
  return `${lines.join("\n")}\n`;
}

function validateRows(rows, { requireCoveredFiles = true } = {}) {
  const errors = [];
  const seen = new Set();
  for (const row of rows) {
    if (seen.has(row.case_id)) {
      errors.push(`重复 case_id: ${row.case_id}`);
    }
    seen.add(row.case_id);
    for (const key of HEADER) {
      if (row[key] === undefined) {
        errors.push(`${row.case_id}: 缺少列 ${key}`);
      }
    }
    if (!/^JYKJ-\d+$/.test(row.owner_ticket ?? "") || !KNOWN_TICKETS.has(row.owner_ticket)) {
      errors.push(`${row.case_id}: owner_ticket 非已知工单 ${row.owner_ticket}`);
    }
    if (!(row.owner_task in TASK_TO_TICKET)) {
      errors.push(`${row.case_id}: owner_task 未知 ${row.owner_task}`);
    }
    if (!ALLOWED_STATUS.has(row.status)) {
      errors.push(`${row.case_id}: status 非法 ${row.status}`);
    }
    if (!(row.summary ?? "").trim()) {
      errors.push(`${row.case_id}: summary 为空`);
    }
    if (!/^evidence\/[a-z0-9]+\//.test(row.evidence_path ?? "")) {
      errors.push(`${row.case_id}: evidence_path 必须以 evidence/<task>/ 开头`);
    }
    if (row.status === "已覆盖（本地单测）") {
      if (!row.test_files) {
        errors.push(`${row.case_id}: 已覆盖但未写 test_files`);
      }
    }
  }
  if (requireCoveredFiles) {
    return errors;
  }
  return errors;
}

function findTicketUsage(rows) {
  return {
    total: rows.length,
    tc: rows.filter((row) => row.case_id.startsWith("TC-")).length,
    ui: rows.filter((row) => row.case_id.startsWith("UI-AC-")).length,
  };
}

async function generateRows() {
  const [acceptanceText, uiSpecText, uiStateCsv] = await Promise.all([
    readFile(ACCEPTANCE_PATH, "utf8"),
    readFile(UI_SPEC_PATH, "utf8"),
    readFile(UI_STATE_PATH, "utf8"),
  ]);
  const rows = [
    ...buildTcRows(acceptanceText),
    ...buildUiRows(uiSpecText, uiStateCsv),
  ].sort((left, right) => naturalCompare(left.case_id, right.case_id));
  const errors = validateRows(rows);
  if (errors.length > 0) {
    throw new Error(`生成结果校验失败:\n- ${errors.join("\n- ")}`);
  }
  return rows;
}

async function readExistingRows() {
  const text = await readFile(OUTPUT_PATH, "utf8");
  const trimmed = text.replace(/^\uFEFF/, "");
  const lines = trimmed.split(/\r?\n/).filter((line) => line.length > 0);
  if (lines.length === 0) {
    return { text: trimmed, rows: [] };
  }
  if (lines[0] !== HEADER.join(",")) {
    return { text: trimmed, rows: [], headerError: "表头不匹配" };
  }
  return { text: trimmed, rows: parseCsv(trimmed) };
}

async function checkCoveredFiles(rows) {
  const { access } = await import("node:fs/promises");
  const errors = [];
  for (const row of rows) {
    if (row.status === "已覆盖（本地单测）") {
      for (const relativePath of row.test_files.split(";").filter(Boolean)) {
        try {
          await access(path.join(ROOT, relativePath));
        } catch {
          errors.push(`${row.case_id}: test_files 不存在 ${relativePath}`);
        }
      }
      try {
        await access(path.join(ROOT, row.evidence_path));
      } catch {
        errors.push(`${row.case_id}: evidence_path 不存在 ${row.evidence_path}`);
      }
    }
  }
  return errors;
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const designReady = await Promise.all([
    readFile(ACCEPTANCE_PATH, "utf8").then(() => true).catch(() => false),
    readFile(UI_SPEC_PATH, "utf8").then(() => true).catch(() => false),
    readFile(UI_STATE_PATH, "utf8").then(() => true).catch(() => false),
  ]).then((flags) => flags.every(Boolean));

  if (args.has("--write")) {
    if (!designReady) {
      fail(`设计目录不存在或缺少基线文件: ${DESIGN_DIR}`);
      return;
    }
    const rows = await generateRows();
    await writeFile(OUTPUT_PATH, serializeRows(rows), "utf8");
    const usage = findTicketUsage(rows);
    console.log(
      `test-map: WROTE tests/case-map.csv (${usage.total} rows: ${usage.tc} TC + ${usage.ui} UI-AC)`,
    );
    return;
  }

  if (!args.has("--check")) {
    console.log(
      "用法: node scripts/build-test-map.mjs --write | --check\n" +
        "环境变量 ZZDJS_DESIGN_DIR 可覆盖设计目录（默认 ../zzdjs_design）",
    );
    return;
  }

  if (!designReady) {
    const existing = await readExistingRows();
    const errors =
      existing.headerError !== undefined
        ? [existing.headerError]
        : validateRows(existing.rows);
    const fileErrors = errors.length === 0 ? await checkCoveredFiles(existing.rows) : [];
    if (errors.length > 0 || fileErrors.length > 0) {
      for (const error of [...errors, ...fileErrors]) {
        console.error(`- ${error}`);
      }
      fail("结构校验失败");
      return;
    }
    console.log(
      `test-map: SKIP design coverage (设计目录不存在: ${DESIGN_DIR}); 结构校验 PASS (${existing.rows.length} rows)`,
    );
    return;
  }

  const rows = await generateRows();
  const expected = serializeRows(rows);
  let actual = "";
  try {
    actual = await readFile(OUTPUT_PATH, "utf8");
  } catch {
    fail("tests/case-map.csv 不存在，请运行 npm run test:map:build");
    return;
  }
  if (actual.replace(/^\uFEFF/, "") !== expected) {
    const actualRows = await readExistingRows();
    const expectedIds = new Set(rows.map((row) => row.case_id));
    const actualIds = new Set(actualRows.rows.map((row) => row.case_id));
    const missing = [...expectedIds].filter((id) => !actualIds.has(id));
    const extra = [...actualIds].filter((id) => !expectedIds.has(id));
    const expectedLines = expected.split("\n");
    const actualLines = actual.replace(/^\uFEFF/, "").split("\n");
    let firstDiff = -1;
    for (let index = 0; index < Math.max(expectedLines.length, actualLines.length); index += 1) {
      if (expectedLines[index] !== actualLines[index]) {
        firstDiff = index;
        break;
      }
    }
    fail("tests/case-map.csv 与设计基线/规则不一致，请运行 npm run test:map:build");
    if (missing.length > 0) {
      console.error(`- 缺少用例: ${missing.join(", ")}`);
    }
    if (extra.length > 0) {
      console.error(`- 多余用例: ${extra.join(", ")}`);
    }
    if (firstDiff >= 0) {
      console.error(`- 首个差异在第 ${firstDiff + 1} 行`);
      console.error(`  期望: ${expectedLines[firstDiff] ?? "<EOF>"}`);
      console.error(`  实际: ${actualLines[firstDiff] ?? "<EOF>"}`);
    }
    return;
  }
  const fileErrors = await checkCoveredFiles(rows);
  if (fileErrors.length > 0) {
    for (const error of fileErrors) {
      console.error(`- ${error}`);
    }
    fail("已覆盖用例的证据/测试文件缺失");
    return;
  }
  const usage = findTicketUsage(rows);
  console.log(
    `test-map: PASS (${usage.total} rows: ${usage.tc} TC + ${usage.ui} UI-AC)`,
  );
}

await main();
