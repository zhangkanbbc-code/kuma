// 沙盘换装备：换的只是沙盘那一份，换完之后制空、索敌、航速、任务判定都按那一份算。
//
// 前半验算法本体（shared/sandbox-loadout），后半跑真的 sandbox-fleet：
// 真 kernel、真主进程 config，两个窗口各一份，只替换 Electron 与磁盘。
import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import {
  applySandboxLoadout, currentLoadoutOf, readSandboxLoadouts, sandboxEquipChoices, sandboxInstanceId,
  sandboxItem, slotitemById,
} from '../dist/shared/sandbox-loadout.js'
import { SHARED_UI_PREFERENCES } from '../dist/shared/ui-preference.js'
import { crossWindowRuntime } from './fixtures/cross-window-runtime.mjs'
import { runtimeHost } from '../scripts/lib/player-view-runtime.mjs'
import { FOUR_IDLE_FLEETS, checkWith, reset as resetExpedition } from './fixtures/render-combined-escort.mjs'

// ---- 虚拟实例号 ----

test('虚拟实例号自带内容，解出来与放进去的一致；真实例照查账本', () => {
  const ledger = { 7: { mstId: 5, level: 3, alv: 0, locked: true } }
  assert.equal(slotitemById(ledger, 7), ledger[7])
  assert.equal(slotitemById(ledger, 8), undefined)
  assert.equal(slotitemById(ledger, -1), undefined)
  for (const [id, lv, alv] of [[1, 0, 0], [53, 10, 7], [588, 9, 0], [1499, 0, 7], [87, 10, 0]]) {
    const found = slotitemById(ledger, sandboxInstanceId(sandboxItem(id, lv, alv)))
    assert.deepEqual([found.mstId, found.level, found.alv], [id, lv, alv])
  }
  // 越界的改修、熟练度压回范围内，不然会串进相邻的位
  assert.deepEqual(sandboxItem(5, 99, 12), { id: 5, lv: 10, alv: 7 })
  assert.deepEqual(sandboxItem(5, -1, 'x'), { id: 5, lv: 0, alv: 0 })
})

// ---- 套回舰上 ----

const MASTER = {
  1: { houg: 2, raig: 0, tyku: 2, souk: 0, houk: 0, tais: 0, saku: 0 },
  2: { houg: 3, raig: 0, tyku: 0, souk: 1, houk: -1, tais: 0, saku: 0 },
  3: { houg: 0, raig: 0, tyku: 9, souk: 0, houk: 1, tais: 0, saku: 4 },
}
const SHIP = {
  id: 100, shipId: 10, lv: 50, nowhp: 30, maxhp: 30, soku: 10, lucky: 20,
  slot: [11, 12, -1, -1, -1], slotEx: -1, onslot: [5, 3, 0, 0, 0],
  karyoku: 50, raisou: 60, taiku: 40, soukou: 30, kaihi: 70, taisen: 45, sakuteki: 25,
}
const LEDGER = { 11: { mstId: 1, level: 4, alv: 0 }, 12: { mstId: 3, level: 0, alv: 7 } }
const itemOf = (id) => LEDGER[id]
const apply = (loadout, { ship: shipOver, ...over } = {}) => {
  const ship = { ...SHIP, ...shipOver }
  return applySandboxLoadout({
    ship,
    loadout: { form: 10, ex: null, ...loadout },
    current: currentLoadoutOf(ship, 3, itemOf),
    masterOf: (id) => MASTER[id],
    capacityOf: (index) => [8, 6, 4][index],
    fitOf: () => ({}),
    speedOf: () => 10,
    ...over,
  })
}
const CURRENT = [sandboxItem(1, 4), sandboxItem(3, 0, 7), null]

test('面板走差值：扣掉旧装备的原始值，加上新装备的', () => {
  const out = apply({ slots: [sandboxItem(2), sandboxItem(3, 0, 7), null] })
  assert.equal(out.karyoku, 50 - 2 + 3)
  assert.equal(out.taiku, 40 - 2)
  assert.equal(out.soukou, 31)
  assert.equal(out.kaihi, 69)
  assert.equal(out.sakuteki, 25)
  // 与装备无关的原样带过去
  assert.deepEqual([out.id, out.lv, out.nowhp, out.lucky, out.soku], [100, 50, 30, 20, 10])
  // 传进来的舰不许被改
  assert.equal(SHIP.karyoku, 50)
})

