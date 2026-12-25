// 沙盘里换过装备的舰，走一遍全部计算：结果必须与「真的穿着那一套」的舰逐字相同。
//
// 比的是两支编成：沙盘那支（-1）里的她换成了目标装备，第 3 舰队里另有一艘替身，
// 同形态、同面板，身上是账本里真实存在的那几件。哪一处计算绕开了虚拟实例号去直查账本，
// 沙盘这边就会少算，两边立刻对不上。同时要求结果与没换装备时不同，免得两边一起空着也算过。
import assert from 'node:assert/strict'
import test from 'node:test'
import { sandboxItem } from '../dist/shared/sandbox-loadout.js'
import { runtimeHost } from '../scripts/lib/player-view-runtime.mjs'
import { crossWindowRuntime } from './fixtures/cross-window-runtime.mjs'

const item = (over) => ({
  name: '', iconId: 1, type0: 0, type2: 1, distance: 0,
  tyku: 0, saku: 0, baku: 0, tais: 0, houk: 0, houm: 0, houg: 0, raig: 0, souk: 0, ...over,
})
const ITEMS = {
  2: item({ name: '12.7cm連装砲', houg: 2, tyku: 2 }),
  20: item({ name: '零式艦戦52型', iconId: 6, type0: 3, type2: 6, tyku: 6, distance: 4 }),
  25: item({ name: '零式水上偵察機', iconId: 10, type0: 5, type2: 10, saku: 5, distance: 7 }),
  27: item({ name: '13号対空電探', iconId: 11, type2: 12, tyku: 2, saku: 3 }),
  42: item({ name: '応急修理要員', iconId: 14, type2: 23 }),
  47: item({ name: '三式水中探信儀', iconId: 18, type2: 14, tais: 10 }),
  74: item({ name: '探照灯', iconId: 24, type2: 29 }),
  75: item({ name: 'ドラム缶(輸送用)', iconId: 25, type2: 30 }),
}
const TARGET = [sandboxItem(20, 5, 7), sandboxItem(25, 3, 4), sandboxItem(27, 2), sandboxItem(47, 6), sandboxItem(75)]
const TARGET_EX = sandboxItem(42)

const base = {
  shipId: 10, lv: 99, expTotal: 1, expNext: 1, nowhp: 40, maxhp: 40, soku: 10, cond: 49, fuel: 50, bull: 50,
  onslot: [18, 6, 3, 3, 0], lucky: 40, kyouka: [0, 0, 0, 0, 0, 0, 0], sallyArea: 0,
  karyoku: 60, raisou: 0, taiku: 70, soukou: 50, kaihi: 80, taisen: 60, sakuteki: 60,
  kaihiMax: 80, taisenMax: 60, sakutekiMax: 60,
}

const world = () => {
  const view = crossWindowRuntime().renderer()
  const { kernel } = view
  const { mg } = kernel
  const plain = (_domain, _id, name) => name
  const localization = {
    entityNamePlain: plain, entityNameHtml: plain, entityTermHtml: plain, localizationVersion: () => 0,
  }
  const host = runtimeHost({
    './kernel': kernel, '../kernel': kernel, './localization': localization, '../localization': localization,
  })
  Object.assign(mg, {
    basic: { level: 120 },
    ships: {
      100: { ...base, id: 100, slot: [1, 1, -1, -1, -1], slotEx: -1 },
      200: { ...base, id: 200, slot: [11, 12, 13, 14, 15], slotEx: 16 },
    },
    slotitems: {
      1: { mstId: 2, level: 0, alv: 0 },
      ...Object.fromEntries([...TARGET, TARGET_EX].map((one, index) => [11 + index, { mstId: one.id, level: one.lv, alv: one.alv }])),
    },
    decks: [
      { id: 2, name: '', mission: [0, 0, 0, 0], ships: [100] },
      { id: 3, name: '', mission: [0, 0, 0, 0], ships: [200] },
    ],
    master: {
      ready: true, stypes: { 7: '軽空母' }, slotitems: ITEMS,
      ships: { 10: { name: '龍鳳改', stype: 7, ctype: 51, sortId: 1, slotNum: 5, kai: true, soku: 5, fuelMax: 50, bullMax: 50, maxEq: [18, 6, 3, 3, 0], baseTyku: 20, baseHoug: 0, baseRaig: 0, baseSouk: 0, baseTais: 30, afterShipId: 0, afterLv: 0 } },
    },
  })
  const sandbox = host.load('src/renderer/sandbox-fleet.ts')
  sandbox.sandboxAdd(100)
  TARGET.forEach((one, index) => sandbox.sandboxSetItem(100, index, one))
  sandbox.sandboxSetItem(100, 5, TARGET_EX)
  // 替身的面板照沙盘算出来的抄：这里问的是「装备认不认得出来」，面板算得对不对另有用例
  const worn = sandbox.sandboxShip(100)
  for (const key of ['karyoku', 'raisou', 'taiku', 'soukou', 'kaihi', 'taisen', 'sakuteki', 'soku', 'onslot']) {
    mg.ships[200][key] = structuredClone(worn[key])
  }
  return { host, mg, sandbox, worn, twin: mg.ships[200], before: mg.ships[100] }
}

