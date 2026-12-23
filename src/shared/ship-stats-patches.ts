// 舰娘成长三维（回避 / 对潜 / 索敌）端点表的**第一方转写补丁台账**。
//
// ---- 为什么需要它 ----
//
// 这三项的 [Lv1, Lv99] 端点游戏**不在主数据里下发**（api_mst_ship 根本没有这三个字段），
// 只能靠社区实测。随包基座是 `kcwiki-ships`（CC BY-NC-SA，可分发）的 `数据.回避/对潜/索敌`。
// 但维护者 2026-08-22 实证：kcwiki 那张成长表**显著滞后**——2026-04-07 官方公告的上方修正里，
// 大和改二重【回避】up 之后 wikiwiki 已跟到 62，kcwiki 仍是 60，而游戏报文一手 api_kaihi[1] = 62。
// 所以端点表不能单源。
//
// 出路与 `fit-bonus-corrections.ts` 同一条：**不搬表**（wikiwiki 无许可声明，一格文件都不许抄进随包的包），
// 而是把**分歧的那几格事实**逐条转写进这张第一方台账，带值、带来源、带依据。
// 全表 875 友军形态 × 3 项 × 2 端点 = 5250 格里，需要转写的只有下面这 2 格（2026-12-23 计）。
//
// ---- 三张票与裁决顺序（2026-08-22 维护者规格「端点表改多源」）----
//
// ① **游戏报文一手**（`via: 'ledger'`）：游戏对**持有形态**其实下发 Lv99 上限——
//    `api_kaihi/api_taisen/api_sakuteki` 的 `[1]` 就是它（依据见 `ship-growth.ts` 文件头）。
//    这是一手事实，无条件压过两个 wiki。init 端游戏不下发，游戏报文票只裁 max 端。
// ② **kcwiki 基座**：随包，覆盖 857 形态。
// ③ **wikiwiki 补丁票**（`via: 'wikiwiki'`）：「艦船最大値」总表 + 定向舰页初期值。
//
// **§裁决一（补缺）**：kcwiki 基座整条没有这个形态 → 取 wikiwiki，标待印证。
// **§裁决二（分歧）**：两边都有且不等时——
//   · wikiwiki **高** 1~2 → 判为「C2 上方修正、kcwiki 未跟」，取 wikiwiki，标待印证。
//     依据不是语感：游戏报文能裁的 4 例（陸奥改二 索敌 +1、早波改 対潜 +1、Helena改 索敌 +1、
//     大和改二重 回避 +2）**全部**证实 wikiwiki 那一侧为真，且后两例正是官方 4/7 公告点名的舰。
//     已知反例 1 例：Nevada改 Mod.2 索敌 kcwiki 52 / wikiwiki 53，游戏报文一手 52 —— 它由 ①
//     直接裁掉，不落这条规则。所以这条规则的实测命中是 4/5，且只在游戏报文裁不了时才生效。
//   · 其余（wikiwiki 偏低，或差值 >2）→ **不动基座**，把 wikiwiki 那一格挂进
//     `SHIP_STAT_SUSPECT_CELLS` 等人复核。游戏报文能裁的 5 例（鳳翔 索敌 69 vs 36、
//     時津風 回避 79 vs 9、宗谷 索敌 12 vs 2、朝霜 対潜 70 vs 64、Gloire改 回避 83 vs 38）
//     全部证实这一侧是 wikiwiki 那张总表**解析/录入错**，不是数据新旧之争。
//
// **§终审**：无论走哪条，`ship-stats.ts` 的**标定闸门**才是上线开关——
// 拿玩家自己的空槽舰逐艘验 `面板 == 插值(端点, 等级)`，零残差才准启用该形态该项的面板反推。
//
// ---- 自失效 ----
//
// 每条补丁钉着它写下时 kcwiki 基座那一格的值（`base`）。上游哪天改了那一格，
// 对不上就**跳过并告警**，而不是拿一份过期裁决去改一个已经变了样的东西。
// `base: null` = 写下时基座整条缺失，核对的是「现在仍然缺」。
//
// **这个文件不 import 任何东西**（维护者脚本与运行时都要能直接读它）。

