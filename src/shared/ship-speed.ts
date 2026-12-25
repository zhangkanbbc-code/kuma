// 舰娘航速：换了机関部強化装备（涡轮、锅炉）之后是哪一档。
//
// 平时**不走这里**：实例上的 api_soku 就是游戏按当前装备结算好的航速，直接用。
// 只有沙盘换过装备的舰（游戏里不存在这套搭配）才需要自己算。
//
// 出处：wikiwiki「速力」页「素の速力と装備による速力上昇の関係について」的组合表
//（2026-12-24 取，页面写明分类是玩家归纳的仮称），https://wikiwiki.jp/kancolle/速力
// 拿账本里的真实舰况逐条对过，见 test/ship-speed.test.mjs 头注。
//
// 分群看的是船体而不是装备，主数据里没有这一项，只能照表登记；
// 没登记的按该页的写法落到默认群：素の速力「高速」→ B2，「低速」→ B。

/** 5 低速 / 10 高速 / 15 高速+ / 20 最速，与 api_soku 同一套数 */
export type ShipSpeed = 5 | 10 | 15 | 20

export type ShipSpeedGroup =
  | 'fastA' | 'fastB1' | 'fastB2' | 'fastC'
  | 'slowA' | 'slowB' | 'slowBTurbine' | 'slowC' | 'slowD' | 'slowE'

export interface SpeedShip {
  mstId: number
  ctype: number
  stype: number
  /** 主数据的素の速力（api_mst_ship.api_soku），不是实例上的当前值 */
  baseSpeed: number
}

export interface SpeedEquip {
  mstId: number
  level: number
}

const TURBINE = 33 // 改良型艦本式タービン
const ENHANCED_BOILER = 34 // 強化型艦本式缶
const NEW_BOILER = 87 // 新型高温高圧缶

const FORM_GROUP: Readonly<Record<number, ShipSpeedGroup>> = {
  1031: 'fastA', // 飛龍改三
  1040: 'fastA', // 吹雪改三護(六式)
  951: 'fastA', // 天津風改二
  911: 'fastB1', // 大和改二
  753: 'fastB1', // 青葉改偵
  1071: 'fastB1', // 北上改三
  750: 'fastB1', // 由良改二偵
  751: 'fastB1', // 川内改二偵
  1035: 'fastB1', // 吹雪改三
  181: 'fastB1', // 天津風
  316: 'fastB1', // 天津風改
  752: 'fastB1', // 高波改二偵
  332: 'fastB2', // 葛城（同型的雲龍、天城在 B1，那一页没列她）
  430: 'fastB2', // 葛城改
  115: 'fastC', // 夕張
  293: 'fastC', // 夕張改
  920: 'fastC', // Samuel B.Roberts Mk.II
  541: 'slowA', // 長門改二
  573: 'slowA', // 陸奥改二
  561: 'slowBTurbine', // Samuel B.Roberts
  681: 'slowBTurbine', // Samuel B.Roberts改
  623: 'slowBTurbine', // 夕張改二特
  979: 'slowD', // 稲木改二
  894: 'slowE', // 鳳翔改二
  899: 'slowE', // 鳳翔改二戦
}

const FAST_CLASS_GROUP: Readonly<Record<number, ShipSpeedGroup>> = {
  33: 'fastA', // 翔鶴型
  43: 'fastA', // 大鳳型
  9: 'fastA', // 最上型（含轻空母、水母形态）
  31: 'fastA', // 利根型
  22: 'fastA', // 島風型
  81: 'fastA', // Ташкент級
  139: 'fastA', // Vautour
  140: 'fastA', // Visby
  17: 'fastB1', // 蒼龍型
  25: 'fastB1', // 飛龍型（改三另列）
  53: 'fastB1', // 雲龍型（葛城另列）
  6: 'fastB1', // 金剛型
  65: 'fastB1', // Iowa級
  138: 'fastB1', // Algérie
  41: 'fastB1', // 阿賀野型
  3: 'fastC', // 加賀型
}

const SLOW_CLASS_GROUP: Readonly<Record<number, ShipSpeedGroup>> = {
  37: 'slowA', // 大和型（改二是高速，另列）
  141: 'slowC', // Béarn
  45: 'slowC', // あきつ丸
  49: 'slowC', // 明石
  60: 'slowC', // 速吸
  109: 'slowD', // 潜高型（伊201、伊203）
}

const STYPE_SUBMARINE = 13
const STYPE_SUBMARINE_CARRIER = 14
const STYPE_SEAPLANE_TENDER = 16

export const shipSpeedGroupOf = (ship: SpeedShip): ShipSpeedGroup => {
  const form = FORM_GROUP[ship.mstId]
  if (form) return form
  if (ship.baseSpeed >= 10) {
    return FAST_CLASS_GROUP[ship.ctype] ?? (ship.stype === STYPE_SEAPLANE_TENDER ? 'fastC' : 'fastB2')
  }
  return SLOW_CLASS_GROUP[ship.ctype] ??
    (ship.stype === STYPE_SUBMARINE || ship.stype === STYPE_SUBMARINE_CARRIER ? 'slowC' : 'slowB')
}

/** 这套装备下的航速。没带涡轮、锅炉时就是素の速力。 */
export const shipSpeedOf = (ship: SpeedShip, equips: readonly SpeedEquip[]): number => {
  const base = ship.baseSpeed
  const count = (test: (equip: SpeedEquip) => boolean) => equips.filter(test).length
  const turbine = equips.some((equip) => equip.mstId === TURBINE)
  const newBoilers = count((equip) => equip.mstId === NEW_BOILER)
  const strongBoilers = count((equip) => equip.mstId === NEW_BOILER && equip.level >= 7)
  // 「強化缶の必要数は新型缶を用いてもよい」：凡是只数锅炉个数的门槛，两种一起数
  const boilers = newBoilers + count((equip) => equip.mstId === ENHANCED_BOILER)
  if (!turbine && !boilers) return base
  const group = shipSpeedGroupOf(ship)
  if (!turbine) {
    if (group === 'fastA') return strongBoilers >= 2 ? 20 : strongBoilers ? 15 : base
    if (group === 'slowD' || group === 'slowE') return newBoilers ? 10 : base
    return base
  }
  if (!boilers) return group === 'slowBTurbine' ? 10 : base
  switch (group) {
    case 'fastA':
      return newBoilers || boilers >= 2 ? 20 : 15
    case 'fastB1':
      return newBoilers && boilers >= 2 ? 20 : 15
    case 'fastB2':
      return newBoilers >= 2 || boilers >= 3 ? 20 : 15
    case 'fastC':
      return 15
    case 'slowA':
      if (newBoilers && (boilers >= 3 || strongBoilers >= 2)) return 20
      return strongBoilers || (newBoilers && boilers >= 2) ? 15 : 10
    case 'slowB':
    case 'slowBTurbine':
      return newBoilers >= 2 || boilers >= 3 ? 15 : 10
    case 'slowC':
      return 10
    case 'slowD':
      return newBoilers || boilers >= 3 ? 15 : 10
    case 'slowE':
      if (newBoilers && (newBoilers >= 2 || boilers >= 3)) return 20
      return newBoilers ? 15 : 10
  }
}
