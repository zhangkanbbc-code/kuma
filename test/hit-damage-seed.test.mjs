// 伤口要「记住」（维护者 2026-11-29 定）：问「我不修，下次登录是不是还是这个伤口」，答「可以」做——
// 弹孔落点、四个角谁先裂、裂纹走向、锈迹都由种子定；种子按这一轮伤从哪一场战斗开始（出击开始时刻＋第几战）来取，
// 挨打当场与重开后照账本重放用同一个依据
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

import { runtimeHost } from '../scripts/lib/player-view-runtime.mjs'

const require = createRequire(import.meta.url)
const ROOT = fileURLToPath(new URL('..', import.meta.url))
const load = (name) => require(path.join(ROOT, 'dist', 'shared', `${name}.js`))
const damage = load('hit-damage')
const glass = load('hit-glass')
const scar = load('hit-scar')

const zones = glass.rowZonesOf({ width: 1000, height: 46, whoRight: 300 })
const SORTIE_A = 1795881566154
const SORTIE_B = 1795881714719

const battle = (hpStart, hpEnd, damages = [], { max = 31, practice = false } = {}) => ({
  practice,
  fShips: [{ index: 0, rosterId: 7, hpStart, hpEnd, hpMax: max }],
  eShips: [{ index: 0, mstId: 1501 }],
  attacks: damages.map((d, i) => ({ phase: 'gun1', side: 1, attacker: 0, stage: i + 1, action: 0, ciKind: null, ciType: null, hits: [{ target: 0, damage: d }] })),
})

test('种子按（出击开始时刻, 第几战）取：同一场永远同一个，落在 1..65535，不同的场分得开', () => {
  const s = damage.damageSeedOf(SORTIE_A, 2)
  assert.equal(damage.damageSeedOf(SORTIE_A, 2), s)
  const all = [1, 2, 3, 4, 5].flatMap((no) => [SORTIE_A, SORTIE_B].map((ts) => damage.damageSeedOf(ts, no)))
  for (const v of all) assert.ok(Number.isInteger(v) && v >= 1 && v <= 65535, `越界：${v}`)
  assert.equal(new Set(all).size, all.length, `十场各不相同：${all}`)
})

test('这一轮伤从哪场开始：往回第一场满血开场的；中途泊修回过血也认得出，回满过就从回满后那场算，最大耐久变过认不出', () => {
  const ship = { id: 7, nowhp: 20, maxhp: 31 }
  const a1 = battle(31, 31)
  const a2 = battle(31, 24, [4, 3])
  const b1 = battle(24, 20, [4])
  assert.equal(damage.damageRoundHeadOf([b1, a2, a1], ship).battle, a2, '满血挨第一下的那场')
  assert.equal(damage.damageChainOf([b1, a2, a1], ship).battles[0], a2, '接得上时与战斗链的链头是同一场')
  const repaired = battle(27, 20, [7])
  assert.equal(damage.damageChainOf([repaired, a2, a1], ship).status, 'broken', '泊修回过 3 点血，战斗链接不上')
  assert.equal(damage.damageRoundHeadOf([repaired, a2, a1], ship).battle, a2, '这一轮从哪开始照样找得到')
  const fresh = battle(31, 20, [11])
  assert.equal(damage.damageRoundHeadOf([fresh, a2, a1], ship).battle, fresh, '回满过：新一轮从回满后那场算')
  assert.equal(damage.damageRoundHeadOf([battle(31, 20, [11], { practice: true }), b1, a2], ship).battle, a2, '演习不算')
  assert.equal(damage.damageRoundHeadOf([b1, battle(32, 24, [], { max: 32 })], ship).status, 'broken')
  assert.equal(damage.damageRoundHeadOf([b1], ship).status, 'open')
})

// 切 ru.ts 真代码：挨打当场取种子（freshDamageSeed）、重开后照账本重放（rebuildDamageFromLedger → settleSyntheticDamage）
const harness = ({ ships, sortie = null, snapshots }) => {
  const damageStates = new Map()
  const syntheticPending = new Set()
  const rowLayouts = new Map()
  let renders = 0
  const mg = { ships, sortie, master: { ships: {}, slotitems: {} } }
  const byId = new Map(snapshots.map((s) => [s.id, s]))
  const { api } = runtimeHost().extract('src/renderer/modules/ru.ts', ['freshDamageSeed', 'settleSyntheticDamage'], {
    mg,
    damageStates,
    syntheticPending,
    rowLayouts,
    glassZones: new Map(),
    nextDamageSeed: () => 4242,
    liveZonesOf: () => zones,
    isSubShip: () => false,
    isSunkInSortie: () => false,
    // 与 ledger.queryBattleSnapshots 一样按 limit 截（不分图时上限 500）
    queryBattleSnapshots: async (limit) => snapshots.slice(0, Math.min(500, limit)).map(({ battle: _b, ...summary }) => summary),
    queryBattleSnapshot: async (id) => ({ sortie: { battle: byId.get(id).battle } }),
    deferPassive: () => { renders++ },
    render: () => {},
  })
  // 重开后第一次画到这一行：先占流水号种子、按缺失血量补默认碎裂，量到列位置后排进账本重放
  const restartSeen = (id) => {
    const ship = ships[id]
    damageStates.set(id, damage.syntheticDamageState(1, ship.nowhp, ship.maxhp, false))
    syntheticPending.add(id)
    rowLayouts.set(id, { width: 1000, height: 46 })
  }
  const settle = async () => {
    api.settleSyntheticDamage({ isConnected: true })
    for (let i = 0; i < 50 && syntheticPending.size; i++) await new Promise((r) => setImmediate(r))
  }
  return { api, mg, damageStates, restartSeen, settle, renders: () => renders }
}

