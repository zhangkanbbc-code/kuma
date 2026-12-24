import type { BattleShipView } from './mg-types'
import { isTaihaHp } from './taiha-verdict'

// 胜利条件里会被两处各写一遍的判据。口径 wikiwiki「勝利条件」页的判定表。
//
// 收在这里的是「算出来的」那两条：A 胜的击沉数、单舰大破（其余条件都是零受损、
// 敌旗舰沉、战果比 2.5× 这类直接判断）。
// 回放侧（main/mg/battle.ts 的胜败预测）与显示侧（镝的胜负条件清单）此前
// 各自写了一份 `Math.floor(2 * n / 3)`，同一场仗的「预测 A」与「还差几艘到 A」
// 只要有一处改了口径就会自相矛盾。

/**
 * A 胜所需的击沉数：敌方**开战时存活**舰数的 2/3 向下取整。
 *
 * 注意这是「击沉数」的门槛，不含「我方无沉没」那一条——调用方另判。
 * 敌方只有一舰时 floor(2/3)=0，会把「一艘没沉」也算成达标；
 * 游戏里单舰编成没有 A 胜（打沉了就是 S），所以调用方要自己拦掉 n <= 1。
 */
export const requiredSunkForA = (enemyCount: number): number =>
  Math.floor((2 * enemyCount) / 3)

type Presence = Pick<BattleShipView, 'hpStart' | 'escaped'>

/** 我方开战时只有一舰在场就返回她；退避了的不算在场。 */
export const soloShipOf = <T extends Presence>(ships: readonly T[]): T | null => {
  const present = ships.filter((ship) => ship.hpStart > 0 && !ship.escaped)
  return present.length === 1 ? present[0] : null
}

/**
 * 单舰且战后大破。这时游戏不再看战果比：没全歼、没到 A、也没击沉敌旗舰，一律 D。
 *
 * 出处：ElectronicObserver kcmemo「戦闘勝利判定」的「味方艦船数 == 1 && 味方旗艦大破 → D」，
 * wikiwiki「勝利条件」页 2021-09-08 有实例（战果比 28% 对 7%，游戏给 D）。空袭战与雷达射击战不适用。
 */
export const soloShipDown = (
  ships: readonly (Presence & Pick<BattleShipView, 'hpEnd' | 'hpMax'>)[],
): boolean => {
  const solo = soloShipOf(ships)
  return solo !== null && isTaihaHp(solo.hpEnd, solo.hpMax)
}
