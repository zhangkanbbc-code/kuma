// 换了涡轮、锅炉之后的航速。
//
// 表照 wikiwiki「速力」页的组合表逐行抄（2026-12-24），每群拿一艘代表舰跑全表。
// 另拿账本里的真实舰况核过：3296 条全部吻合，其中带涡轮或锅炉的 64 种搭配都在内，
// 最后一条用例留了其中有代表性的几种。
import assert from 'node:assert/strict'
import test from 'node:test'
import { shipSpeedGroupOf, shipSpeedOf } from '../dist/shared/ship-speed.js'

const ship = (mstId, ctype, stype, baseSpeed) => ({ mstId, ctype, stype, baseSpeed })
const T = { mstId: 33, level: 0 }
const E = { mstId: 34, level: 0 }
const N = { mstId: 87, level: 6 }
const N7 = { mstId: 87, level: 7 }

const REP = {
  fastA: ship(110, 33, 11, 10), // 翔鶴
  fastB1: ship(78, 6, 8, 10), // 金剛
  fastB2: ship(83, 14, 11, 10), // 赤城
  fastC: ship(84, 3, 11, 10), // 加賀
  slowA: ship(541, 19, 9, 5), // 長門改二
  slowB: ship(80, 19, 9, 5), // 長門
  slowC: ship(182, 49, 19, 5), // 明石
  slowD: ship(881, 109, 13, 5), // 伊201
  slowE: ship(894, 27, 7, 5), // 鳳翔改二
}
const COLUMNS = ['fastA', 'fastB1', 'fastB2', 'fastC', 'slowA', 'slowB', 'slowC', 'slowD', 'slowE']
// 涡轮 / 锅炉组合 → 九群各是哪一档
const TABLE = [
  [[], [10, 10, 10, 10, 5, 5, 5, 5, 5]],
  [[T], [10, 10, 10, 10, 5, 5, 5, 5, 5]],
  [[E, E], [10, 10, 10, 10, 5, 5, 5, 5, 5]],
  [[N], [10, 10, 10, 10, 5, 5, 5, 10, 10]],
  [[N7], [15, 10, 10, 10, 5, 5, 5, 10, 10]],
  [[N7, N7], [20, 10, 10, 10, 5, 5, 5, 10, 10]],
  [[T, E], [15, 15, 15, 15, 10, 10, 10, 10, 10]],
  [[T, E, E], [20, 15, 15, 15, 10, 10, 10, 10, 10]],
  [[T, E, E, E], [20, 15, 20, 15, 10, 15, 10, 15, 10]],
  [[T, N7], [20, 15, 15, 15, 15, 10, 10, 15, 15]],
  [[T, N], [20, 15, 15, 15, 10, 10, 10, 15, 15]],
  [[T, N, E], [20, 20, 15, 15, 15, 10, 10, 15, 15]],
  [[T, N, E, E], [20, 20, 20, 15, 20, 15, 10, 15, 20]],
  [[T, N7, N7], [20, 20, 20, 15, 20, 15, 10, 15, 20]],
  [[T, N, N], [20, 20, 20, 15, 15, 15, 10, 15, 20]],
  [[T, N, N, E], [20, 20, 20, 15, 20, 15, 10, 15, 20]],
  [[T, N, N, N], [20, 20, 20, 15, 20, 15, 10, 15, 20]],
]

test('九个速度群 × 全部组合，逐格照表', () => {
  for (const [equips, expected] of TABLE) {
    const label = equips.map((e) => ({ 33: '涡轮', 34: '强化缶', 87: e.level >= 7 ? '新缶★7' : '新缶' })[e.mstId]).join('+') || '不带'
    assert.deepEqual(COLUMNS.map((group) => shipSpeedOf(REP[group], equips)), expected, label)
  }
})

test('代表舰落在自己那一群；登记之外的按素の速力落默认群', () => {
  for (const group of COLUMNS) assert.equal(shipSpeedGroupOf(REP[group]), group)
  // 同一舰级里改造后换了群的，以形态为准
  assert.equal(shipSpeedGroupOf(ship(279, 17, 11, 10)), 'fastB1') // 蒼龍改
  assert.equal(shipSpeedGroupOf(ship(1031, 25, 11, 10)), 'fastA') // 飛龍改三
  assert.equal(shipSpeedGroupOf(ship(911, 37, 8, 10)), 'fastB1') // 大和改二
  assert.equal(shipSpeedGroupOf(ship(916, 37, 10, 5)), 'slowA') // 大和改二重
  assert.equal(shipSpeedGroupOf(ship(332, 53, 11, 10)), 'fastB2') // 葛城
  assert.equal(shipSpeedGroupOf(ship(622, 34, 3, 10)), 'fastB2') // 夕張改二
  assert.equal(shipSpeedGroupOf(ship(507, 9, 16, 10)), 'fastA') // 三隈改二特：最上型含水母形态
  assert.equal(shipSpeedGroupOf(ship(102, 15, 16, 10)), 'fastC') // 千歳：高速水母
  assert.equal(shipSpeedGroupOf(ship(9999, 999, 2, 10)), 'fastB2')
  assert.equal(shipSpeedGroupOf(ship(9998, 999, 7, 5)), 'slowB')
  assert.equal(shipSpeedGroupOf(ship(403, 44, 14, 5)), 'slowC') // 潜水空母
})

test('只带涡轮就能到高速的特例，装满锅炉也只到高速+', () => {
  const yubari = ship(623, 34, 3, 5) // 夕張改二特
  assert.equal(shipSpeedOf(yubari, [T]), 10)
  assert.equal(shipSpeedOf(yubari, [T, N]), 10)
  assert.equal(shipSpeedOf(yubari, [T, N, N]), 15)
  assert.equal(shipSpeedOf(yubari, [T, N, N, N]), 15)
})

test('账本里实际见过的搭配', () => {
  const seen = [
    [ship(951, 30, 2, 10), [T, N], 20], // 天津風改二
    [ship(951, 30, 2, 10), [T, E], 15],
    [ship(466, 33, 18, 10), [T, N7], 20], // 翔鶴改二甲
    [ship(961, 23, 2, 10), [T, N7], 15], // 時雨改三
    [ship(553, 2, 10, 5), [T, N, N7], 15], // 伊勢改二
    [ship(553, 2, 10, 5), [T], 5],
    [ship(162, 72, 22, 5), [T, N7, N7], 15], // 神威
    [ship(403, 44, 14, 5), [T, N7, N7], 10], // 伊14改
  ]
  for (const [one, equips, speed] of seen) assert.equal(shipSpeedOf(one, equips), speed, `${one.mstId}`)
})