/** 三方对照：换过的 = 替身 ≠ 没换的 */
const same = (label, run, { worn, twin, before }) => {
  const actual = run(worn)
  assert.deepEqual(actual, run(twin), `${label}：换过的装备没被认出来`)
  assert.notDeepEqual(actual, run(before), `${label}：换与不换算出来一样，这条没验到东西`)
}

test('制空、索敌、TP、机制、面板加成', () => {
  const all = world()
  const calc = all.host.load('src/renderer/fleet-calc.ts')
  same('制空', (ship) => calc.fleetAirPower([ship]), all)
  same('索敌33', (ship) => calc.fleetLos33([ship], 120).total, all)
  same('TP', (ship) => calc.fleetTp([[ship]]), all)
  same('对空CI与先制对潜', (ship) => calc.abilityEquipsOf(ship), all)
  same('身上的装备', (ship) => calc.shipEquipInstances(ship).map((one) => [one.mstId, one.level, one.alv]), all)
})

test('胜率预测与活动倍卡取的是沙盘那支', () => {
  const all = world()
  const forecast = all.host.load('src/renderer/combat-forecast.ts')
  const of = (deckId) => forecast.forecastFleetForDeck(deckId)
  assert.deepEqual(of(-1), of(3))
  assert.notDeepEqual(of(-1), of(2))
  assert.equal(of(-1).ships[0].equipment.length, 6)
  const context = {
    entries: [{ scope: '全图', by: 'equipGroup', key: '战斗机', value: 1.3, certain: true }],
    groups: { 战斗机: [20] }, nodeLetter: null, credit: null, packPage: null,
  }
  same('活动倍卡', (ship) => forecast.eventBonusOfShip(ship, context), all)
  assert.equal(forecast.eventBonusOfShip(all.worn, context).multiplier, 1.3)
})

test('远征的鼓桶与折算数值', () => {
  const all = world()
  const { api } = all.host.extract('src/renderer/modules/bi.ts', ['drumCount', 'expeditionStatShipsOf'], { mg: all.mg })
  same('鼓桶', api.drumCount, all)
  same('折算数值', (ship) => api.expeditionStatShipsOf([ship]), all)
})

test('远征条件检查按沙盘那支判，不去找她在游戏里的样子', () => {
  const all = world()
  const { api } = all.host.extract('src/renderer/modules/bi.ts', ['checkExpedition'], { mg: all.mg, elink: () => '' })
  const exped = { deckNum: 1, wiki: { drumTotal: 1, drumShips: 1 } }
  const check = (id) => api.checkExpedition(exped, id === -1 ? all.sandbox.sandboxDeck() : all.mg.decks.find((one) => one.id === id))
  assert.deepEqual(check(-1), check(3))
  assert.ok(check(-1).fails < check(2).fails, '沙盘里带了运输桶却没算上')
})

test('点开沙盘里那一行，展开区说的是换过之后的她；真实舰队那一行照旧', () => {
  const all = world()
  const { api } = all.host.extract('src/renderer/modules/ru.ts', ['fillShipDetail'], {
    mg: all.mg, foldProcRates: () => {}, shipDetailHtml: (deck, ship) => `${deck.id}|${ship.slot}`,
  })
  const open = (sandboxRow) => {
    const box = { childElementCount: 0, innerHTML: '' }
    api.fillShipDetail({ querySelector: () => box, classList: { contains: () => sandboxRow } }, 100)
    return box.innerHTML
  }
  assert.equal(open(true), `-1|${all.worn.slot}`)
  assert.equal(open(false), `2|${all.before.slot}`)
})

test('带路条件的索敌、电探与鼓桶', () => {
  const all = world()
  const { api } = all.host.extract('src/renderer/modules/ji.ts', ['routingFleetBase'], { mg: all.mg })
  assert.deepEqual(api.routingFleetBase(-1), api.routingFleetBase(3))
  assert.notDeepEqual(api.routingFleetBase(-1), api.routingFleetBase(2))
  assert.deepEqual(api.routingFleetBase(-1).equipmentShipCounts, { radar: 1, drum: 1, landingCraft: 0 })
})

test('编队行的装备图标、发动率与抬头度量', () => {
  const all = world()
  const { api } = all.host.extract('src/renderer/modules/ru.ts', ['equipChips', 'procRateEquipsOf', 'metricsHtml'], {
    mg: all.mg,
    equipPeekIconHtml: (mstId, _icon, name, options) => `[${mstId} ${name} ${options.className} ${options.overlay ?? ''}]`,
    metricsRowHtml: (_row, _order, chips) => chips.join(''),
    inCombined: () => false,
  })
  same('装备图标', api.equipChips, all)
  same('发动率', api.procRateEquipsOf, all)
  const deck = (id) => (id === -1 ? all.sandbox.sandboxDeck() : all.mg.decks.find((one) => one.id === id))
  const metrics = (id) => api.metricsHtml(deck(id)).replace(/data-mkey="soku" title="[^"]*"/, '')
  assert.equal(metrics(-1), metrics(3))
  assert.notEqual(metrics(-1), metrics(2))
  assert.match(metrics(-1), /损管 <b>1<\/b>/)
})