test('可见加成也走差值：没换的那件两边抵消，资料缺一条不会串到别的格', () => {
  const fitOf = (items) => ({
    fire: items.some((item) => item.id === 1) ? 5 : 0,
    evasion: items.some((item) => item.id === 2) ? 3 : 0,
  })
  const out = apply({ slots: [sandboxItem(2), sandboxItem(3, 0, 7), null] }, { fitOf })
  assert.equal(out.karyoku, 50 - 2 - 5 + 3)
  assert.equal(out.kaihi, 70 - 1 + 3)
  assert.equal(apply({ slots: CURRENT }, { fitOf }).karyoku, 50)
})

test('搭载：没换的格沿用现在的数，换了的按补满，格納庫増設照实例上限', () => {
  assert.deepEqual(apply({ slots: CURRENT }).onslot, [5, 3, 0, 0, 0])
  assert.deepEqual(apply({ slots: [sandboxItem(3), CURRENT[1], sandboxItem(3)] }).onslot, [8, 3, 4, 0, 0])
  // 同一件只改熟练度也算换了
  assert.deepEqual(apply({ slots: [CURRENT[0], sandboxItem(3, 0, 0), null] }).onslot, [5, 6, 0, 0, 0])
})

test('补强增设没开的舰，存着的那件不参与计算，也不占位', () => {
  const ex = sandboxItem(2)
  const closed = apply({ slots: CURRENT, ex }, { ship: { slotEx: 0 } })
  assert.equal(closed.slotEx, 0)
  assert.equal(closed.karyoku, 50)
  const open = apply({ slots: CURRENT, ex })
  assert.equal(slotitemById({}, open.slotEx).mstId, 2)
  assert.equal(open.karyoku, 53)
})

test('航速：动力装备没变就沿用游戏给的当前值，变了才换成算出来的', () => {
  const speedOf = (items) => (items.some((item) => item.id === 2) ? 15 : 10)
  assert.equal(apply({ slots: CURRENT }, { ship: { soku: 20 }, speedOf }).soku, 20)
  assert.equal(apply({ slots: [sandboxItem(2), null, null] }, { ship: { soku: 20 }, speedOf }).soku, 15)
})

test('全卸光也不出负面板', () => {
  const out = apply({ slots: [null, null, null] }, { ship: { taiku: 3 } })
  assert.equal(out.taiku, 0)
  assert.deepEqual(out.slot, [-1, -1, -1, -1, -1])
})

test('偏好里读出来的坏数据整艘丢掉，不猜', () => {
  const good = { form: 10, slots: [{ id: 1, lv: 2, alv: 0 }, null], ex: null }
  assert.deepEqual(readSandboxLoadouts({
    5: good, 6: { form: 0, slots: [] }, 7: { form: 10 }, x: good, 8: null,
    9: { form: 10, slots: [{ id: 'x' }, { id: 3, lv: 50, alv: 50 }] },
  }), { 5: good, 9: { form: 10, slots: [null, { id: 3, lv: 10, alv: 7 }], ex: null } })
  for (const bad of [null, undefined, 3, 'x', []]) assert.deepEqual(readSandboxLoadouts(bad), {})
})

test('可选装备：持有的按改修与熟练度分档并计件，没有的各列一条，有改修下限的守住下限', () => {
  const allowed = new Map([[3, 0], [1, 0], [2, 7], [4, 0]])
  const choices = sandboxEquipChoices(allowed, [
    { mstId: 1, level: 0, alv: 0 }, { mstId: 1, level: 5, alv: 0 }, { mstId: 1, level: 0, alv: 0 },
    { mstId: 3, level: 0, alv: 7 }, { mstId: 2, level: 6, alv: 0 }, { mstId: 99, level: 0, alv: 0 },
  ])
  assert.deepEqual(choices.map(({ item, owned }) => [item.id, item.lv, item.alv, owned]), [
    [1, 5, 0, 1], [1, 0, 0, 2], [3, 0, 7, 1],
    [2, 7, 0, 0], [4, 0, 0, 0], // 手上那件 2 号只有 ★6，不够线，按没有处理并从 ★7 起
  ])
})

// ---- 真的 sandbox-fleet ----

