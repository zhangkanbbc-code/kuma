// 海域机关推进与海域推进的报文判据（维护者 2026-12-05：玩家要 poi 那条「海域削弱」提示）。
// 字段语义取 ElectronicObserver 公开字段表；报文形状照账本里的真结算（7-5 那两条 api_m1）。
import assert from 'node:assert/strict'
import test from 'node:test'

import { airRaidMapEvents, battleResultMapEvents, portMapEvents } from '../src/shared/map-gimmick.ts'

const at = { cell: 11, battleNo: 4, ts: 1000 }

test('战斗结算：api_m1 有值记海域推进，值不当阶段号用；api_m2 = 1 记机关推进', () => {
  // 账本 2026-09-21 7-5：第一条血条破那一战 api_m1 = 2，第二条破那一战 api_m1 = 3（A 胜也算）
  for (const m1 of [1, 2, 3, 8]) {
    assert.deepEqual(battleResultMapEvents({ api_win_rank: 'S', api_m1: m1, api_destsf: 1 }, at), [
      { kind: 'advance', when: 'battleresult', cell: 11, battleNo: 4, ts: 1000 },
    ])
  }
  assert.deepEqual(battleResultMapEvents({ api_m2: 1 }, at), [
    { kind: 'gimmick', when: 'battleresult', cell: 11, battleNo: 4, ts: 1000 },
  ])
  // 两样同一战都来：各记一条，海域推进在前
  assert.deepEqual(battleResultMapEvents({ api_m1: 1, api_m2: 1 }, at).map((event) => event.kind), ['advance', 'gimmick'])
})

test('战斗结算：平时没有这两个字段，0、字符串、坏报文一律不算', () => {
  for (const body of [{}, { api_m1: 0 }, { api_m2: 0 }, { api_m1: '2' }, { api_m2: '1' }, { api_m2: 2 }, null, undefined, 'x']) {
    assert.deepEqual(battleResultMapEvents(body, at), [], JSON.stringify(body))
  }
})

test('基地空袭：进点报文里内嵌的 api_destruction_battle.api_m2 = 1 才算', () => {
  assert.deepEqual(airRaidMapEvents({ api_no: 11, api_destruction_battle: { api_m2: 1 } }, at), [
    { kind: 'gimmick', when: 'airRaid', cell: 11, battleNo: 4, ts: 1000 },
  ])
  for (const body of [{}, { api_destruction_battle: {} }, { api_destruction_battle: { api_m2: 0 } }, { api_m2: 1 }, null]) {
    assert.deepEqual(airRaidMapEvents(body, at), [], JSON.stringify(body))
  }
})

test('回港：api_event_object.api_m_flag2 = 1 就是那声开路音；api_m_flag 不算', () => {
  assert.deepEqual(portMapEvents({ api_event_object: { api_m_flag: 1, api_m_flag2: 1 } }, 2000), [
    { kind: 'gimmick', when: 'port', cell: -1, battleNo: 0, ts: 2000 },
  ])
  for (const body of [{}, { api_event_object: { api_m_flag: 1 } }, { api_event_object: { api_m_flag2: 0 } }, { api_m_flag2: 1 }, null]) {
    assert.deepEqual(portMapEvents(body, 2000), [], JSON.stringify(body))
  }
})
