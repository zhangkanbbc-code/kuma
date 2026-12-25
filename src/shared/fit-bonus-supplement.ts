// 装备加成的**第一方自补层**（覆盖缺口，不是数值分歧）。
//
// 随包的 `kcwiki-fit-bonus` 收到 mstId 565 为止，之后实装的装备整件缺席。
// 缺席与「查过了、它没有加成」不是一回事：`fitPackUncovered` 会把它们报成「暂无预期数据」，
// 玩家看到的是一片空白，而这些装备都有蓝字。
//
// ---- 为什么不走修正台账 ----
//
// `fit-bonus-corrections.ts` 的机制是「钉着上游某一行的指纹叠一层补正」。上游根本没有这几件，
// 钉不上指纹 → 那套机制在这里用不了。所以另开这一层：**无 watch、直接给 rules**，
// 与修正台账同族（都是第一方台账、加载时叠在 CC 包上、都不改包文件），但自失效的判据反过来——
// 修正台账盯的是「上游那一行变了没」，自补层盯的是「上游开始收这件了没」。
//
// ---- 自失效：上游一收录就召回复审 ----
//
// `applyFitBonusSupplement` 发现包里已经有这个 id，就**整条跳过并告警**（`recall`），
// 既不静默叠加（那会与上游行相加，凭空翻倍），也不静默丢弃（那会让这一层无声消失）。
// 护栏在 test/fit-bonus-supplement.test.mjs：构造一份「上游已覆盖」的 fixture，断言它真的变红。
//
// ---- 出处与核对（2026-12-25 整体重做）----
//
// 数值取自英文 wiki 各装备的「/Bonuses」子页（页名与最后编辑日期逐件写在条目上），日文 wiki 的
// 单件加成表作底稿对照。另拿一份独立整理的加成表逐舰、逐星、装 1～3 件逐格比过，除 579 装两件
// 那一行各家写法不一外，全部一致。
// **数值本身是事实**（「Bofors 12cm単装両用砲 在 Gotland 上 火力+2」），以第一方条目转写；
// 不把任何一家的页面、文件或表格放进包里。参考来源写在 NOTICE.md。
//
// ---- 转写口径（与包同一个共同分母）----
//
//   · 只转写单件加成；与别的装备搭配才有的（协同）整行不转写，逐件记在 `deferred` 里。
//   · 分档写的是**该档的总值**（与 `expectedFitBonus` 的 byStar 同语义），不是增量。
//   · 「全艦 · 改修加成」那一行挂 `layer: '改修'`：它与各舰自己的加成**相加**。
//     不挂的话，凡是有专属加成的舰都会按分层规则把它压掉，改修那份就少算了。
//   · 「第一件 / 前两件」同理各挂一层：第一件另加的、前两件另加的，都与按件数的那一行相加。
//   · 国籍类目用 `who.nations`，判据走 api_sort_id 号段。
//   · 与旧型共用计数的（577 与 286、572 与 379、585 与其他舰上侦察机），两种混装时只算一次的那部分
//     这里会各算一遍、偏多；引擎按装备逐件算，没有跨装备的计数。

// **这个文件只准 `import type`**（同 fit-bonus-corrections.ts：有一个值导入，node --test 就跑不动它）。
import type { FitBonusData, FitEquipEntry, FitRule } from './fit-bonus'

export interface FitBonusSupplementRule {
  /** 与包同形的规则行。`row` 从 1 起，按来源表的行序 */
  rule: FitRule
  /** 这一行说的是哪些舰（给人读的锚，不参与判定） */
  via: string
}

export interface FitBonusSupplementEntry {
  equipId: number
  /** 装备日文原名 */
  equipName: string
  /** api_type[2] 装备种别 */
  type2: number
  /** 英文 wiki 的页名 */
  source: string
  /** 来源页最后编辑日期 */
  sourceUpdatedAt: string
  rules: readonly FitBonusSupplementRule[]
  /** 取到票却**没转写进来**的行，逐条写明为什么。不许静默丢 */
  deferred?: readonly string[]
}