const summary = (id, sortieId, battleNo, b) => ({ id, ts: id, sortieId, battleNo, map: 12, cell: 1, rank: 'S', isBoss: false, practice: false, battle: b })

test('挨打当场：满血挨第一下时种子按眼下这一场取；重开后照账本找到同一场，取到同一个种子，伤口一模一样', async () => {
  const live = harness({ ships: {}, sortie: { active: true, practice: false, startTs: SORTIE_A, battleCount: 2 }, snapshots: [] })
  const seed = live.api.freshDamageSeed()
  assert.equal(seed, damage.damageSeedOf(SORTIE_A, 2))
  live.mg.sortie = null
  assert.equal(live.api.freshDamageSeed(), 4242, '出击外退回流水号')
  live.mg.sortie = { active: false, practice: false, startTs: SORTIE_A, battleCount: 2 }
  assert.equal(live.api.freshDamageSeed(), 4242, '出击已结束（对象还留着）也退回流水号')
  live.mg.sortie = { active: true, practice: true, startTs: SORTIE_A, battleCount: 1 }
  assert.equal(live.api.freshDamageSeed(), 4242, '演习不算（账本里演习不进重放）')

  // 挨打当场一路记下的：A 出击第 2 战满血挨了第一下 → 返港 → B 出击第 1 战又挨 → 返港
  const a1 = battle(31, 31)
  const a2 = battle(31, 24, [4, 3])
  const b1 = battle(24, 20, [4])
  const sortieOf = (b) => (b === b1 ? SORTIE_B : SORTIE_A)
  const seen = damage.replayDamageChain([a2, b1], 7, { seedKey: seed, zones, stypeOf: () => null, targetStype: null }, undefined, { sortieOf, current: null })

  const h = harness({
    ships: { 7: { id: 7, shipId: 1, nowhp: 20, maxhp: 31 } },
    snapshots: [summary(3, SORTIE_B, 1, b1), summary(2, SORTIE_A, 2, a2), summary(1, SORTIE_A, 1, a1)],
  })
  h.restartSeen(7)
  await h.settle()
  const after = h.damageStates.get(7)
  assert.equal(after.seedKey, seed, '重开后换成按那一场取的种子')
  assert.equal(after.rust ?? 0, seen.rust ?? 0)
  const svg = (st) => scar.hitScarSvg({ id: 7, shipId: 7, seedKey: st.seedKey, zones, loss: st.scar })
  assert.equal(svg(after), svg(seen), '四角碎裂逐字节同一套')
  assert.equal(h.renders(), 1)
})

test('中途泊修回过血、战斗链接不上：只补默认碎裂，但种子照样按这一轮开头那场取（四个角的先后与裂纹同一套）', async () => {
  // A 第 2 战满血挨打 31→20，泊修到 22，B 第 1 战 22→18，再泊修到 21，C 第 1 战没挨打：链在 B 那场就断了，开头在更早的 A 第 2 战
  const a1 = battle(31, 31)
  const a2 = battle(31, 20, [6, 5])
  const b1 = battle(22, 18, [4])
  const c1 = battle(21, 21)
  const SORTIE_C = SORTIE_B + 600000
  const h = harness({
    ships: { 7: { id: 7, shipId: 1, nowhp: 21, maxhp: 31 } },
    snapshots: [summary(4, SORTIE_C, 1, c1), summary(3, SORTIE_B, 1, b1), summary(2, SORTIE_A, 2, a2), summary(1, SORTIE_A, 1, a1)],
  })
  h.restartSeen(7)
  await h.settle()
  const after = h.damageStates.get(7)
  assert.equal(after.seedKey, damage.damageSeedOf(SORTIE_A, 2), '链断了也接着往回找开头')
  assert.equal(after.holes.length, 0)
  assert.ok(Math.abs(after.scar - (1 - 21 / 31)) < 0.01, '按缺失血量')
})

test('接线：编队观察里满血挨第一下走 freshDamageSeed（与账本重放同一个依据）', () => {
  const ru = fs.readFileSync(path.join(ROOT, 'src/renderer/modules/ru.ts'), 'utf8')
  assert.match(ru, /state: base \?\? emptyDamageState\(freshDamageSeed\(\)\),/)
})

test('开头在逐发重放那 96 场以外（带着擦伤反复出击）：只为取种子接着往回找，最多 500 场', async () => {
  const head = battle(31, 29, [2])
  const repeats = Array.from({ length: 120 }, (_, i) => summary(1000 - i, SORTIE_B + i, 1, battle(29, 29)))
  const h = harness({
    ships: { 7: { id: 7, shipId: 1, nowhp: 29, maxhp: 31 } },
    snapshots: [...repeats, summary(1, SORTIE_A, 3, head)],
  })
  h.restartSeen(7)
  await h.settle()
  const after = h.damageStates.get(7)
  assert.equal(after.seedKey, damage.damageSeedOf(SORTIE_A, 3), '第 121 场才是开头')
  assert.ok(Math.abs(after.scar - 2 / 31) < 0.01)
})

test('账本里找不到这一轮从哪开始（记录不够早）：留着流水号种子，不乱认', async () => {
  const h = harness({
    ships: { 7: { id: 7, shipId: 1, nowhp: 20, maxhp: 31 } },
    snapshots: [summary(3, SORTIE_B, 1, battle(24, 20, [4]))],
  })
  h.restartSeen(7)
  await h.settle()
  assert.equal(h.damageStates.get(7).seedKey, 1)
})
