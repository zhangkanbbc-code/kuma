// 装备加成资料（随包的 kcwiki-fit-bonus）的取用口。
//
// 图鉴的预期值与沙盘换装备用的是同一份：同一趟修正、同一趟自补、同一个类目判定器。
// 各加载一份的话，修正台账改一条就要记得两边都改，漏了也不会报错。
import { mg, queryLode } from './kernel'
import { applyFitBonusCorrections } from '../shared/fit-bonus-corrections'
import { applyFitBonusSupplement } from '../shared/fit-bonus-supplement'
import { shipNationalityIdFromSortId } from '../shared/ship-nationality'

import type { LodeMeta } from './kernel'
import type { FitBonusData, FitGroupResolver, FitShipView } from '../shared/fit-bonus'

export interface FitPack {
  meta: LodeMeta
  data: FitBonusData
}

let pack: FitPack | null = null
let ready: Promise<FitPack | null> | null = null

/** 已经读到的那一份；还没读或读不到时为 null。 */
export const fitPack = (): FitPack | null => pack

/** 按需读一次，同时来问的共用一趟。读取报错就放开，下一个来要的人重新读。 */
export const ensureFitPack = (): Promise<FitPack | null> => {
  ready ??= queryLode('kcwiki-fit-bonus')
    .then((lode) => {
      if (!lode?.data) return null
      const corrected = applyFitBonusCorrections(
        lode.data as FitBonusData,
        (correction, reason, detail) => {
          console.warn(
            `[kuma] 装备加成修正作废：${correction.equipId} ${correction.equipName}（${reason}）${detail}`,
          )
        },
      ).data
      const data = applyFitBonusSupplement(corrected, (entry, detail) => {
        console.warn(`[kuma] 装备加成自补条目召回复审：${entry.equipId} ${entry.equipName} ${detail}`)
      }).data
      pack = { meta: lode.meta, data }
      return pack
    })
    .catch((error) => {
      console.warn('[kuma] 装备加成资料读不到，沙盘换装备只按装备原始值算', error)
      ready = null
      return null
    })
  return ready
}

/** 电探的 api_type[2]（与装备图鉴的「电探」chip 同一份口径）。 */
const FIT_RADAR_TYPE2 = new Set([12, 13, 93])
/** 対空機銃 */
const FIT_AA_GUN_TYPE2 = 21

/**
 * 类目条件（对水面电探 / 对空电探这类）的判定器。
 *
 * **只有确定时才回 yes/no。**「索敌到几算对水面电探」上游那张表没写，包里也故意
 * 没展开成 id 列表——所以能判死的只有否定那一半：舰上一件电探都没有时铁定不满足。
 * 装了电探就是 unknown，那一行落进「条件待定」不计入预期合计，差额交给面板实测说话。
 * 对空机铳是干净的装备类别，两边都判得出来。
 */
export const fitGroupState: FitGroupResolver = (group, pool) => {
  if (group === 'aa-gun') {
    return pool.some((item) => item.type2 === FIT_AA_GUN_TYPE2) ? 'yes' : 'no'
  }
  if (!pool.some((item) => item.type2 != null && FIT_RADAR_TYPE2.has(item.type2))) return 'no'
  return 'unknown'
}

/**
 * 同一个判定器，但电探那两类给出答案，供沙盘用。
 *
 * 图鉴旁边就摆着面板实测，说不准时留给实测；沙盘的搭配游戏里不存在，没有实测可等。
 * 留成待定的话，换上或拿掉一件电探，主炮、鱼雷那份协同加成就一直错着。
 * 口径沿用仓里已有的：对水面电探 = 索敌 5 以上（special-proc-rate），
 * 对空电探 = 带对空值（ship-special-attack）。「高精度」那一类没有出处，仍留待定。
 */
export const fitGroupEstimate: FitGroupResolver = (group, pool) => {
  const state = fitGroupState(group, pool)
  if (state !== 'unknown') return state
  const radars = pool
    .filter((item) => item.type2 != null && FIT_RADAR_TYPE2.has(item.type2))
    .map((item) => mg.master.slotitems[item.mstId])
  if (group === 'radar-surface') return radars.some((radar) => radar?.saku >= 5) ? 'yes' : 'no'
  if (group === 'radar-aa') return radars.some((radar) => radar?.tyku > 0) ? 'yes' : 'no'
  return 'unknown'
}

export const fitShipViewOf = (mstId: number): FitShipView | null => {
  const master = mg.master.ships[mstId]
  return master
    ? {
        formId: mstId,
        ctype: master.ctype,
        stype: master.stype,
        // 国籍走号段（与图鉴筛选、任务条件同一份判据）；判不出就是 0，
        // 带国籍的条件一律不命中
        nationality: shipNationalityIdFromSortId(master.sortId),
      }
    : null
}