export type ShipGrowthKey = 'evasion' | 'asw' | 'los'
export type ShipStatEnd = 'init' | 'max'

export interface ShipStatPatch {
  formId: number
  /** 给人读的锚，不参与判定 */
  name: string
  key: ShipGrowthKey
  end: ShipStatEnd
  value: number
  /** 写下这条时 kcwiki 基座那一格的值；null = 基座整条缺失。自失效判据 */
  base: number | null
  via: 'ledger' | 'wikiwiki'
  why: string
}

/**
 * 补丁台账。裁决日 2026-08-22，游戏报文观测日 2026-08-06。
 * 2026-12-02 续：kcwiki 新形态（由良 / 川内 / 高波改二偵、青葉改偵）三项写占位 0，照 §裁决一 补缺取 wikiwiki（川内改二偵的上限有游戏报文一手）；
 * Phoenix改、Phoenix 两组撤掉——kcwiki 补上了这两条形态，数值与原补丁逐格相同
 * 2026-12-08 续：kcwiki 12-05 补上了这四个形态原先写 0 占位的格（青葉改偵对潜本就是 0，从无补丁），与原补丁逐格相同，22 条撤掉；
 * 其中川内改二偵三项上限原有游戏报文一手，数值同样一致
 * 2026-12-23 续：kcwiki 12 月整表更新，50 条撤掉，只剩榧改两格仍有分歧。
 *  · 47 格 kcwiki 已改成与原补丁相同的值（含大和改二重 回避 62 等原有游戏报文一手的那些）；
 *  · 春風改 対潜 kcwiki 77，高于原补丁 76——12-18 官方上方修正点名了她，见 SHIP_GROWTH_NOTICES；
 *  · Glorious(1027) 回避/索敌的初期值，原补丁 32/12 错写成了另一形态 1022 的值。游戏面板可验：
 *    1022 空槽 Lv1 正是 32/12；1027 Lv20 扣掉装备为 38/42，与 kcwiki 的 34/37 插值逐格相同，
 *    按 32/12 则应是 36/22
 */
export const SHIP_STAT_PATCHES: readonly ShipStatPatch[] = Object.freeze([
  { formId: 736, name: '榧改', key: 'evasion', end: 'max', value: 85, base: 83, via: 'wikiwiki',
    why: '两 wiki 分歧 kcwiki 83 / wikiwiki 85（+2，上方修正型），取勤快侧待印证' },
  { formId: 736, name: '榧改', key: 'los', end: 'max', value: 48, base: 47, via: 'wikiwiki',
    why: '两 wiki 分歧 kcwiki 47 / wikiwiki 48（+1，上方修正型），取勤快侧待印证' },
])

/**
 * wikiwiki 那张总表**疑似解析/录入错**的格：一律**不动 kcwiki 基座**，挂在这里等人复核。
 *
 * 判据见文件头 §裁决二。这里的每一条都不影响出包的值（`kept` 就是基座值），
 * 列出来只为一件事：下次有人拿 wikiwiki 对账时，别把这几格当成「我们漏跟了」。
 */
export interface ShipStatSuspect {
  formId: number
  name: string
  key: ShipGrowthKey
  end: ShipStatEnd
  /** 出包实际采用的值（= kcwiki 基座） */
  kept: number
  wikiwiki: number
  why: string
}