const setup = (options) => {
  const runtime = crossWindowRuntime(options)
  const windowOf = () => {
    const view = runtime.renderer()
    const sandbox = runtimeHost({ './kernel': view.kernel }).load('src/renderer/sandbox-fleet.ts')
    Object.assign(view.kernel.mg, {
      ships: { 100: structuredClone(SHIP), 101: { ...structuredClone(SHIP), id: 101, slot: [13, -1, -1, -1, -1] } },
      slotitems: { ...structuredClone(LEDGER), 13: { mstId: 2, level: 0, alv: 0 } },
      decks: [{ id: 1, mission: [0, 0, 0, 0], ships: [100, 101, -1] }],
      master: {
        ready: true,
        ships: { 10: { name: '甲', stype: 2, ctype: 1, soku: 10, slotNum: 3, maxEq: [8, 6, 4], sortId: 1 } },
        slotitems: Object.fromEntries(Object.entries(MASTER).map(([id, item]) => [id, { ...item, type2: 1, name: id }])
          .concat([[33, { type2: 17 }], [87, { type2: 17 }]])),
      },
    })
    return { ...view, mg: view.kernel.mg, sandbox }
  }
  return { runtime, windowOf }
}
const stored = (runtime) => JSON.parse(JSON.stringify(runtime.config.get('ui.ru.sandboxLoadout') ?? {}))

test('进沙盘时带的是现在身上的装备，并一直跟着游戏里走；换过的那艘固定下来', () => {
  const { windowOf } = setup()
  const { mg, sandbox } = windowOf()
  sandbox.sandboxAdd(100)
  sandbox.sandboxAdd(101)
  assert.deepEqual(sandbox.sandboxLoadoutOf(mg.ships[100]).slots, CURRENT)
  assert.equal(sandbox.sandboxShip(100), mg.ships[100], '没换过就是本人，不另算一份')

  sandbox.sandboxSetItem(100, 0, sandboxItem(2))
  assert.equal(sandbox.sandboxShip(100).karyoku, 51)
  assert.equal(mg.ships[100].karyoku, 50, '账本里的舰被改了')
  assert.equal(Object.keys(mg.slotitems).length, 3, '虚拟装备混进了库存')
  // 度量、带路、远征取的是 deckShips：沙盘那支换过，真实那支照旧
  assert.deepEqual(sandbox.deckShips(sandbox.sandboxDeck()).map((ship) => ship.karyoku), [51, 50])
  assert.deepEqual(sandbox.deckShips(mg.decks[0]).map((ship) => ship.karyoku), [50, 50])

  // 游戏里给 101 换了装备：没换过的跟着走；100 另外几格不跟
  mg.ships = { 100: { ...SHIP, slot: [11, -1, -1, -1, -1] }, 101: { ...mg.ships[101], slot: [-1, 13, -1, -1, -1] } }
  assert.deepEqual(sandbox.sandboxLoadoutOf(mg.ships[101]).slots, [null, sandboxItem(2), null])
  assert.deepEqual(sandbox.sandboxLoadoutOf(mg.ships[100]).slots, [sandboxItem(2), sandboxItem(3, 0, 7), null])
})

test('手动换回原样、点还原、移出再加入，都回到现在身上的装备', () => {
  const { runtime, windowOf } = setup()
  const { mg, sandbox } = windowOf()
  sandbox.sandboxAdd(100)
  sandbox.sandboxSetItem(100, 0, null)
  assert.ok(stored(runtime)[100])
  sandbox.sandboxSetItem(100, 0, sandboxItem(1, 4))
  assert.deepEqual(stored(runtime), {})

  sandbox.sandboxSetItem(100, 3, sandboxItem(2)) // 三格舰的第 4 个位置就是补强增设
  assert.deepEqual(stored(runtime)[100].ex, sandboxItem(2))
  sandbox.sandboxRestore(100)
  assert.equal(sandbox.sandboxShip(100), mg.ships[100])

  sandbox.sandboxSetItem(100, 0, null)
  sandbox.sandboxRemove(100)
  assert.deepEqual(stored(runtime), {})
  sandbox.sandboxAdd(100)
  assert.deepEqual(sandbox.sandboxLoadoutOf(mg.ships[100]).slots, CURRENT)
  sandbox.sandboxSetItem(100, 0, null)
  sandbox.sandboxClear()
  assert.deepEqual(stored(runtime), {})
})

