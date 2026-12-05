// 主进程那几处接入：真结算 / 真进点 reducer 喂真形状的报文，看出击上的 mapEvents 落没落、落得对不对。
// store.ts 一 import 就会打开真账本，所以走两份切片夹具（同 fixtures/store-*.mjs 的手法）。
// 回港那一处（api_port/port）依赖太多、没有现成切片，未在这里覆盖。
import assert from 'node:assert/strict'
import test from 'node:test'

import { feedBattleResult, reset, sortie } from './fixtures/store-battle-result.mjs'
import { handle, newSortie, state } from './fixtures/store-offshore-reducers.mjs'

const battleSortie = (patch) => {
  reset({ ships: [], battleShips: [] })
  Object.assign(sortie(), { mapArea: 7, mapNo: 5, battleCount: 3, currentCell: 11, ...patch })
}

test('战斗结算：api_m1 落一条海域推进，格子与场次取当时的出击', () => {
  battleSortie()
  feedBattleResult({ api_win_rank: 'S', api_m1: 2, api_destsf: 1 }, 500)
  assert.deepEqual(sortie().mapEvents, [{ kind: 'advance', when: 'battleresult', cell: 11, battleNo: 3, ts: 500 }])
  // 平常的结算不落
  feedBattleResult({ api_win_rank: 'S' }, 600)
  assert.equal(sortie().mapEvents.length, 1)
})

test('战斗结算：演习、以及中途启动补的空壳场次（没有海图号）都不落', () => {
  battleSortie({ practice: true })
  feedBattleResult({ api_win_rank: 'S', api_m1: 2, api_m2: 1 }, 500)
  assert.deepEqual(sortie().mapEvents, [])
  battleSortie({ mapArea: 0, mapNo: 0 })
  feedBattleResult({ api_win_rank: 'S', api_m1: 2, api_m2: 1 }, 500)
  assert.deepEqual(sortie().mapEvents, [])
})

test('进点：内嵌的基地空袭 api_m2 = 1 落一条机关推进，没有就不落', () => {
  state.player.ships = {}
  state.player.decks = [{ id: 1, ships: [] }]
  state.sortie = newSortie({ mapArea: 62, mapNo: 4, battleCount: 1 })
  globalThis.__kumaBaseDefense = () => ({ kind: 'baseDefense', fShips: [], eShips: [] })
  try {
    handle('/kcsapi/api_req_map/next', { api_no: 7, api_destruction_battle: { api_m2: 1 } }, {}, 900)
    assert.deepEqual(state.sortie.mapEvents, [{ kind: 'gimmick', when: 'airRaid', cell: 7, battleNo: 1, ts: 900 }])
    handle('/kcsapi/api_req_map/next', { api_no: 8, api_destruction_battle: {} }, {}, 950)
    assert.equal(state.sortie.mapEvents.length, 1)
  } finally {
    delete globalThis.__kumaBaseDefense
  }
})