export const SHIP_STAT_SUSPECT_CELLS: readonly ShipStatSuspect[] = Object.freeze([
  { formId: 228, name: '雪風改', key: 'asw', end: 'max', kept: 60, wikiwiki: 59,
    why: 'wikiwiki 与 kcwiki 差 -1（wikiwiki 偏低），不是上方修正的形状，按 §裁决二 取 kcwiki 并挂牌复核' },
  { formId: 228, name: '雪風改', key: 'los', end: 'max', kept: 41, wikiwiki: 39,
    why: 'wikiwiki 与 kcwiki 差 -2（wikiwiki 偏低），不是上方修正的形状，按 §裁决二 取 kcwiki 并挂牌复核' },
  { formId: 235, name: '響改', key: 'evasion', end: 'max', kept: 91, wikiwiki: 89,
    why: 'wikiwiki 与 kcwiki 差 -2（wikiwiki 偏低），不是上方修正的形状，按 §裁决二 取 kcwiki 并挂牌复核' },
  { formId: 274, name: '筑摩改', key: 'los', end: 'max', kept: 79, wikiwiki: 77,
    why: 'wikiwiki 与 kcwiki 差 -2（wikiwiki 偏低），不是上方修正的形状，按 §裁决二 取 kcwiki 并挂牌复核' },
  { formId: 747, name: 'Reno改', key: 'evasion', end: 'init', kept: 38, wikiwiki: 37,
    why: 'wikiwiki 与 kcwiki 差 -1（wikiwiki 偏低），不是上方修正的形状，按 §裁决二 取 kcwiki 并挂牌复核' },
  { formId: 747, name: 'Reno改', key: 'los', end: 'init', kept: 10, wikiwiki: 9,
    why: 'wikiwiki 与 kcwiki 差 -1（wikiwiki 偏低），不是上方修正的形状，按 §裁决二 取 kcwiki 并挂牌复核' },
  { formId: 981, name: '藤波改二', key: 'asw', end: 'init', kept: 30, wikiwiki: 29,
    why: 'wikiwiki 与 kcwiki 差 -1（wikiwiki 偏低），不是上方修正的形状，按 §裁决二 取 kcwiki 并挂牌复核' },
  { formId: 1006, name: 'Киров改', key: 'evasion', end: 'max', kept: 78, wikiwiki: 39,
    why: 'wikiwiki 与 kcwiki 差 -39（wikiwiki 偏低），不是上方修正的形状，按 §裁决二 取 kcwiki 并挂牌复核' },
  { formId: 363, name: '春風改', key: 'asw', end: 'max', kept: 77, wikiwiki: 76,
    why: '2026-12-18 官方上方修正点名（対潜 up），kcwiki 已跟到 77、wikiwiki 总表仍是修正前的 76，取 kcwiki 待印证' },
  { formId: 476, name: '神風改', key: 'asw', end: 'max', kept: 79, wikiwiki: 77,
    why: '2026-12-18 官方上方修正点名（対潜 up），kcwiki 已跟到 79、wikiwiki 总表仍是修正前的 77，取 kcwiki 待印证' },
  { formId: 684, name: '平戸改', key: 'asw', end: 'max', kept: 82, wikiwiki: 81,
    why: '2026-12-18 官方上方修正点名（対潜 up），kcwiki 已跟到 82、wikiwiki 总表仍是修正前的 81，取 kcwiki 待印证' },
  { formId: 685, name: '福江改', key: 'asw', end: 'max', kept: 81, wikiwiki: 80,
    why: '2026-12-18 官方上方修正点名（対潜 up），kcwiki 已跟到 81、wikiwiki 总表仍是修正前的 80，取 kcwiki 待印证' },
  { formId: 647, name: '浦波改二', key: 'asw', end: 'max', kept: 68, wikiwiki: 66,
    why: 'kcwiki 2026-12 由 66 改为 68，wikiwiki 仍是 66（wikiwiki 偏低），按 §裁决二 取 kcwiki 并挂牌复核' },
  { formId: 666, name: '磯波改二', key: 'los', end: 'max', kept: 44, wikiwiki: 43,
    why: 'kcwiki 2026-12 由 43 改为 44，wikiwiki 仍是 43（wikiwiki 偏低），按 §裁决二 取 kcwiki 并挂牌复核' },
  // 下面 8 条不是「按形状判」，是**游戏报文一手当场判死的**：该批形态已有核对结论，
  // api_*[1] 与 kcwiki 逐格相同，与 wikiwiki 差得离谱。它们是 §裁决二 后半段
  // （「wikiwiki 那张总表解析/录入错」）最硬的证据，所以单独列在这里，
  // 而不是混进上面那批靠差值形状判的。
  { formId: 89, name: '鳳翔', key: 'los', end: 'max', kept: 69, wikiwiki: 36,
    why: '游戏报文一手 api_sakuteki[1]=69（观测 2026-08-06）＝kcwiki；wikiwiki 36 是错值' },
  { formId: 186, name: '時津風', key: 'evasion', end: 'max', kept: 79, wikiwiki: 9,
    why: '游戏报文一手 api_kaihi[1]=79（观测 2026-08-06）＝kcwiki；wikiwiki 9 是错值' },
  { formId: 425, name: '朝霜', key: 'asw', end: 'max', kept: 70, wikiwiki: 64,
    why: '游戏报文一手 api_taisen[1]=70（观测 2026-08-06）＝kcwiki；wikiwiki 64 是错值' },
  { formId: 699, name: '宗谷', key: 'los', end: 'max', kept: 12, wikiwiki: 2,
    why: '游戏报文一手 api_sakuteki[1]=12（观测 2026-08-06）＝kcwiki；wikiwiki 2 是错值' },
  { formId: 936, name: 'Nevada改 Mod.2', key: 'los', end: 'max', kept: 52, wikiwiki: 53,
    why:
      '游戏报文一手 api_sakuteki[1]=52（观测 2026-08-06）＝kcwiki；wikiwiki 53。' +
      '**这是 §裁决二「wikiwiki 高 1~2 判上方修正」那条规则唯一的已知反例**——' +
      '它由游戏报文票直接裁掉，不落那条规则。规则的实测记录因此是 4 中 4 对（有游戏报文旁证的四例）、' +
      '连这一例算 5 中 4，且只在游戏报文裁不了时才生效。' },
  { formId: 970, name: 'Gloire改', key: 'evasion', end: 'max', kept: 83, wikiwiki: 38,
    why: '游戏报文一手 api_kaihi[1]=83（观测 2026-08-06）＝kcwiki；wikiwiki 38 是错值' },
  { formId: 392, name: 'Richelieu改', key: 'evasion', end: 'max', kept: 74, wikiwiki: 73,
    why: '游戏报文一手 api_kaihi[1]=74（观测 2026-08-06）＝kcwiki（2026-12 跟到）；wikiwiki 73 滞后' },
  { formId: 724, name: 'Jean Bart改', key: 'evasion', end: 'max', kept: 74, wikiwiki: 73,
    why: '游戏报文一手 api_kaihi[1]=74（观测 2026-12-23）＝kcwiki（2026-12 跟到）；wikiwiki 73 滞后' },
])