test('换完装备再加人、再移走别的舰，换过的还在；存盘重开也还在', () => {
  const { runtime, windowOf } = setup()
  const { sandbox } = windowOf()
  sandbox.sandboxAdd(100)
  sandbox.sandboxSetItem(100, 0, sandboxItem(2))
  sandbox.sandboxAdd(101)
  runtime.flush()
  assert.equal(sandbox.sandboxShip(100).karyoku, 51)
  sandbox.sandboxSetItem(101, 1, sandboxItem(3))
  assert.deepEqual(Object.keys(stored(runtime)), ['100', '101'])
  sandbox.sandboxRemove(101)
  runtime.flush()
  assert.equal(sandbox.sandboxShip(100).karyoku, 51)

  // 落盘的是 JSON：挂在数组上的键在这一步会没掉，内存里看着却都在
  const reopened = setup({ disk: JSON.stringify(runtime.diskWrites.at(-1)) }).windowOf().sandbox
  assert.deepEqual(reopened.sandboxRosterIds(), [100])
  assert.equal(reopened.sandboxShip(100).karyoku, 51)
})

test('全部卸光也算换过：有标记、能还原，不跟着游戏里换', () => {
  const { windowOf } = setup()
  const { mg, sandbox } = windowOf()
  sandbox.sandboxAdd(101)
  assert.equal(sandbox.sandboxAdjusted(101), false)
  sandbox.sandboxSetItem(101, 0, null)
  assert.equal(sandbox.sandboxAdjusted(101), true)
  assert.deepEqual(sandbox.sandboxShip(101).slot, [-1, -1, -1, -1, -1])
  sandbox.sandboxRestore(101)
  assert.equal(sandbox.sandboxAdjusted(101), false)
  assert.equal(sandbox.sandboxShip(101), mg.ships[101])
})

test('不在沙盘里的舰改不动：浮层开着时舰被移走，不留下没人要的一套', () => {
  const { runtime, windowOf } = setup()
  const { sandbox } = windowOf()
  sandbox.sandboxSetItem(100, 0, sandboxItem(2))
  assert.deepEqual(stored(runtime), {})
  // 早先留下的旧一套（比如旧版本写进来的），加入时先清掉，从现在身上的开始
  const { windowOf: again } = setup({ disk: JSON.stringify({ ui: { ru: { sandboxLoadout: { 100: { form: 10, slots: [null, null, null], ex: null } } } } }) })
  const late = again()
  late.sandbox.sandboxAdd(100)
  assert.deepEqual(late.sandbox.sandboxLoadoutOf(late.mg.ships[100]).slots, CURRENT)
})

test('连着换两次，第二次的面板与搭载是新的；格納庫増設过的格按她自己的上限补满', () => {
  const { windowOf } = setup()
  const { mg, sandbox } = windowOf()
  mg.ships = { ...mg.ships, 100: { ...SHIP, onslotMax: [8, 9, 4] } }
  sandbox.sandboxAdd(100)
  sandbox.sandboxSetItem(100, 1, sandboxItem(3, 0, 0))
  assert.deepEqual(sandbox.sandboxShip(100).onslot, [5, 9, 0, 0, 0])
  sandbox.sandboxSetItem(100, 0, sandboxItem(2))
  assert.equal(sandbox.sandboxShip(100).karyoku, 51)
  sandbox.sandboxSetItem(100, 0, sandboxItem(3))
  assert.equal(sandbox.sandboxShip(100).karyoku, 48)
  assert.equal(sandbox.sandboxShip(100).taiku, 40 - 2 + 9)
  // 游戏里练级、改修之后，沙盘里的面板跟着涨
  mg.ships = { ...mg.ships, 100: { ...mg.ships[100], karyoku: 60 } }
  assert.equal(sandbox.sandboxShip(100).karyoku, 58)
})

test('用真的加成资料：拿掉鱼雷换电探，主炮的协同加成跟着来（账本里真实发生过的一次）', async () => {
  const lode = JSON.parse(fs.readFileSync(new URL('../assets/lodes/kcwiki-fit-bonus.json', import.meta.url), 'utf8'))
  const { runtime, windowOf } = setup({ lodes: { 'kcwiki-fit-bonus': lode } })
  const { mg, sandbox } = windowOf()
  const zero = { houg: 0, raig: 0, tyku: 0, souk: 0, houk: 0, tais: 0, saku: 0 }
  mg.master.ships[497] = { name: '白露改二', stype: 2, ctype: 23, sortId: 15076, soku: 10, slotNum: 3, maxEq: [0, 0, 0] }
  mg.master.slotitems = {
    266: { ...zero, houg: 3, type2: 1 }, 15: { ...zero, raig: 10, type2: 5 }, 28: { ...zero, saku: 5, type2: 12 },
  }
  mg.slotitems = { 1: { mstId: 266, level: 0, alv: 0 }, 2: { mstId: 266, level: 0, alv: 0 }, 3: { mstId: 15, level: 0, alv: 0 } }
  mg.ships = { 7: { ...SHIP, id: 7, shipId: 497, slot: [1, 2, 3, -1, -1], slotEx: 0, karyoku: 77, raisou: 97, kaihi: 83, sakuteki: 42 } }
  let renders = 0
  sandbox.onSandboxChange(() => { renders += 1 })
  sandbox.sandboxAdd(7)
  sandbox.sandboxSetItem(7, 2, sandboxItem(28))
  runtime.flush()
  renders = 0
  await new Promise((resolve) => setImmediate(resolve))
  assert.ok(renders > 0, '资料读到之后没通知面板重画')
  const ship = sandbox.sandboxShip(7)
  assert.deepEqual([ship.karyoku, ship.raisou, ship.kaihi, ship.sakuteki], [78, 90, 84, 47])
})

