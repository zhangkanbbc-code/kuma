// 海域机关推进与海域推进：游戏在三类报文里各报一次。
//
// 字段语义按 ElectronicObserver 公开的字段表（Other/Information/apilist.txt）；poi 的 plugin-map-hp
// 用同一组字段弹「海域削弱」提示（维护者 2026-12-05：玩家要 kuma 也有 poi 那条提示）——
//   回港     api_port/port → api_event_object.api_m_flag2 = 1：「ギミック解除SE再生」，就是回母港那声开路音
//   战斗结算 battleresult → api_m2 = 1：ギミック解除フラグ（2019 夏活起有）
//   基地空袭 api_req_map/start、next → api_destruction_battle.api_m2 = 1：同上，空袭结算这一份
//   战斗结算 battleresult → api_m1：ギミック解除フラグ，「按进度不一定是 1」，平时不出现。
//     账本里它落在打掉血条、开出下一阶段的那一战（7-5：第一条破时 2、第二条破时 3；7-2 第一条破时 1），
//     所以值不是阶段序号，只当「有」用；字段表也说它可能是航路开放，所以叫「海域推进」不叫「血条」
//
// 只认这几个字段**等于约定值**才算：缺字段、0、字符串一律不算，宁可漏报不乱报。

export type MapEventKind = 'gimmick' | 'advance'
export type MapEventWhen = 'battleresult' | 'airRaid' | 'port'

export interface SortieMapEvent {
  kind: MapEventKind // gimmick＝机关推进（m2 / m_flag2）；advance＝海域推进（m1）
  when: MapEventWhen
  cell: number // 在哪一格；回港那条没有格子，-1
  battleNo: number // 本次出击第几战；空袭取当时已打的场数，回港那条没有场次，记 0
  ts: number
}

interface MapEventAt {
  cell: number
  battleNo: number
  ts: number
}

export const battleResultMapEvents = (body: unknown, at: MapEventAt): SortieMapEvent[] => {
  const data = (body ?? {}) as { api_m1?: unknown; api_m2?: unknown }
  const out: SortieMapEvent[] = []
  if (typeof data.api_m1 === 'number' && data.api_m1 > 0) out.push({ kind: 'advance', when: 'battleresult', ...at })
  if (data.api_m2 === 1) out.push({ kind: 'gimmick', when: 'battleresult', ...at })
  return out
}

export const airRaidMapEvents = (body: unknown, at: MapEventAt): SortieMapEvent[] => {
  const raid = (body as { api_destruction_battle?: { api_m2?: unknown } } | null)?.api_destruction_battle
  return raid?.api_m2 === 1 ? [{ kind: 'gimmick', when: 'airRaid', ...at }] : []
}

export const portMapEvents = (body: unknown, ts: number): SortieMapEvent[] => {
  const flag = (body as { api_event_object?: { api_m_flag2?: unknown } } | null)?.api_event_object?.api_m_flag2
  return flag === 1 ? [{ kind: 'gimmick', when: 'port', cell: -1, battleNo: 0, ts }] : []
}