/**
 * 三张票**都没有**的格。出包时这一格就是缺的，面板反推对该形态该项一律不启用
 *（`ship-stats.ts` 的 `noEndpoint`），界面如实说「缺成长端点」而不是摆个 0。
 *
 * 目前没有。最后 6 格是 Glorious改（740 / 741）的三项初期值，2026-12-23 kcwiki 补齐。
 */
export interface ShipStatGap {
  formId: number
  name: string
  key: ShipGrowthKey
  end: ShipStatEnd
}

export const SHIP_STAT_GAPS: readonly ShipStatGap[] = Object.freeze([])

/**
 * 官方公告播种表（维护者 2026-08-22 定的口径）。
 *
 * 官方 X @KanColle_STAFF 的「上方修正」公告**只说谁和哪项，不说加多少**。
 * 但它是一手事实、零许可问题，转写成事件清单之后有两个用处：
 *
 * ① **按通道拆开读**。走 `api_mst_ship` 的项（火力max / 対空max / 運max …）主数据一更新
 *    我们自动到手，kcwiki 烂不烂无所谓；**只有 回避 / 対潜 / 索敌 三项是服务端项**——
 *    主数据里根本看不见，wiki 只能人肉重测，这才是标定闸门的风险区。维护者只需盯这三个词。
 * ② **给「成长值疑似过时」定性**。闸门抓到的残差若命中清单，直接从「疑似过时」
 *    升级成「确认过时 + 官方上修 YYYY-MM-DD」。反向亦然：清单里的舰若在籍，
 *    就是闸门的首批指名测试对象。
 */