test('改造换了形态，旧的那一套不生效，回到现在身上的装备', () => {
  const { windowOf } = setup()
  const { mg, sandbox } = windowOf()
  sandbox.sandboxAdd(100)
  sandbox.sandboxSetItem(100, 0, sandboxItem(2))
  mg.master.ships[11] = { ...mg.master.ships[10], slotNum: 4 }
  mg.ships = { ...mg.ships, 100: { ...SHIP, shipId: 11 } }
  assert.equal(sandbox.sandboxShip(100), mg.ships[100])
  assert.equal(sandbox.sandboxLoadoutOf(mg.ships[100]).slots.length, 4)
})

test('换上涡轮与新型锅炉，任务检查带出去的航速跟着变', () => {
  const { windowOf } = setup()
  const { sandbox } = windowOf()
  assert.equal(sandbox.sandboxQuestFleet(), undefined, '空沙盘不该占一栏')
  sandbox.sandboxAdd(100)
  assert.deepEqual(sandbox.sandboxQuestFleet(), [{ mstId: 10, lv: 50, soku: 10 }])
  sandbox.sandboxSetItem(100, 0, sandboxItem(33))
  sandbox.sandboxSetItem(100, 1, sandboxItem(87))
  sandbox.sandboxSetItem(100, 2, sandboxItem(87))
  assert.deepEqual(sandbox.sandboxQuestFleet(), [{ mstId: 10, lv: 50, soku: 20 }])
})

test('两个窗口各换一艘，互不覆盖；另一窗收到通知后看到同一份', () => {
  assert.ok(SHARED_UI_PREFERENCES.has('ru.sandboxLoadout'))
  const { runtime, windowOf } = setup()
  const main = windowOf(), pop = windowOf()
  let notified = 0
  pop.sandbox.onSandboxChange(() => { notified += 1 })
  main.sandbox.sandboxAdd(100)
  main.sandbox.sandboxAdd(101)
  runtime.flush()
  notified = 0
  main.sandbox.sandboxSetItem(100, 0, sandboxItem(2))
  pop.sandbox.sandboxSetItem(101, 0, sandboxItem(3)) // 通知还没送到，写入也不能盖掉另一艘
  assert.deepEqual(Object.keys(stored(runtime)), ['100', '101'])
  runtime.flush()
  assert.ok(notified > 0)
  assert.equal(pop.sandbox.sandboxShip(100).karyoku, 51)
  assert.equal(main.sandbox.sandboxShip(101).taiku, 40 + 9)
})

// ---- 远征条件检查 ----

test('远征条件检查：沙盘有人才多一枚可选，选中后就拿它对条件，清空后退回真实舰队', () => {
  resetExpedition({ fleets: FOUR_IDLE_FLEETS })
  const plain = checkWith(null)
  assert.deepEqual([plain.id, plain.name], [2, '第2舰队'])
  assert.doesNotMatch(plain.html, /沙盘/)

  const beside = checkWith(3, [1, 2, 3])
  assert.equal(beside.id, 3)
  assert.match(beside.html, /<span class="fs" data-deck="-1">沙盘<i>3 舰<\/i><\/span>/)

  const chosen = checkWith(-1, [1, 2, 3])
  assert.deepEqual([chosen.id, chosen.name], [-1, '沙盘'])
  assert.match(chosen.html, /<span class="fs on" data-deck="-1">沙盘/)
  assert.equal((chosen.html.match(/class="fs on/g) ?? []).length, 1, '同时亮了两支')
  assert.doesNotMatch(chosen.html, /正在远征|正在出击/)

  const emptied = checkWith(-1, [])
  assert.equal(emptied.id, 2)
  assert.doesNotMatch(emptied.html, /沙盘/)
})