export const FIT_BONUS_SUPPLEMENT: readonly FitBonusSupplementEntry[] = Object.freeze([
  {
    equipId: 566,
    equipName: '10.2cm三連装副砲',
    type2: 4,
    source: '10.2cm Triple Secondary Gun Mount/Bonuses',
    sourceUpdatedAt: '2026-09-11',
    rules: [
      { via: 'Glorious級', rule: {
        row: 1, who: { classes: [134] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 6, stats: { fire: 2, accuracy: 2, evasion: 2 } },
          { from: 7, to: 7, stats: { fire: 3, accuracy: 2, evasion: 2 } },
          { from: 8, to: 8, stats: { fire: 3, accuracy: 3, evasion: 2 } },
          { from: 9, to: 9, stats: { fire: 3, accuracy: 3, evasion: 3 } },
          { from: 10, to: null, stats: { fire: 3, accuracy: 4, evasion: 3 } },
        ] },
        stack: 'perEquip',
      } },
      { via: 'イギリス艦', rule: {
        row: 2, who: { nations: [5] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 6, stats: { fire: 1, accuracy: 1 } },
          { from: 7, to: 7, stats: { fire: 2, accuracy: 1 } },
          { from: 8, to: 8, stats: { fire: 2, accuracy: 2 } },
          { from: 9, to: 9, stats: { fire: 2, accuracy: 2, evasion: 1 } },
          { from: 10, to: null, stats: { fire: 2, accuracy: 3, evasion: 1 } },
        ] },
        stack: 'perEquip',
      } },
    ],
    deferred: [
      '与 38.1cm Mk.I連装砲 或 38.1cm Mk.I／N連装砲改 两件 → Glorious 火力+3 対空+1 回避+1 命中+1（只算一次）',
    ],
  },
  {
    equipId: 567,
    equipName: 'Sea Gladiator',
    type2: 6,
    source: 'Sea Gladiator/Bonuses',
    sourceUpdatedAt: '2026-09-11',
    rules: [
      { via: 'イギリス艦', rule: {
        row: 1, who: { nations: [5] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 6, stats: { aa: 1, evasion: 2 } },
          { from: 7, to: 7, stats: { aa: 1, evasion: 3 } },
          { from: 8, to: 8, stats: { aa: 2, evasion: 3 } },
          { from: 9, to: 9, stats: { aa: 2, evasion: 4 } },
          { from: 10, to: null, stats: { aa: 2, accuracy: 1, evasion: 4 } },
        ] },
        stack: 'perEquip',
      } },
    ],
  },
  {
    equipId: 568,
    equipName: '強風改二(熟練)',
    type2: 45,
    source: 'Kyoufuu Kai 2 (Skilled)/Bonuses',
    sourceUpdatedAt: '2025-12-20',
    rules: [
      { via: '全艦 · 改修加成，与其余各行相加', rule: {
        row: 1, who: { all: true },
        gain: { kind: 'byStar', steps: [
          { from: 3, to: 4, stats: { fire: 1 } },
          { from: 5, to: 6, stats: { fire: 1, aa: 1 } },
          { from: 7, to: 9, stats: { fire: 1, aa: 1, evasion: 1 } },
          { from: 10, to: null, stats: { fire: 1, aa: 1, accuracy: 1, evasion: 1 } },
        ] },
        stack: 'perEquip', layer: '改修',
      } },
      { via: '最上改二・最上改二特', rule: {
        row: 2, who: { forms: [501, 506] },
        gain: { kind: 'flat', flat: { fire: 2, aa: 5, accuracy: 2, evasion: 3 } },
        stack: 'perEquip',
      } },
      { via: '三隈改二・三隈改二特', rule: {
        row: 3, who: { forms: [502, 507] },
        gain: { kind: 'flat', flat: { fire: 1, aa: 4, accuracy: 2, evasion: 3 } },
        stack: 'perEquip',
      } },
      { via: '最上級', rule: {
        row: 4, who: { classes: [9] },
        gain: { kind: 'flat', flat: { fire: 1, aa: 3, accuracy: 1, evasion: 2 } },
        stack: 'perEquip',
      } },
    ],
  },
  {
    equipId: 569,
    equipName: '三式爆雷投射機改',
    type2: 15,
    source: 'Type 3 Depth Charge Projector Kai/Bonuses',
    sourceUpdatedAt: '2026-07-09',
    rules: [
      { via: '全艦 · 改修加成，与其余各行相加', rule: {
        row: 1, who: { all: true },
        gain: { kind: 'byStar', steps: [
          { from: 6, to: 7, stats: { evasion: 1 } },
          { from: 8, to: 9, stats: { asw: 1, evasion: 1 } },
          { from: 10, to: null, stats: { asw: 1, accuracy: 1, evasion: 1 } },
        ] },
        stack: 'perEquip', layer: '改修',
      } },
      { via: '香取級', rule: {
        row: 2, who: { classes: [56] },
        gain: { kind: 'flat', flat: { asw: 3, evasion: 2 } },
        stack: 'perEquip',
      } },
      { via: '吹雪改三・吹雪改三護(六式)・時雨改三・玉波改二・早波改二', rule: {
        row: 3, who: { forms: [1035, 1040, 961, 1033, 982] },
        gain: { kind: 'flat', flat: { asw: 1, accuracy: 1, evasion: 1 } },
        stack: 'perEquip',
      } },
      { via: '秋雲改二・風雲改二', rule: {
        row: 4, who: { forms: [648, 564] },
        gain: { kind: 'flat', flat: { accuracy: 1, evasion: 1 } },
        stack: 'perEquip',
      } },
      { via: '松級', rule: {
        row: 5, who: { classes: [101] },
        gain: { kind: 'flat', flat: { accuracy: 1 } },
        stack: 'perEquip',
      } },
      { via: '海防艦', rule: {
        row: 6, who: { types: [1] },
        gain: { kind: 'flat', flat: { accuracy: 1 } },
        stack: 'perEquip',
      } },
    ],
  },
  {
    equipId: 570,
    equipName: '流星改(友永隊)',
    type2: 8,
    source: 'Ryuusei Kai (Tomonaga Squadron)/Bonuses',
    sourceUpdatedAt: '2026-02-15',
    rules: [
      { via: '全艦 · 改修加成，与其余各行相加', rule: {
        row: 1, who: { all: true },
        gain: { kind: 'byStar', steps: [
          { from: 6, to: 7, stats: { accuracy: 1 } },
          { from: 8, to: 9, stats: { fire: 1, accuracy: 1 } },
          { from: 10, to: null, stats: { fire: 1, accuracy: 2 } },
        ] },
        stack: 'perEquip', layer: '改修',
      } },
      { via: '飛龍改三', rule: {
        row: 2, who: { forms: [1031] },
        gain: { kind: 'flat', flat: { fire: 9, aa: 2, accuracy: 3, evasion: 2 } },
        stack: 'perEquip',
      } },
      { via: '飛龍改二', rule: {
        row: 3, who: { forms: [196] },
        gain: { kind: 'flat', flat: { fire: 8, aa: 1, accuracy: 2, evasion: 1 } },
        stack: 'perEquip',
      } },
      { via: '蒼龍改二・飛龍・飛龍改', rule: {
        row: 4, who: { forms: [197, 91, 280] },
        gain: { kind: 'flat', flat: { fire: 4, aa: 1, accuracy: 1 } },
        stack: 'perEquip',
      } },
      { via: '蒼龍・蒼龍改', rule: {
        row: 5, who: { forms: [90, 279] },
        gain: { kind: 'flat', flat: { fire: 3, accuracy: 1 } },
        stack: 'perEquip',
      } },
      { via: '赤城・赤城改・赤城改二・赤城改二戊・加賀・加賀改・加賀改二・加賀改二戊・加賀改二護・翔鶴・翔鶴改・翔鶴改二・翔鶴改二甲・瑞鶴・瑞鶴改・瑞鶴改二・瑞鶴改二甲・大鳳・大鳳改', rule: {
        row: 6, who: { forms: [83, 277, 594, 599, 84, 278, 698, 610, 646, 110, 288, 461, 466, 111, 112, 462, 467, 153, 156] },
        gain: { kind: 'flat', flat: { fire: 2, accuracy: 1 } },
        stack: 'perEquip',
      } },
    ],
  },
  {
    equipId: 571,
    equipName: '53cm連装魚雷改(酸素魚雷)',
    type2: 5,
    source: '53cm Twin Torpedo Mount Kai (Oxygen Torpedoes)/Bonuses',
    sourceUpdatedAt: '2026-12-19',
    rules: [
      { via: '全艦 · 改修加成，与其余各行相加', rule: {
        row: 1, who: { all: true },
        gain: { kind: 'byStar', steps: [
          { from: 6, to: 6, stats: { torpedo: 1 } },
          { from: 7, to: 7, stats: { torpedo: 2 } },
          { from: 8, to: 8, stats: { torpedo: 2, accuracy: 1 } },
          { from: 9, to: 9, stats: { torpedo: 2, accuracy: 1, evasion: 6 } },
          { from: 10, to: null, stats: { torpedo: 3, accuracy: 1, evasion: 6 } },
        ] },
        stack: 'perEquip', layer: '改修',
      } },
      { via: '青葉改偵・由良改二偵・川内改二偵・萩風改偵・高波改二偵', rule: {
        row: 2, who: { forms: [753, 750, 751, 756, 752] },
        gain: { kind: 'flat', flat: { fire: 3, torpedo: 8, accuracy: 3, evasion: 7 } },
        stack: 'perEquip',
      } },
      { via: '由良改二・夕張改二・夕張改二特・夕張改二丁', rule: {
        row: 3, who: { forms: [488, 622, 623, 624] },
        gain: { kind: 'flat', flat: { fire: 3, torpedo: 8, accuracy: 2, evasion: 6 } },
        stack: 'perEquip',
      } },
      { via: '金剛改二丙・比叡改二丙・榛名改二丙・霧島改二丙', rule: {
        row: 4, who: { forms: [591, 592, 954, 694] },
        gain: { kind: 'flat', flat: { fire: 1, torpedo: 8, accuracy: 2, evasion: 4 } },
        stack: 'perEquip',
      } },
      { via: '春風級', rule: {
        row: 5, who: { classes: [66] },
        gain: { kind: 'flat', flat: { fire: 1, torpedo: 7, accuracy: 2, evasion: 3 } },
        stack: 'perEquip',
      } },
      { via: '榛名改二乙', rule: {
        row: 6, who: { forms: [593] },
        gain: { kind: 'flat', flat: { torpedo: 7, accuracy: 1, evasion: 3 } },
        stack: 'perEquip',
      } },
    ],
    deferred: [
      '与水上電探 → 青葉改偵・由良改二偵・川内改二偵・萩風改偵・高波改二偵 雷装+2 回避+1 命中+1（只算一次）',
      '与 12cm単装砲改二、35.6cm連装砲改三丙、35.6cm連装砲改四、96式150cm探照灯 的搭配',
    ],
  },
  {
    equipId: 572,
    equipName: '12.7cm単装高角砲改三',
    type2: 1,
    source: '12.7cm Single High-angle Gun Mount Kai 3/Bonuses',
    sourceUpdatedAt: '2026-12-19',
    rules: [
      { via: '全艦 · 改修加成，与其余各行相加', rule: {
        row: 1, who: { all: true },
        gain: { kind: 'byStar', steps: [
          { from: 7, to: 7, stats: { aa: 1 } },
          { from: 8, to: 8, stats: { fire: 1, aa: 1 } },
          { from: 9, to: 9, stats: { fire: 1, aa: 1, evasion: 1 } },
          { from: 10, to: null, stats: { fire: 1, aa: 1, accuracy: 1, evasion: 1 } },
        ] },
        stack: 'perEquip', layer: '改修',
      } },
      { via: '北上改三', rule: {
        row: 2, who: { forms: [1071] },
        gain: { kind: 'flat', flat: { evasion: 1 } },
        stack: 'once', layer: '第一件',
      } },
      { via: '北上改三', rule: {
        row: 3, who: { forms: [1071] },
        gain: { kind: 'flat', flat: { fire: 7, aa: 7, asw: 2, accuracy: 2, evasion: 5 } },
        stack: 'perEquip',
      } },
      { via: '吹雪改三・吹雪改三護(六式)', rule: {
        row: 4, who: { forms: [1035, 1040] },
        gain: { kind: 'flat', flat: { fire: 5, aa: 5, asw: 2, accuracy: 2, evasion: 4 } },
        stack: 'perEquip',
      } },
      { via: '時雨改三', rule: {
        row: 5, who: { forms: [961] },
        gain: { kind: 'flat', flat: { fire: 5, aa: 4, asw: 2, accuracy: 2, evasion: 4 } },
        stack: 'perEquip',
      } },
      { via: '由良改二偵', rule: {
        row: 6, who: { forms: [750] },
        gain: { kind: 'flat', flat: { fire: 2, aa: 4, asw: 2, accuracy: 1, evasion: 1 } },
        stack: 'perEquip',
      } },
      { via: '丹陽・雪風改二', rule: {
        row: 7, who: { forms: [651, 656] },
        gain: { kind: 'flat', flat: { fire: 3, aa: 3, asw: 2, evasion: 3 } },
        stack: 'perEquip',
      } },
      { via: '川内改二偵', rule: {
        row: 8, who: { forms: [751] },
        gain: { kind: 'flat', flat: { aa: 4, asw: 1, accuracy: 1, evasion: 1 } },
        stack: 'perEquip',
      } },
      { via: '高波改二偵', rule: {
        row: 9, who: { forms: [752] },
        gain: { kind: 'flat', flat: { aa: 5, asw: 1, accuracy: 1, evasion: 2 } },
        stack: 'perEquip',
      } },
      { via: '松級', rule: {
        row: 10, who: { classes: [101] },
        gain: { kind: 'flat', flat: { fire: 2, aa: 2, evasion: 2 } },
        stack: 'once', layer: '第一件',
      } },
      { via: '松級', rule: {
        row: 11, who: { classes: [101] },
        gain: { kind: 'flat', flat: { fire: 1, aa: 2, evasion: 1 } },
        stack: 'perEquip',
      } },
      { via: '由良改二', rule: {
        row: 12, who: { forms: [488] },
        gain: { kind: 'flat', flat: { evasion: 1 } },
        stack: 'once', layer: '第一件',
      } },
      { via: '由良改二', rule: {
        row: 13, who: { forms: [488] },
        gain: { kind: 'flat', flat: { fire: 2, aa: 4, asw: 2, evasion: 1 } },
        stack: 'perEquip',
      } },
      { via: '萩風改偵', rule: {
        row: 14, who: { forms: [756] },
        gain: { kind: 'flat', flat: { aa: 4, asw: 1, accuracy: 1, evasion: 1 } },
        stack: 'perEquip',
      } },
      { via: '夕張改二丁', rule: {
        row: 15, who: { forms: [624] },
        gain: { kind: 'flat', flat: { fire: 1, aa: 2, asw: 3 } },
        stack: 'perEquip',
      } },
      { via: '那珂改二', rule: {
        row: 16, who: { forms: [160] },
        gain: { kind: 'flat', flat: { fire: 2, aa: 3, asw: 2, evasion: 1 } },
        stack: 'perEquip',
      } },
      { via: '天龍改二・龍田改二', rule: {
        row: 17, who: { forms: [477, 478] },
        gain: { kind: 'flat', flat: { fire: 1, aa: 2, asw: 2 } },
        stack: 'perEquip',
      } },
      { via: '五十鈴改二・鬼怒改二', rule: {
        row: 18, who: { forms: [141, 487] },
        gain: { kind: 'flat', flat: { fire: 2, aa: 3, asw: 2 } },
        stack: 'perEquip',
      } },
      { via: '夕張改二', rule: {
        row: 19, who: { forms: [622] },
        gain: { kind: 'flat', flat: { fire: 1, aa: 2, asw: 1 } },
        stack: 'perEquip',
      } },
      { via: '北上改二・大井改二', rule: {
        row: 20, who: { forms: [119, 118] },
        gain: { kind: 'flat', flat: { evasion: 1 } },
        stack: 'once', layer: '第一件',
      } },
      { via: '北上改二・大井改二', rule: {
        row: 21, who: { forms: [119, 118] },
        gain: { kind: 'flat', flat: { fire: 2, aa: 2, evasion: 1 } },
        stack: 'perEquip',
      } },
      { via: '夕張・夕張改・夕張改二特', rule: {
        row: 22, who: { forms: [115, 293, 623] },
        gain: { kind: 'flat', flat: { fire: 1, asw: 1 } },
        stack: 'perEquip',
      } },
      { via: '球磨改二・球磨改二丁・多摩改二・木曾改二', rule: {
        row: 23, who: { forms: [652, 657, 547, 146] },
        gain: { kind: 'flat', flat: { fire: 2, aa: 2 } },
        stack: 'once',
      } },
      { via: '天龍・天龍改・龍田・龍田改', rule: {
        row: 24, who: { forms: [51, 213, 52, 214] },
        gain: { kind: 'flat', flat: { fire: 1 } },
        stack: 'perEquip',
      } },
      { via: '由良改', rule: {
        row: 25, who: { forms: [220] },
        gain: { kind: 'flat', flat: { fire: 2, aa: 3, asw: 1 } },
        stack: 'perEquip',
      } },
      { via: '五十鈴・五十鈴改・由良・鬼怒・鬼怒改・那珂・那珂改', rule: {
        row: 26, who: { forms: [22, 219, 23, 113, 289, 56, 224] },
        gain: { kind: 'flat', flat: { fire: 2, aa: 2, asw: 1 } },
        stack: 'perEquip',
      } },
      { via: '春風級・睦月級', rule: {
        row: 27, who: { classes: [66, 28] },
        gain: { kind: 'flat', flat: { fire: 1, aa: 2 } },
        stack: 'perEquip',
      } },
      { via: '海防艦', rule: {
        row: 28, who: { types: [1] },
        gain: { kind: 'flat', flat: { fire: 1, aa: 2 } },
        stack: 'perEquip',
      } },
      { via: '北上・北上改・大井・大井改', rule: {
        row: 29, who: { forms: [25, 58, 24, 57] },
        gain: { kind: 'flat', flat: { fire: 2, aa: 2 } },
        stack: 'perEquip',
      } },
      { via: '水母・練巡', rule: {
        row: 30, who: { types: [16, 21] },
        gain: { kind: 'flat', flat: { fire: 1, aa: 1 } },
        stack: 'perEquip',
      } },
      { via: '玉波改二・藤波改二', rule: {
        row: 31, who: { forms: [1033, 981] },
        gain: { kind: 'flat', flat: { fire: 1, aa: 1, asw: 1, evasion: 2 } },
        stack: 'perEquip',
      } },
      { via: '涼波改二・涼波改二補', rule: {
        row: 32, who: { forms: [1034, 745] },
        gain: { kind: 'flat', flat: { aa: 1, asw: 1, evasion: 1 } },
        stack: 'perEquip',
      } },
      { via: '夕雲級', rule: {
        row: 33, who: { classes: [38] },
        gain: { kind: 'flat', flat: { aa: 1, evasion: 1 } },
        stack: 'perEquip',
      } },
    ],
    deferred: [
      '与水上電探、対空電探 的搭配：各舰不同，都只算一次，与 12.7cm単装高角砲改二 共用',
    ],
  },
  {
    equipId: 573,
    equipName: '試製 23号電探改三',
    type2: 12,
    source: 'Prototype Type 23 Radar Kai 3/Bonuses',
    sourceUpdatedAt: '2026-12-19',
    rules: [
      { via: '北上改三・吹雪改三・吹雪改三護(六式)・時雨改三・丹陽・雪風改二・稲木改二', rule: {
        row: 1, who: { forms: [1071, 1035, 1040, 961, 651, 656, 979] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 6, stats: { fire: 2, accuracy: 3, evasion: 3 } },
          { from: 7, to: 7, stats: { fire: 2, accuracy: 3, evasion: 4 } },
          { from: 8, to: 8, stats: { fire: 2, accuracy: 4, evasion: 4 } },
          { from: 9, to: 9, stats: { fire: 3, accuracy: 4, evasion: 4 } },
          { from: 10, to: null, stats: { fire: 3, accuracy: 5, evasion: 4 } },
        ] },
        stack: 'once',
      } },
      { via: '青葉改偵・由良改二偵・川内改二偵・萩風改偵・高波改二偵', rule: {
        row: 2, who: { forms: [753, 750, 751, 756, 752] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 2, stats: { fire: 1, accuracy: 2, evasion: 3 } },
          { from: 3, to: 3, stats: { fire: 1, accuracy: 3, evasion: 3 } },
          { from: 4, to: 6, stats: { fire: 2, accuracy: 3, evasion: 3 } },
          { from: 7, to: 7, stats: { fire: 2, accuracy: 3, evasion: 4 } },
          { from: 8, to: 8, stats: { fire: 2, accuracy: 4, evasion: 4 } },
          { from: 9, to: 9, stats: { fire: 3, accuracy: 4, evasion: 4 } },
          { from: 10, to: null, stats: { fire: 3, accuracy: 5, evasion: 4 } },
        ] },
        stack: 'once',
      } },
    ],
    deferred: [
      '本装备 ★4 以上与 12.7cm単装高角砲改二／改三 → 全舰 回避、命中（只算一次）',
    ],
  },
  {
    equipId: 574,
    equipName: 'SCレーダー改(後期調整型)',
    type2: 12,
    source: 'SC Radar Kai (Calibrated Late Model)/Bonuses',
    sourceUpdatedAt: '2026-04-25',
    rules: [
      { via: '吹雪改三・吹雪改三護(六式)・時雨改三・丹陽・雪風改二・有明・有明改・夕暮・夕暮改', rule: {
        row: 1, who: { forms: [1035, 1040, 961, 651, 656, 632, 703, 633, 725] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 4, stats: { fire: 2, aa: 4, accuracy: 3, evasion: 4 } },
          { from: 5, to: 5, stats: { fire: 2, aa: 4, accuracy: 4, evasion: 4 } },
          { from: 6, to: 6, stats: { fire: 3, aa: 4, accuracy: 4, evasion: 4 } },
          { from: 7, to: 7, stats: { fire: 3, aa: 5, accuracy: 4, evasion: 4 } },
          { from: 8, to: 8, stats: { fire: 4, aa: 5, accuracy: 4, evasion: 4 } },
          { from: 9, to: 9, stats: { fire: 4, aa: 5, accuracy: 4, evasion: 5 } },
          { from: 10, to: null, stats: { fire: 4, aa: 5, accuracy: 5, evasion: 5 } },
        ] },
        stack: 'once',
      } },
      { via: 'Fletcher Mk.II', rule: {
        row: 2, who: { forms: [629] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 4, stats: { fire: 1, aa: 3, accuracy: 3, evasion: 3 } },
          { from: 5, to: 5, stats: { fire: 1, aa: 3, accuracy: 4, evasion: 3 } },
          { from: 6, to: 6, stats: { fire: 2, aa: 3, accuracy: 4, evasion: 3 } },
          { from: 7, to: 7, stats: { fire: 2, aa: 4, accuracy: 4, evasion: 3 } },
          { from: 8, to: 8, stats: { fire: 3, aa: 4, accuracy: 4, evasion: 3 } },
          { from: 9, to: 9, stats: { fire: 3, aa: 4, accuracy: 4, evasion: 4 } },
          { from: 10, to: null, stats: { fire: 3, aa: 4, accuracy: 5, evasion: 4 } },
        ] },
        stack: 'once',
      } },
      { via: 'Fletcher改 Mod.2', rule: {
        row: 3, who: { forms: [628] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 4, stats: { fire: 1, aa: 3, accuracy: 2, evasion: 4 } },
          { from: 5, to: 5, stats: { fire: 1, aa: 3, accuracy: 3, evasion: 4 } },
          { from: 6, to: 6, stats: { fire: 2, aa: 3, accuracy: 3, evasion: 4 } },
          { from: 7, to: 7, stats: { fire: 2, aa: 4, accuracy: 3, evasion: 4 } },
          { from: 8, to: 8, stats: { fire: 3, aa: 4, accuracy: 3, evasion: 4 } },
          { from: 9, to: 9, stats: { fire: 3, aa: 4, accuracy: 3, evasion: 5 } },
          { from: 10, to: null, stats: { fire: 3, aa: 4, accuracy: 4, evasion: 5 } },
        ] },
        stack: 'once',
      } },
      { via: 'Johnston級・Samuel B.Roberts級', rule: {
        row: 4, who: { classes: [91, 87] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 4, stats: { fire: 1, aa: 3, accuracy: 2, evasion: 3 } },
          { from: 5, to: 5, stats: { fire: 1, aa: 3, accuracy: 3, evasion: 3 } },
          { from: 6, to: 6, stats: { fire: 2, aa: 3, accuracy: 3, evasion: 3 } },
          { from: 7, to: 7, stats: { fire: 2, aa: 4, accuracy: 3, evasion: 3 } },
          { from: 8, to: 8, stats: { fire: 3, aa: 4, accuracy: 3, evasion: 3 } },
          { from: 9, to: 9, stats: { fire: 3, aa: 4, accuracy: 3, evasion: 4 } },
          { from: 10, to: null, stats: { fire: 3, aa: 4, accuracy: 4, evasion: 4 } },
        ] },
        stack: 'once',
      } },
    ],
    deferred: [
      '「対空電探」这一类对吹雪改三系、雪風改二、時雨改三、北上改三 等的加成（只算一次）：说的是整类电探，不是这一件',
      '与 5inch単装砲 Mk.30改＋GFCS Mk.37 的搭配',
    ],
  },
  {
    equipId: 575,
    equipName: '25mm連装機銃(熟練機銃員分隊)',
    type2: 21,
    source: '25mm Twin Autocannon Mount (Skilled Machine Gunner Squadron)/Bonuses',
    sourceUpdatedAt: '2026-09-11',
    rules: [
      { via: '稲木改二', rule: {
        row: 1, who: { forms: [979] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 6, stats: { aa: 3, evasion: 4 } },
          { from: 7, to: 7, stats: { aa: 4, evasion: 4 } },
          { from: 8, to: 8, stats: { aa: 4, evasion: 5 } },
          { from: 9, to: 9, stats: { aa: 4, accuracy: 1, evasion: 5 } },
          { from: 10, to: null, stats: { fire: 1, aa: 4, accuracy: 1, evasion: 5 } },
        ] },
        stack: 'perEquip',
      } },
      { via: '玉波改二・涼波改二・涼波改二補・藤波改二・早波改二・浜波改二', rule: {
        row: 2, who: { forms: [1033, 1034, 745, 981, 982, 983] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 6, stats: { fire: 2, aa: 1, accuracy: 1, evasion: 2 } },
          { from: 7, to: 7, stats: { fire: 2, aa: 2, accuracy: 1, evasion: 2 } },
          { from: 8, to: 8, stats: { fire: 2, aa: 2, accuracy: 1, evasion: 3 } },
          { from: 9, to: 9, stats: { fire: 2, aa: 2, accuracy: 2, evasion: 3 } },
          { from: 10, to: null, stats: { fire: 3, aa: 2, accuracy: 2, evasion: 3 } },
        ] },
        stack: 'perEquip',
      } },
      { via: '香取級', rule: {
        row: 3, who: { classes: [56] },
        gain: { kind: 'flat', flat: { fire: 1, aa: 2, evasion: 2 } },
        stack: 'perEquip',
      } },
      { via: '矢矧改二乙', rule: {
        row: 4, who: { forms: [668] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 7, stats: { aa: 3, evasion: 3 } },
          { from: 8, to: 8, stats: { aa: 4, evasion: 3 } },
          { from: 9, to: 9, stats: { aa: 4, evasion: 4 } },
          { from: 10, to: null, stats: { aa: 4, accuracy: 1, evasion: 4 } },
        ] },
        stack: 'perEquip',
      } },
      { via: '夕雲級', rule: {
        row: 5, who: { classes: [38] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 6, stats: { fire: 1, aa: 1, evasion: 2 } },
          { from: 7, to: 7, stats: { fire: 1, aa: 2, evasion: 2 } },
          { from: 8, to: 8, stats: { fire: 1, aa: 2, evasion: 3 } },
          { from: 9, to: 9, stats: { fire: 1, aa: 2, accuracy: 1, evasion: 3 } },
          { from: 10, to: null, stats: { fire: 2, aa: 2, accuracy: 1, evasion: 3 } },
        ] },
        stack: 'perEquip',
      } },
      { via: '能代改二・矢矧改二', rule: {
        row: 6, who: { forms: [662, 663] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 7, stats: { aa: 2, evasion: 2 } },
          { from: 8, to: 8, stats: { aa: 3, evasion: 2 } },
          { from: 9, to: 9, stats: { aa: 3, evasion: 3 } },
          { from: 10, to: null, stats: { aa: 3, accuracy: 1, evasion: 3 } },
        ] },
        stack: 'perEquip',
      } },
      { via: '日海防艦・駆逐艦', rule: {
        row: 7, who: { nations: [1], types: [1, 2] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 6, stats: { aa: 1, evasion: 1 } },
          { from: 7, to: 7, stats: { aa: 2, evasion: 1 } },
          { from: 8, to: 8, stats: { aa: 2, evasion: 2 } },
          { from: 9, to: 9, stats: { aa: 2, accuracy: 1, evasion: 2 } },
          { from: 10, to: null, stats: { fire: 1, aa: 2, accuracy: 1, evasion: 2 } },
        ] },
        stack: 'perEquip',
      } },
      { via: '日軽巡', rule: {
        row: 8, who: { nations: [1], types: [3] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 7, stats: { evasion: 1 } },
          { from: 8, to: 8, stats: { aa: 1, evasion: 1 } },
          { from: 9, to: 9, stats: { aa: 1, evasion: 2 } },
          { from: 10, to: null, stats: { aa: 1, accuracy: 1, evasion: 2 } },
        ] },
        stack: 'perEquip',
      } },
      { via: '扶桑改二補・山城改二補・北上改三', rule: {
        row: 9, who: { forms: [748, 749, 1071] },
        gain: { kind: 'flat', flat: { aa: 1, evasion: 1 } },
        stack: 'perEquip',
      } },
    ],
    deferred: [
      '対空機銃 与対空電探 → 香取級（与各 25mm 机铳共用，只算一次），与 12.7cm連装高角砲改二 → 曙改二・潮改二',
    ],
  },
  {
    equipId: 576,
    equipName: '大発動艇(R35&フランス兵)',
    type2: 24,
    source: 'Daihatsu Landing Craft (R35 & French Soldiers)/Bonuses',
    sourceUpdatedAt: '2026-07-20',
    rules: [
      { via: '全艦 · 改修加成，与其余各行相加', rule: {
        row: 1, who: { all: true },
        gain: { kind: 'byStar', steps: [
          { from: 2, to: null, stats: { fire: 1 } },
        ] },
        stack: 'perEquip', layer: '改修',
      } },
      { via: 'フランス艦', rule: {
        row: 2, who: { nations: [6] },
        gain: { kind: 'flat', flat: { fire: 3, accuracy: 2, evasion: 1 } },
        stack: 'perEquip',
      } },
    ],
  },
  {
    equipId: 577,
    equipName: '61cm四連装(酸素)魚雷五型改三',
    type2: 5,
    source: '61cm Quadruple (Oxygen) Torpedo Mount Model 5 Kai 3/Bonuses',
    sourceUpdatedAt: '2026-12-19',
    rules: [
      { via: '時津風改二', rule: {
        row: 1, who: { forms: [980] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 4, stats: { torpedo: 2, evasion: 1 } },
          { from: 5, to: 9, stats: { torpedo: 3, evasion: 1 } },
          { from: 10, to: null, stats: { fire: 1, torpedo: 3, evasion: 1 } },
        ] },
        stack: 'perEquip', cap: 2, layer: '前两件',
      } },
      { via: '時津風改二', rule: {
        row: 2, who: { forms: [980] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 1, stats: { torpedo: 2 } },
          { from: 2, to: 3, stats: { torpedo: 2, evasion: 1 } },
          { from: 4, to: 6, stats: { torpedo: 2, accuracy: 1, evasion: 1 } },
          { from: 7, to: 7, stats: { torpedo: 2, accuracy: 2, evasion: 1 } },
          { from: 8, to: 8, stats: { torpedo: 3, accuracy: 2, evasion: 1 } },
          { from: 9, to: 9, stats: { torpedo: 3, armor: 1, accuracy: 2, evasion: 1 } },
          { from: 10, to: null, stats: { torpedo: 3, armor: 1, accuracy: 3, evasion: 1 } },
        ] },
        stack: 'perEquip',
      } },
      { via: '時雨改三', rule: {
        row: 3, who: { forms: [961] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 4, stats: { torpedo: 2, evasion: 1 } },
          { from: 5, to: 9, stats: { torpedo: 3, evasion: 1 } },
          { from: 10, to: null, stats: { fire: 1, torpedo: 3, evasion: 1 } },
        ] },
        stack: 'perEquip', cap: 2, layer: '前两件',
      } },
      { via: '時雨改三', rule: {
        row: 4, who: { forms: [961] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 6, stats: { torpedo: 2, accuracy: 1, evasion: 1 } },
          { from: 7, to: 7, stats: { torpedo: 2, accuracy: 2, evasion: 1 } },
          { from: 8, to: 8, stats: { torpedo: 3, accuracy: 2, evasion: 1 } },
          { from: 9, to: 9, stats: { torpedo: 3, armor: 1, accuracy: 2, evasion: 1 } },
          { from: 10, to: null, stats: { torpedo: 3, armor: 1, accuracy: 3, evasion: 1 } },
        ] },
        stack: 'perEquip',
      } },
      { via: '竹・竹改', rule: {
        row: 5, who: { forms: [642, 706] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 6, stats: { torpedo: 7, evasion: 2 } },
          { from: 7, to: 9, stats: { torpedo: 9, evasion: 2 } },
          { from: 10, to: null, stats: { torpedo: 11, evasion: 2 } },
        ] },
        stack: 'once', layer: '第一件',
      } },
      { via: '竹・竹改', rule: {
        row: 6, who: { forms: [642, 706] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 6, stats: { torpedo: 1 } },
          { from: 7, to: 7, stats: { torpedo: 1, accuracy: 1 } },
          { from: 8, to: 8, stats: { torpedo: 2, accuracy: 1 } },
          { from: 9, to: 9, stats: { torpedo: 2, armor: 1, accuracy: 1 } },
          { from: 10, to: null, stats: { torpedo: 2, armor: 1, accuracy: 2 } },
        ] },
        stack: 'perEquip',
      } },
      { via: '吹雪改三護(六式)', rule: {
        row: 7, who: { forms: [1040] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 9, stats: { torpedo: 2, evasion: 1 } },
          { from: 10, to: null, stats: { fire: 1, torpedo: 2, evasion: 1 } },
        ] },
        stack: 'perEquip', cap: 2, layer: '前两件',
      } },
      { via: '吹雪改三護(六式)', rule: {
        row: 8, who: { forms: [1040] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 6, stats: { torpedo: 2, accuracy: 1, evasion: 1 } },
          { from: 7, to: 7, stats: { torpedo: 2, accuracy: 2, evasion: 1 } },
          { from: 8, to: 8, stats: { torpedo: 3, accuracy: 2, evasion: 1 } },
          { from: 9, to: 9, stats: { torpedo: 3, armor: 1, accuracy: 2, evasion: 1 } },
          { from: 10, to: null, stats: { torpedo: 3, armor: 1, accuracy: 3, evasion: 1 } },
        ] },
        stack: 'perEquip',
      } },
      { via: '長波改二補', rule: {
        row: 9, who: { forms: [743] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 9, stats: { torpedo: 2, evasion: 1 } },
          { from: 10, to: null, stats: { fire: 1, torpedo: 2, evasion: 1 } },
        ] },
        stack: 'perEquip', cap: 2, layer: '前两件',
      } },
      { via: '長波改二補', rule: {
        row: 10, who: { forms: [743] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 1, stats: { torpedo: 2 } },
          { from: 2, to: 3, stats: { torpedo: 2, evasion: 1 } },
          { from: 4, to: 6, stats: { torpedo: 2, accuracy: 1, evasion: 1 } },
          { from: 7, to: 7, stats: { torpedo: 2, accuracy: 2, evasion: 1 } },
          { from: 8, to: 8, stats: { torpedo: 3, accuracy: 2, evasion: 1 } },
          { from: 9, to: 9, stats: { torpedo: 3, armor: 1, accuracy: 2, evasion: 1 } },
          { from: 10, to: null, stats: { torpedo: 3, armor: 1, accuracy: 3, evasion: 1 } },
        ] },
        stack: 'perEquip',
      } },
      { via: '陽炎改二・不知火改二・黒潮改二・親潮改二・早潮改二・丹陽・雪風改二・天津風改二・秋雲改二', rule: {
        row: 11, who: { forms: [566, 567, 568, 670, 915, 651, 656, 951, 648] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 4, stats: { torpedo: 2, evasion: 1 } },
          { from: 5, to: 9, stats: { torpedo: 3, evasion: 1 } },
          { from: 10, to: null, stats: { fire: 1, torpedo: 3, evasion: 1 } },
        ] },
        stack: 'perEquip', cap: 2, layer: '前两件',
      } },
      { via: '陽炎改二・不知火改二・黒潮改二・親潮改二・早潮改二・丹陽・雪風改二・天津風改二・秋雲改二', rule: {
        row: 12, who: { forms: [566, 567, 568, 670, 915, 651, 656, 951, 648] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 6, stats: { torpedo: 1 } },
          { from: 7, to: 7, stats: { torpedo: 1, accuracy: 1 } },
          { from: 8, to: 8, stats: { torpedo: 2, accuracy: 1 } },
          { from: 9, to: 9, stats: { torpedo: 2, armor: 1, accuracy: 1 } },
          { from: 10, to: null, stats: { torpedo: 2, armor: 1, accuracy: 2 } },
        ] },
        stack: 'perEquip',
      } },
      { via: '白露改二・時雨改二・村雨改二・夕立改二・春雨改二・海風改二・山風改二・山風改二丁・江風改二・朝潮改二・朝潮改二丁・大潮改二・満潮改二・荒潮改二・霰改二・霞改二・霞改二乙・夕雲改二・巻雲改二・風雲改二・長波改二・高波改二・高波改二偵・玉波改二・涼波改二・涼波改二補・藤波改二・早波改二・浜波改二・沖波改二・朝霜改二・朝霜改二補・早霜改二・清霜改二・清霜改二丁', rule: {
        row: 13, who: { forms: [497, 145, 498, 144, 975, 587, 588, 667, 469, 463, 468, 199, 489, 490, 198, 464, 470, 542, 563, 564, 543, 649, 752, 1033, 1034, 745, 981, 982, 983, 569, 578, 744, 956, 955, 960] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 9, stats: { torpedo: 2, evasion: 1 } },
          { from: 10, to: null, stats: { fire: 1, torpedo: 2, evasion: 1 } },
        ] },
        stack: 'perEquip', cap: 2, layer: '前两件',
      } },
      { via: '白露改二・時雨改二・村雨改二・夕立改二・春雨改二・海風改二・山風改二・山風改二丁・江風改二・朝潮改二・朝潮改二丁・大潮改二・満潮改二・荒潮改二・霰改二・霞改二・霞改二乙・夕雲改二・巻雲改二・風雲改二・長波改二・高波改二・高波改二偵・玉波改二・涼波改二・涼波改二補・藤波改二・早波改二・浜波改二・沖波改二・朝霜改二・朝霜改二補・早霜改二・清霜改二・清霜改二丁', rule: {
        row: 14, who: { forms: [497, 145, 498, 144, 975, 587, 588, 667, 469, 463, 468, 199, 489, 490, 198, 464, 470, 542, 563, 564, 543, 649, 752, 1033, 1034, 745, 981, 982, 983, 569, 578, 744, 956, 955, 960] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 6, stats: { torpedo: 1 } },
          { from: 7, to: 7, stats: { torpedo: 1, accuracy: 1 } },
          { from: 8, to: 8, stats: { torpedo: 2, accuracy: 1 } },
          { from: 9, to: 9, stats: { torpedo: 2, armor: 1, accuracy: 1 } },
          { from: 10, to: null, stats: { torpedo: 2, armor: 1, accuracy: 2 } },
        ] },
        stack: 'perEquip',
      } },
      { via: '萩風改偵', rule: {
        row: 15, who: { forms: [756] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 1, stats: { torpedo: 1 } },
          { from: 2, to: 3, stats: { torpedo: 1, evasion: 1 } },
          { from: 4, to: 6, stats: { torpedo: 1, accuracy: 1, evasion: 1 } },
          { from: 7, to: 7, stats: { torpedo: 1, accuracy: 2, evasion: 1 } },
          { from: 8, to: 8, stats: { torpedo: 2, accuracy: 2, evasion: 1 } },
          { from: 9, to: 9, stats: { torpedo: 2, armor: 1, accuracy: 2, evasion: 1 } },
          { from: 10, to: null, stats: { torpedo: 2, armor: 1, accuracy: 3, evasion: 1 } },
        ] },
        stack: 'perEquip',
      } },
      { via: '嵐改襲', rule: {
        row: 16, who: { forms: [755] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 1, stats: { torpedo: 2 } },
          { from: 2, to: 3, stats: { torpedo: 2, evasion: 1 } },
          { from: 4, to: 6, stats: { torpedo: 2, accuracy: 1, evasion: 1 } },
          { from: 7, to: 7, stats: { torpedo: 2, accuracy: 2, evasion: 1 } },
          { from: 8, to: 8, stats: { torpedo: 3, accuracy: 2, evasion: 1 } },
          { from: 9, to: 9, stats: { torpedo: 3, armor: 1, accuracy: 2, evasion: 1 } },
          { from: 10, to: null, stats: { torpedo: 3, armor: 1, accuracy: 3, evasion: 1 } },
        ] },
        stack: 'perEquip',
      } },
      { via: '吹雪改三', rule: {
        row: 17, who: { forms: [1035] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 6, stats: { torpedo: 2, accuracy: 1, evasion: 1 } },
          { from: 7, to: 7, stats: { torpedo: 2, accuracy: 2, evasion: 1 } },
          { from: 8, to: 8, stats: { torpedo: 3, accuracy: 2, evasion: 1 } },
          { from: 9, to: 9, stats: { torpedo: 3, armor: 1, accuracy: 2, evasion: 1 } },
          { from: 10, to: null, stats: { torpedo: 3, armor: 1, accuracy: 3, evasion: 1 } },
        ] },
        stack: 'perEquip',
      } },
      { via: '日駆逐艦', rule: {
        row: 18, who: { nations: [1], types: [2] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 6, stats: { torpedo: 1 } },
          { from: 7, to: 7, stats: { torpedo: 1, accuracy: 1 } },
          { from: 8, to: 8, stats: { torpedo: 2, accuracy: 1 } },
          { from: 9, to: 9, stats: { torpedo: 2, armor: 1, accuracy: 1 } },
          { from: 10, to: null, stats: { torpedo: 2, armor: 1, accuracy: 2 } },
        ] },
        stack: 'perEquip',
      } },
      { via: '能代改二・矢矧改二・矢矧改二乙', rule: {
        row: 19, who: { forms: [662, 663, 668] },
        gain: { kind: 'flat', flat: { torpedo: 2 } },
        stack: 'perEquip',
      } },
    ],
    deferred: [
      '与水上電探 → 日駆逐等 雷装+1 命中+2；能代改二・矢矧改二・矢矧改二乙 雷装+3 回避+2（只算一次）',
    ],
  },
  {
    equipId: 578,
    equipName: 'SB2U-2',
    type2: 7,
    source: 'SB2U-2/Bonuses',
    sourceUpdatedAt: '2026-09-11',
    rules: [
      { via: '全艦 · 改修加成，与其余各行相加', rule: {
        row: 1, who: { all: true },
        gain: { kind: 'byStar', steps: [
          { from: 7, to: 7, stats: { accuracy: 1 } },
          { from: 8, to: 8, stats: { aa: 1, accuracy: 1 } },
          { from: 9, to: 9, stats: { aa: 1, accuracy: 1, evasion: 1 } },
          { from: 10, to: null, stats: { fire: 1, aa: 1, accuracy: 1, evasion: 1 } },
        ] },
        stack: 'perEquip', layer: '改修',
      } },
      { via: 'Lexington・Lexington改・Ranger・Ranger改', rule: {
        row: 2, who: { forms: [966, 735, 931, 723] },
        gain: { kind: 'flat', flat: { fire: 2, los: 2, accuracy: 1, evasion: 1 } },
        stack: 'perEquip',
      } },
      { via: 'Saratoga・Saratoga改・Saratoga Mk.II・Saratoga Mk.II Mod.2', rule: {
        row: 3, who: { forms: [433, 438, 545, 550] },
        gain: { kind: 'flat', flat: { fire: 1, los: 2, accuracy: 1, evasion: 1 } },
        stack: 'perEquip',
      } },
      { via: 'アメリカ艦', rule: {
        row: 4, who: { nations: [4] },
        gain: { kind: 'flat', flat: { fire: 1, los: 1 } },
        stack: 'perEquip',
      } },
      { via: 'イギリス艦', rule: {
        row: 5, who: { nations: [5] },
        gain: { kind: 'flat', flat: { los: 1 } },
        stack: 'perEquip',
      } },
    ],
  },
  {
    equipId: 579,
    equipName: '13.8cm単装砲 Modèle 1927',
    type2: 1,
    source: '13.8cm Single Gun Mount Modèle 1927/Bonuses',
    sourceUpdatedAt: '2026-11-11',
    rules: [
      { via: 'Vautour級', rule: {
        row: 1, who: { classes: [139] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 3, stats: { fire: 2, accuracy: 1, evasion: 2 } },
          { from: 4, to: 5, stats: { fire: 3, accuracy: 1, evasion: 2 } },
          { from: 6, to: null, stats: { fire: 4, accuracy: 1, evasion: 2 } },
        ] },
        stack: 'perEquip',
      } },
      { via: 'Gloire級・Mogador級', rule: {
        row: 2, who: { classes: [128, 129] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 3, stats: { fire: 1, accuracy: 1, evasion: 2 } },
          { from: 4, to: 5, stats: { fire: 2, accuracy: 1, evasion: 2 } },
          { from: 6, to: null, stats: { fire: 3, accuracy: 1, evasion: 2 } },
        ] },
        stack: 'perEquip',
      } },
      { via: 'Commandant Teste・Commandant Teste改', rule: {
        row: 3, who: { forms: [491, 372] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 3, stats: { fire: 1, accuracy: 1, evasion: 2 } },
          { from: 4, to: 5, stats: { fire: 2, accuracy: 1, evasion: 2 } },
          { from: 6, to: null, stats: { fire: 3, accuracy: 1, evasion: 2 } },
        ] },
        stack: 'perEquip',
      } },
      { via: 'フランス艦', rule: {
        row: 4, who: { nations: [6] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 3, stats: { fire: 1, evasion: 1 } },
          { from: 4, to: 5, stats: { fire: 2, evasion: 1 } },
          { from: 6, to: null, stats: { fire: 3, evasion: 1 } },
        ] },
        stack: 'perEquip',
      } },
      { via: '上記以外の艦', rule: {
        row: 5, who: { all: true }, not: { nations: [6] },
        gain: { kind: 'byStar', steps: [
          { from: 6, to: null, stats: { fire: 1 } },
        ] },
        stack: 'perEquip',
      } },
      { via: '全艦 · 装两件时另加（各家写法不一：英文页说全舰，日文表只列法国舰；取全舰、只加一次）', rule: {
        row: 6, who: { all: true },
        gain: { kind: 'byCount', counts: [{ count: 2, stats: { fire: 1 } }] },
        stack: 'table', layer: '两件',
      } },
    ],
    deferred: [
      '与水上電探、与 55cm三連装魚雷 Modèle 1924 的搭配（法国舰）',
    ],
  },
  {
    equipId: 580,
    equipName: '55cm三連装魚雷 Modèle 1924',
    type2: 5,
    source: '55cm Triple Torpedo Mount Modèle 1924/Bonuses',
    sourceUpdatedAt: '2026-11-11',
    rules: [
      { via: 'Vautour級', rule: {
        row: 1, who: { classes: [139] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 6, stats: { torpedo: 5, accuracy: 2, evasion: 2 } },
          { from: 7, to: 7, stats: { torpedo: 6, accuracy: 2, evasion: 2 } },
          { from: 8, to: 8, stats: { torpedo: 6, accuracy: 2, evasion: 3 } },
          { from: 9, to: 9, stats: { torpedo: 7, accuracy: 2, evasion: 3 } },
          { from: 10, to: null, stats: { torpedo: 7, accuracy: 3, evasion: 3 } },
        ] },
        stack: 'perEquip',
      } },
      { via: 'Gloire級', rule: {
        row: 2, who: { classes: [128] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 6, stats: { torpedo: 4, accuracy: 2, evasion: 2 } },
          { from: 7, to: 7, stats: { torpedo: 5, accuracy: 2, evasion: 2 } },
          { from: 8, to: 8, stats: { torpedo: 5, accuracy: 2, evasion: 3 } },
          { from: 9, to: 9, stats: { torpedo: 6, accuracy: 2, evasion: 3 } },
          { from: 10, to: null, stats: { torpedo: 6, accuracy: 3, evasion: 3 } },
        ] },
        stack: 'perEquip',
      } },
      { via: 'Algérie・Algérie改', rule: {
        row: 3, who: { forms: [1051, 1056] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 6, stats: { torpedo: 4, accuracy: 2, evasion: 2 } },
          { from: 7, to: 7, stats: { torpedo: 5, accuracy: 2, evasion: 2 } },
          { from: 8, to: 8, stats: { torpedo: 5, accuracy: 2, evasion: 3 } },
          { from: 9, to: 9, stats: { torpedo: 6, accuracy: 2, evasion: 3 } },
          { from: 10, to: null, stats: { torpedo: 6, accuracy: 3, evasion: 3 } },
        ] },
        stack: 'perEquip',
      } },
      { via: 'Mogador級', rule: {
        row: 4, who: { classes: [129] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 6, stats: { torpedo: 3, accuracy: 2, evasion: 2 } },
          { from: 7, to: 7, stats: { torpedo: 4, accuracy: 2, evasion: 2 } },
          { from: 8, to: 8, stats: { torpedo: 4, accuracy: 2, evasion: 3 } },
          { from: 9, to: 9, stats: { torpedo: 5, accuracy: 2, evasion: 3 } },
          { from: 10, to: null, stats: { torpedo: 5, accuracy: 3, evasion: 3 } },
        ] },
        stack: 'perEquip',
      } },
      { via: 'フランス艦', rule: {
        row: 5, who: { nations: [6] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 6, stats: { torpedo: 2, accuracy: 1 } },
          { from: 7, to: 7, stats: { torpedo: 3, accuracy: 1 } },
          { from: 8, to: 8, stats: { torpedo: 3, accuracy: 1, evasion: 1 } },
          { from: 9, to: 9, stats: { torpedo: 4, accuracy: 1, evasion: 1 } },
          { from: 10, to: null, stats: { torpedo: 4, accuracy: 2, evasion: 1 } },
        ] },
        stack: 'perEquip',
      } },
    ],
    deferred: [
      '与水上電探、与 13.8cm単装砲 Modèle 1927 的搭配（Vautour級・Gloire級・Mogador級 等）',
    ],
  },
  {
    equipId: 581,
    equipName: '55cm複合配置五連装魚雷 Modèle 1932',
    type2: 5,
    source: '55cm Composite Arrangement Quintuple Torpedo Mount Modèle 1932/Bonuses',
    sourceUpdatedAt: '2026-07-22',
    rules: [
      { via: '全艦 · 改修加成，与其余各行相加', rule: {
        row: 1, who: { all: true },
        gain: { kind: 'byStar', steps: [
          { from: 2, to: null, stats: { torpedo: 1 } },
        ] },
        stack: 'perEquip', layer: '改修',
      } },
      { via: 'Mogador級', rule: {
        row: 2, who: { classes: [129] },
        gain: { kind: 'flat', flat: { torpedo: 6, accuracy: 2, evasion: 1 } },
        stack: 'perEquip',
      } },
      { via: 'Gloire級', rule: {
        row: 3, who: { classes: [128] },
        gain: { kind: 'flat', flat: { torpedo: 5, accuracy: 2, evasion: 1 } },
        stack: 'perEquip',
      } },
      { via: 'Algérie・Algérie改', rule: {
        row: 4, who: { forms: [1051, 1056] },
        gain: { kind: 'flat', flat: { torpedo: 5, accuracy: 2, evasion: 1 } },
        stack: 'perEquip',
      } },
      { via: 'Vautour級', rule: {
        row: 5, who: { classes: [139] },
        gain: { kind: 'flat', flat: { torpedo: 4, accuracy: 2, evasion: 1 } },
        stack: 'perEquip',
      } },
      { via: 'フランス艦', rule: {
        row: 6, who: { nations: [6] },
        gain: { kind: 'flat', flat: { torpedo: 2, accuracy: 1 } },
        stack: 'perEquip',
      } },
    ],
    deferred: [
      '与水上電探 → Mogador級・Gloire級・Algérie・Vautour級 雷装+1 命中+1',
    ],
  },
  {
    equipId: 582,
    equipName: '20.3cm/50 連装砲 Modèle 1931',
    type2: 2,
    source: '20.3cm/50 Twin Gun Mount Modèle 1931/Bonuses',
    sourceUpdatedAt: '2026-07-20',
    rules: [
      { via: 'Algérie改', rule: {
        row: 1, who: { forms: [1056] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 0, stats: { fire: 2, accuracy: 2 } },
          { from: 1, to: null, stats: { fire: 3, accuracy: 2 } },
        ] },
        stack: 'perEquip',
      } },
      { via: 'Algérie', rule: {
        row: 2, who: { forms: [1051] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 0, stats: { fire: 2, accuracy: 2 } },
          { from: 1, to: null, stats: { fire: 3, accuracy: 2 } },
        ] },
        stack: 'perEquip',
      } },
      { via: 'Zara級', rule: {
        row: 3, who: { classes: [64] },
        gain: { kind: 'flat', flat: { fire: 1, accuracy: 1 } },
        stack: 'perEquip',
      } },
      { via: 'Commandant Teste・Commandant Teste改', rule: {
        row: 4, who: { forms: [491, 372] },
        gain: { kind: 'flat', flat: { fire: 1, accuracy: 1 } },
        stack: 'perEquip',
      } },
    ],
    deferred: [
      '与水上電探 → Algérie改 火力+1 命中+2',
    ],
  },
  {
    equipId: 583,
    equipName: '20.3cm/50 連装砲改(SHS改良弾)',
    type2: 2,
    source: '20.3cm/50 Twin Gun Mount Kai (SHS Improved Shells)/Bonuses',
    sourceUpdatedAt: '2026-07-20',
    rules: [
      { via: 'Algérie改', rule: {
        row: 1, who: { forms: [1056] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 0, stats: { fire: 3, accuracy: 3 } },
          { from: 1, to: 2, stats: { fire: 4, accuracy: 4 } },
          { from: 3, to: null, stats: { fire: 6, accuracy: 4 } },
        ] },
        stack: 'perEquip',
      } },
      { via: 'Algérie', rule: {
        row: 2, who: { forms: [1051] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 0, stats: { fire: 2, accuracy: 2 } },
          { from: 1, to: 2, stats: { fire: 3, accuracy: 3 } },
          { from: 3, to: null, stats: { fire: 5, accuracy: 3 } },
        ] },
        stack: 'perEquip',
      } },
      { via: 'Zara級', rule: {
        row: 3, who: { classes: [64] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 0, stats: { fire: 1, accuracy: 1 } },
          { from: 1, to: 2, stats: { fire: 1, accuracy: 2 } },
          { from: 3, to: null, stats: { fire: 2, accuracy: 2 } },
        ] },
        stack: 'perEquip',
      } },
      { via: 'Commandant Teste・Commandant Teste改', rule: {
        row: 4, who: { forms: [491, 372] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 0, stats: { fire: 1, accuracy: 1 } },
          { from: 1, to: 2, stats: { fire: 1, accuracy: 2 } },
          { from: 3, to: null, stats: { fire: 2, accuracy: 2 } },
        ] },
        stack: 'perEquip',
      } },
      { via: '上記以外の艦', rule: {
        row: 5, who: { all: true },
        gain: { kind: 'byStar', steps: [
          { from: 1, to: 2, stats: { accuracy: 1 } },
          { from: 3, to: null, stats: { fire: 1, accuracy: 1 } },
        ] },
        stack: 'perEquip',
      } },
    ],
    deferred: [
      '与水上電探 → Algérie改 火力+1 命中+2',
    ],
  },
  {
    equipId: 584,
    equipName: 'Bofors 12cm単装両用砲',
    type2: 1,
    source: 'Bofors 12cm Single Dual-purpose Gun Mount/Bonuses',
    sourceUpdatedAt: '2026-10-14',
    rules: [
      { via: 'Visby級', rule: {
        row: 1, who: { classes: [140] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 1, stats: { fire: 2, accuracy: 1, evasion: 2 } },
          { from: 2, to: 3, stats: { fire: 3, accuracy: 1, evasion: 2 } },
          { from: 4, to: 5, stats: { fire: 3, accuracy: 2, evasion: 2 } },
          { from: 6, to: 6, stats: { fire: 3, asw: 1, accuracy: 2, evasion: 2 } },
          { from: 7, to: 7, stats: { fire: 3, asw: 1, accuracy: 2, evasion: 3 } },
          { from: 8, to: 8, stats: { fire: 3, asw: 1, accuracy: 2, evasion: 4 } },
          { from: 9, to: 9, stats: { fire: 3, asw: 2, accuracy: 2, evasion: 4 } },
          { from: 10, to: null, stats: { fire: 4, asw: 2, accuracy: 2, evasion: 4 } },
        ] },
        stack: 'perEquip',
      } },
      { via: 'スウェーデン艦', rule: {
        row: 2, who: { nations: [10] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 1, stats: { fire: 1, accuracy: 1, evasion: 1 } },
          { from: 2, to: 3, stats: { fire: 2, accuracy: 1, evasion: 1 } },
          { from: 4, to: 5, stats: { fire: 2, accuracy: 2, evasion: 1 } },
          { from: 6, to: 6, stats: { fire: 2, asw: 1, accuracy: 2, evasion: 1 } },
          { from: 7, to: 7, stats: { fire: 2, asw: 1, accuracy: 2, evasion: 2 } },
          { from: 8, to: 8, stats: { fire: 2, asw: 1, accuracy: 2, evasion: 3 } },
          { from: 9, to: 9, stats: { fire: 2, asw: 2, accuracy: 2, evasion: 3 } },
          { from: 10, to: null, stats: { fire: 3, asw: 2, accuracy: 2, evasion: 3 } },
        ] },
        stack: 'perEquip',
      } },
      { via: '上記以外の艦', rule: {
        row: 3, who: { all: true }, not: { nations: [10] },
        gain: { kind: 'byStar', steps: [
          { from: 2, to: 3, stats: { fire: 1 } },
          { from: 4, to: 5, stats: { fire: 1, accuracy: 1 } },
          { from: 6, to: 7, stats: { fire: 1, asw: 1, accuracy: 1 } },
          { from: 8, to: 9, stats: { fire: 1, asw: 1, accuracy: 1, evasion: 1 } },
          { from: 10, to: null, stats: { fire: 2, asw: 1, accuracy: 1, evasion: 1 } },
        ] },
        stack: 'perEquip',
      } },
    ],
    deferred: [
      '与水上電探 → Visby 火力+1 命中+2',
    ],
  },
  {
    equipId: 585,
    equipName: 'PL101(偵察)',
    type2: 9,
    source: 'PL 101 (Reconnaissance)/Bonuses',
    sourceUpdatedAt: '2026-09-11',
    rules: [
      { via: 'Béarn改・Béarn amélioration', rule: {
        row: 1, who: { forms: [1060, 1061] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 5, stats: { fire: 4, aa: 1, los: 3, accuracy: 5, evasion: 2 } },
          { from: 6, to: 7, stats: { fire: 5, aa: 1, los: 4, accuracy: 6, evasion: 3 } },
          { from: 8, to: 9, stats: { fire: 5, aa: 1, los: 5, accuracy: 6, evasion: 3 } },
          { from: 10, to: null, stats: { fire: 5, aa: 1, los: 5, accuracy: 7, evasion: 3 } },
        ] },
        stack: 'perEquip',
      } },
      { via: 'フランス艦', rule: {
        row: 2, who: { nations: [6] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 5, stats: { fire: 2, aa: 1, los: 3, accuracy: 2, evasion: 1 } },
          { from: 6, to: 7, stats: { fire: 3, aa: 1, los: 4, accuracy: 3, evasion: 2 } },
          { from: 8, to: 9, stats: { fire: 3, aa: 1, los: 5, accuracy: 3, evasion: 2 } },
          { from: 10, to: null, stats: { fire: 3, aa: 1, los: 5, accuracy: 4, evasion: 2 } },
        ] },
        stack: 'perEquip',
      } },
      { via: '鳳翔・鳳翔改・鳳翔改二・鳳翔改二戦', rule: {
        row: 3, who: { forms: [89, 285, 894, 899] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 5, stats: { fire: 2, aa: 1, los: 3, accuracy: 2, evasion: 1 } },
          { from: 6, to: 7, stats: { fire: 3, aa: 1, los: 4, accuracy: 3, evasion: 2 } },
          { from: 8, to: 9, stats: { fire: 3, aa: 1, los: 5, accuracy: 3, evasion: 2 } },
          { from: 10, to: null, stats: { fire: 3, aa: 1, los: 5, accuracy: 4, evasion: 2 } },
        ] },
        stack: 'perEquip',
      } },
      { via: '上記以外の艦', rule: {
        row: 4, who: { all: true }, not: { nations: [6] },
        gain: { kind: 'byStar', steps: [
          { from: 6, to: null, stats: { fire: 1, los: 1, accuracy: 1, evasion: 1 } },
        ] },
        stack: 'perEquip',
      } },
      { via: '空母・伊勢型改二 · 艦上偵察機通用的改修加成，只算一次，与其余各行相加', rule: {
        row: 5, who: { forms: [553, 554], types: [7, 11, 18] },
        gain: { kind: 'byStar', steps: [
          { from: 2, to: 3, stats: { los: 1 } },
          { from: 4, to: 5, stats: { fire: 1, los: 1 } },
          { from: 6, to: 9, stats: { fire: 1, los: 2 } },
          { from: 10, to: null, stats: { fire: 2, los: 3 } },
        ] },
        stack: 'once', layer: '改修',
      } },
    ],
    deferred: [
      '与 PL101(爆装) → Béarn改・Béarn amélioration',
    ],
  },
  {
    equipId: 586,
    equipName: 'PL101(爆装)',
    type2: 7,
    source: 'PL 101 (Bomb-carrying)/Bonuses',
    sourceUpdatedAt: '2026-09-11',
    rules: [
      { via: 'Béarn改・Béarn amélioration', rule: {
        row: 1, who: { forms: [1060, 1061] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 5, stats: { fire: 2, aa: 1, accuracy: 2, evasion: 2 } },
          { from: 6, to: 6, stats: { fire: 3, aa: 2, accuracy: 3, evasion: 3 } },
          { from: 7, to: 7, stats: { fire: 4, aa: 2, accuracy: 3, evasion: 3 } },
          { from: 8, to: 8, stats: { fire: 4, aa: 2, los: 1, accuracy: 3, evasion: 3 } },
          { from: 9, to: 9, stats: { fire: 4, aa: 3, los: 1, accuracy: 3, evasion: 3 } },
          { from: 10, to: null, stats: { fire: 4, aa: 3, los: 1, accuracy: 4, evasion: 3 } },
        ] },
        stack: 'perEquip',
      } },
      { via: 'フランス艦', rule: {
        row: 2, who: { nations: [6] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 5, stats: { fire: 1, aa: 1, accuracy: 1, evasion: 1 } },
          { from: 6, to: 6, stats: { fire: 2, aa: 2, accuracy: 2, evasion: 2 } },
          { from: 7, to: 7, stats: { fire: 3, aa: 2, accuracy: 2, evasion: 2 } },
          { from: 8, to: 8, stats: { fire: 3, aa: 2, los: 1, accuracy: 2, evasion: 2 } },
          { from: 9, to: 9, stats: { fire: 3, aa: 3, los: 1, accuracy: 2, evasion: 2 } },
          { from: 10, to: null, stats: { fire: 3, aa: 3, los: 1, accuracy: 3, evasion: 2 } },
        ] },
        stack: 'perEquip',
      } },
      { via: '鳳翔・鳳翔改・鳳翔改二・鳳翔改二戦', rule: {
        row: 3, who: { forms: [89, 285, 894, 899] },
        gain: { kind: 'byStar', steps: [
          { from: 0, to: 5, stats: { fire: 1, aa: 1, accuracy: 1, evasion: 1 } },
          { from: 6, to: 6, stats: { fire: 2, aa: 2, accuracy: 2, evasion: 2 } },
          { from: 7, to: 7, stats: { fire: 3, aa: 2, accuracy: 2, evasion: 2 } },
          { from: 8, to: 8, stats: { fire: 3, aa: 2, los: 1, accuracy: 2, evasion: 2 } },
          { from: 9, to: 9, stats: { fire: 3, aa: 3, los: 1, accuracy: 2, evasion: 2 } },
          { from: 10, to: null, stats: { fire: 3, aa: 3, los: 1, accuracy: 3, evasion: 2 } },
        ] },
        stack: 'perEquip',
      } },
      { via: '上記以外の艦', rule: {
        row: 4, who: { all: true }, not: { nations: [6] },
        gain: { kind: 'byStar', steps: [
          { from: 6, to: null, stats: { fire: 1, aa: 1, accuracy: 1, evasion: 1 } },
        ] },
        stack: 'perEquip',
      } },
    ],
    deferred: [
      '与 PL101(偵察) → Béarn改・Béarn amélioration 火力+3 命中+2',
    ],
  },
  {
    equipId: 587,
    equipName: 'V-156F(SB2U輸出型)',
    type2: 7,
    source: 'V-156F (SB2U Export Model)/Bonuses',
    sourceUpdatedAt: '2026-09-11',
    rules: [
      { via: '全艦 · 改修加成，与其余各行相加', rule: {
        row: 1, who: { all: true },
        gain: { kind: 'byStar', steps: [
          { from: 4, to: null, stats: { fire: 3, accuracy: 2, evasion: 1 } },
        ] },
        stack: 'perEquip', layer: '改修',
      } },
      { via: 'Béarn改・Béarn amélioration', rule: {
        row: 2, who: { forms: [1060, 1061] },
        gain: { kind: 'flat', flat: { fire: 5, aa: 1, accuracy: 4, evasion: 2 } },
        stack: 'perEquip',
      } },
      { via: 'フランス艦', rule: {
        row: 3, who: { nations: [6] },
        gain: { kind: 'flat', flat: { fire: 1, aa: 1, accuracy: 1, evasion: 1 } },
        stack: 'perEquip',
      } },
      { via: '鳳翔・鳳翔改・鳳翔改二・鳳翔改二戦', rule: {
        row: 4, who: { forms: [89, 285, 894, 899] },
        gain: { kind: 'flat', flat: { fire: 1, aa: 1, accuracy: 1, evasion: 1 } },
        stack: 'perEquip',
      } },
    ],
  },
  {
    equipId: 588,
    equipName: 'G-36A(F4F輸出型)',
    type2: 6,
    source: 'G-36A (F4F Export Model)/Bonuses',
    sourceUpdatedAt: '2026-09-11',
    rules: [
      { via: '全艦 · 改修加成，与其余各行相加', rule: {
        row: 1, who: { all: true },
        gain: { kind: 'byStar', steps: [
          { from: 5, to: null, stats: { aa: 3, accuracy: 1, evasion: 2 } },
        ] },
        stack: 'perEquip', layer: '改修',
      } },
      { via: 'Béarn改・Béarn amélioration', rule: {
        row: 2, who: { forms: [1060, 1061] },
        gain: { kind: 'flat', flat: { fire: 2, aa: 1, accuracy: 4, evasion: 5 } },
        stack: 'perEquip',
      } },
      { via: 'イギリス艦', rule: {
        row: 3, who: { nations: [5] },
        gain: { kind: 'flat', flat: { fire: 1, aa: 2, accuracy: 1, evasion: 1 } },
        stack: 'perEquip',
      } },
      { via: '鳳翔・鳳翔改・鳳翔改二・鳳翔改二戦', rule: {
        row: 4, who: { forms: [89, 285, 894, 899] },
        gain: { kind: 'flat', flat: { fire: 1, aa: 1, accuracy: 1, evasion: 1 } },
        stack: 'perEquip',
      } },
    ],
  },
  {
    equipId: 589,
    equipName: 'XF6F-6',
    type2: 6,
    source: 'XF6F-6/Bonuses',
    sourceUpdatedAt: '2026-10-31',
    rules: [
      { via: 'Saratoga級・Hornet級・Intrepid級・Langley級・Gambier Bay級', rule: {
        row: 1, who: { classes: [69, 105, 84, 116, 83] },
        gain: { kind: 'byStar', steps: [
          { from: 1, to: 1, stats: { evasion: 1 } },
          { from: 2, to: 2, stats: { aa: 1, evasion: 1 } },
          { from: 3, to: 3, stats: { fire: 1, aa: 1, evasion: 1 } },
          { from: 4, to: null, stats: { fire: 1, aa: 1, accuracy: 1, evasion: 1 } },
        ] },
        stack: 'perEquip',
      } },
      { via: 'Ranger・Ranger改', rule: {
        row: 2, who: { forms: [931, 723] },
        gain: { kind: 'byStar', steps: [
          { from: 1, to: 1, stats: { evasion: 1 } },
          { from: 2, to: 2, stats: { aa: 1, evasion: 1 } },
          { from: 3, to: 3, stats: { fire: 1, aa: 1, evasion: 1 } },
          { from: 4, to: null, stats: { fire: 1, aa: 1, accuracy: 1, evasion: 1 } },
        ] },
        stack: 'perEquip',
      } },
    ],
  },
])

/**
 * 把自补层叠到刚加载的包上。**只加包里根本没有的那几件**，已有的一格不碰。
 *
 * 包里已经有这个 id = 上游开始收录这件装备，本条**立即作废并召回复审**（`onRecall`）。
 * 不静默叠加（会与上游行相加、凭空翻倍），也不静默丢弃（这一层会无声消失）。
 *
 * 返回打上补丁的**新** data（原对象不动，纯函数好测）。
 */
export const applyFitBonusSupplement = (
  data: FitBonusData,
  onRecall?: (entry: FitBonusSupplementEntry, detail: string) => void,
): { data: FitBonusData; applied: number } => {
  const equips: Record<string, FitEquipEntry> = { ...data.equips }
  let applied = 0
  for (const entry of FIT_BONUS_SUPPLEMENT) {
    if (equips[`${entry.equipId}`]) {
      onRecall?.(entry, '上游已经收录这件装备，自补条目作废，请人工比对后删除或改写')
      continue
    }
    equips[`${entry.equipId}`] = {
      id: entry.equipId,
      nameJa: entry.equipName,
      nameZh: entry.equipName,
      rules: entry.rules.map((one) => ({ ...one.rule })),
    }
    applied += 1
  }
  return { data: { ...data, equips }, applied }
}