export interface ShipGrowthNotice {
  /** 公告日（JST） */
  at: string
  source: string
  /** 点名的形态 */
  forms: { formId: number; name: string }[]
  /** 走主数据的项（会自愈，只记录不设防） */
  masterStats: string[]
  /** 服务端项（无声腐坏源，闸门的风险区） */
  serverStats: ShipGrowthKey[]
  note: string
}

export const SHIP_GROWTH_NOTICES: readonly ShipGrowthNotice[] = Object.freeze([
  {
    at: '2026-04-07',
    source: '官方 X @KanColle_STAFF 上方微修正公告',
    forms: [
      { formId: 663, name: '矢矧改二' },
      { formId: 668, name: '矢矧改二乙' },
    ],
    masterStats: ['対空max', '運max'],
    serverStats: [],
    note:
      '两项都走 api_mst_ship，主数据一更新自动到手。游戏主数据核对（2026-09-06）：矢矧改二乙 対空max 主数据 89、運max 108，' +
      '与 wikiwiki 一致；kcwiki 那张表当时仍是 88/89——正是「kcwiki 滞后」这一判断的维护者实证起点。',
  },
  {
    at: '2026-04-07',
    source: '官方 X @KanColle_STAFF 上方微修正公告',
    forms: [
      { formId: 911, name: '大和改二' },
      { formId: 916, name: '大和改二重' },
    ],
    masterStats: [],
    serverStats: ['evasion'],
    note:
      '**纯服务端项**，主数据里看不见。游戏报文一手裁定：大和改二重 api_kaihi[1] = 62（观测 2026-08-06），' +
      'kcwiki 仍是 60、wikiwiki 已跟到 62 —— kcwiki 那一格确认过时（不是疑似）。' +
      '大和改二尚无独立实测结论，按 §裁决二 取 wikiwiki 68（kcwiki 67），待印证。',
  },
  {
    at: '2026-04-07',
    source: '官方 X @KanColle_STAFF 上方微修正公告',
    forms: [
      { formId: 557, name: '磯風乙改' },
      { formId: 558, name: '浜風乙改' },
    ],
    masterStats: ['火力max'],
    serverStats: ['asw'],
    note:
      '火力max 走主数据自愈；対潜是服务端项。两舰尚无独立实测结论，' +
      '按 §裁决二 取 wikiwiki（磯風乙改 72 / 浜風乙改 74，kcwiki 分别 71 / 73），待印证。' +
      'wikiwiki 数值待独立验证（维护者核 2026-09-06）。',
  },
  {
    at: '2026-12-18',
    source: '官方 X @KanColle_STAFF 上方修正公告',
    forms: [
      { formId: 363, name: '春風改' },
      { formId: 476, name: '神風改' },
    ],
    masterStats: ['運', '運max'],
    serverStats: ['asw'],
    note:
      '対潜是服务端项。kcwiki 当日跟到 77 / 79（此前随包 76 / 77），两舰尚无独立实测结论，待印证。',
  },
  {
    at: '2026-12-18',
    source: '官方 X @KanColle_STAFF 上方修正公告',
    forms: [
      { formId: 684, name: '平戸改' },
      { formId: 685, name: '福江改' },
    ],
    masterStats: ['運max'],
    serverStats: ['asw'],
    note:
      '対潜是服务端项。kcwiki 当日跟到 82 / 81（此前随包 81 / 80），两舰尚无独立实测结论，待印证。',
  },
])
