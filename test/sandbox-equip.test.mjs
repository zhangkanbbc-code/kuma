// 沙盘换装备的界面：展开行里的控件，与装备浮层挑一件之后的落点。
//
// 跑真的 sandbox-equip 与 sandbox-fleet；没有浏览器，document 只给用得上的几样：
// 元素照选择器记住自己、收监听，点哪一行由用例说。排版与焦点不在这里验。
import assert from 'node:assert/strict'
import test from 'node:test'
import { sandboxItem } from '../dist/shared/sandbox-loadout.js'
import { runtimeHost } from '../scripts/lib/player-view-runtime.mjs'
import { crossWindowRuntime } from './fixtures/cross-window-runtime.mjs'

let focused = null
class FakeElement {
  constructor() {
    this.children = new Map(); this.listeners = []; this.style = {}; this.value = ''; this.innerHTML = ''
    const names = new Set()
    this.classList = {
      add: (name) => names.add(name), remove: (name) => names.delete(name), contains: (name) => names.has(name),
      toggle: (name, on) => (on ? names.add(name) : names.delete(name)),
    }
  }
  querySelector(selector) {
    if (selector === '.sp-row.now') return null
    if (!this.children.has(selector)) this.children.set(selector, new FakeElement())
    return this.children.get(selector)
  }
  querySelectorAll() { return [] }
  addEventListener(type, cb) { this.listeners.push([type, cb]) }
  appendChild(child) { this.last = child }
  getBoundingClientRect() { return { left: 10, top: 10, bottom: 30, right: 200 } }
  contains() { return false }
  focus() { focused = this }
  async fire(type, target) {
    for (const [name, cb] of this.listeners) if (name === type) cb({ target, isComposing: false, preventDefault() {} })
    await new Promise((resolve) => setImmediate(resolve))
  }
}

const observers = []
const byId = new Map()
globalThis.document = Object.assign(new FakeElement(), {
  body: new FakeElement(), createElement: () => new FakeElement(), getElementById: (id) => byId.get(id) ?? null,
})
globalThis.window = Object.assign(new FakeElement(), { innerHeight: 900, innerWidth: 900 })
globalThis.MutationObserver = class { constructor(cb) { this.cb = cb; observers.push(this) } observe() {} disconnect() {} }

const item = (name, type2, over = {}) => ({ name, iconId: 1, type0: 0, type2, distance: 0, tyku: 0, saku: 0, baku: 0, tais: 0, houk: 0, houm: 0, houg: 0, raig: 0, souk: 0, ...over })
const ITEMS = { 1: item('主炮', 1), 2: item('高角炮', 1), 3: item('水侦', 10, { distance: 5 }), 4: item('机铳', 21), 5: item('未持有的鱼雷', 5) }
const RAW = {
  api_mst_ship: [{ api_id: 10, api_stype: 3, api_ctype: 1 }],
  api_mst_stype: [{ api_id: 3, api_equip_type: { 1: 1, 5: 1, 10: 1, 21: 1 } }],
  api_mst_slotitem: Object.entries(ITEMS).map(([id, one]) => ({ api_id: Number(id), api_type: [0, 0, one.type2, 0, 0] })),
  api_mst_slotitem_equiptype: [{ api_id: 1, api_name: '小口径主砲' }],
  api_mst_equip_exslot: [21],
  api_mst_equip_exslot_ship: { 2: { api_ship_ids: { 10: 1 }, api_req_level: 7 } },
}

const setup = () => {
  observers.length = 0
  byId.clear()
  const runtime = crossWindowRuntime()
  const { kernel } = runtime.renderer()
  const { mg } = kernel
  let release = null
  const gate = { hold: false }
  const kernelWithMaster = {
    ...kernel,
    queryMasterRaw: () => (gate.hold ? new Promise((resolve) => { release = () => resolve({ data: RAW }) }) : Promise.resolve({ data: RAW })),
  }
  const localization = { entityNamePlain: (_domain, _id, name) => name }
  const host = runtimeHost({ './kernel': kernelWithMaster, '../kernel': kernelWithMaster, '../localization': localization, './localization': localization })
  Object.assign(mg, {
    ships: Object.fromEntries([100, 101].map((id) => [id, {
      id, shipId: 10, slot: [11, 12, -1, -1, -1], slotEx: id === 100 ? 13 : 0, onslot: [0, 1, 0, 0, 0],
      karyoku: 0, raisou: 0, taiku: 0, soukou: 0, kaihi: 0, taisen: 0, sakuteki: 0, soku: 10,
    }])),
    slotitems: {
      11: { mstId: 1, level: 3, alv: 0 }, 12: { mstId: 3, level: 0, alv: 5 }, 13: { mstId: 2, level: 7, alv: 0 },
      14: { mstId: 4, level: 0, alv: 0 }, 15: { mstId: 2, level: 0, alv: 0 },
    },
    master: { ready: true, slotitems: ITEMS, ships: { 10: { stype: 3, ctype: 1, sortId: 1, slotNum: 2, soku: 10, maxEq: [0, 1] } } },
  })
  const sandbox = host.load('src/renderer/sandbox-fleet.ts')
  const equip = host.load('src/renderer/modules/sandbox-equip.ts')
  sandbox.sandboxAdd(100)
  sandbox.sandboxAdd(101)
  const root = new FakeElement()
  root.classList.add('active')
  let renders = 0
  equip.bindSandboxEquip(root, () => { renders += 1 })
  const loadout = (id) => sandbox.sandboxLoadoutOf(mg.ships[id])
  /** 某艘舰某一格上的控件。closest 只认它自己身上有的那几样 */
  const control = (rosterId, dataset, value) => Object.assign(new FakeElement(), {
    dataset, value,
    closest: (selector) => {
      if (selector === '[data-sand-ship]') return { dataset: { sandShip: `${rosterId}` } }
      const key = selector.slice(6, -1).replace(/-(\w)/g, (_all, letter) => letter.toUpperCase())
      return key in dataset ? control(rosterId, dataset, value) : null
    },
  })
  const picker = () => document.body.last
  const rows = () => [...picker().querySelector('.sp-list').innerHTML.matchAll(/data-sp="(\d+)"[\s\S]*?<b>([^<]*)<\/b>(?:<em class="star">★(\d+)<\/em>)?[\s\S]*?<i>([^<]*)<\/i>/g)]
    .map(([, index, name, star, owned]) => ({ index: Number(index), name, star: Number(star ?? 0), owned }))
  const choose = (index) => picker().fire('click', { closest: (selector) => (selector === '[data-sp]' ? { dataset: { sp: `${index}` } } : null) })
  const showAll = () => picker().fire('click', { closest: (selector) => (selector === '[data-sp-type]' ? { dataset: { spType: '0' } } : null) })
  return { runtime, mg, sandbox, equip, root, control, loadout, picker, rows, choose, showAll, gate, release: () => release(), renders: () => renders }
}

test('控件的 id 带舰号，两艘都展开时不重；熟练度只给飞机，补强没开就没有那一格', () => {
  const { mg, equip } = setup()
  const html = equip.sandboxEquipHtml(mg.ships[100]) + equip.sandboxEquipHtml(mg.ships[101])
  const ids = [...html.matchAll(/ id="([^"]+)"/g)].map(([, id]) => id)
  assert.equal(new Set(ids).size, ids.length, `id 重了：${ids}`)
  assert.ok(ids.includes('sand-star-100-0') && ids.includes('sand-star-101-0'))
  // 重画后按 id 找回焦点；没有 id 的会按格号落到页面上第一艘，再按一下改的就是别的舰
  const controls = html.match(/<(?:button|select)[^>]*data-sand-(?:pick|star|alv|empty)=[^>]*>/g)
  assert.ok(controls.length > 8)
  for (const tag of controls) assert.match(tag, / id="sand-/, tag)
  assert.equal((equip.sandboxEquipHtml(mg.ships[100]).match(/data-sand-alv=/g) ?? []).length, 1)
  assert.equal((equip.sandboxEquipHtml(mg.ships[100]).match(/补强/g) ?? []).length, 1)
  assert.doesNotMatch(equip.sandboxEquipHtml(mg.ships[101]), /补强/)
})

test('卸到一件不剩，还原按钮还在', () => {
  const { mg, equip, sandbox } = setup()
  assert.doesNotMatch(equip.sandboxEquipHtml(mg.ships[101]), /data-sand-restore/)
  sandbox.sandboxSetItem(101, 0, null)
  sandbox.sandboxSetItem(101, 1, null)
  assert.match(equip.sandboxEquipHtml(sandbox.sandboxShip(101)), /data-sand-restore/)
})

test('点第 2 格挑一件，换的就是那艘舰的第 2 格；没有的装备也能选', async () => {
  const { root, control, rows, choose, showAll, loadout, picker, renders } = setup()
  const slot = new FakeElement()
  byId.set('sand-pick-101-1', slot)
  await root.fire('click', control(101, { sandPick: '1' }))
  assert.ok(picker().classList.contains('open'))
  await showAll()
  const torpedo = rows().find((row) => row.name === '未持有的鱼雷')
  assert.equal(torpedo.owned, '未持有')
  await choose(torpedo.index)
  assert.deepEqual(loadout(101).slots, [sandboxItem(1, 3), sandboxItem(5)])
  assert.deepEqual(loadout(100).slots, [sandboxItem(1, 3), sandboxItem(3, 0, 5)])
  assert.ok(!picker().classList.contains('open'))
  assert.equal(renders(), 1)
  assert.equal(focused, slot, '焦点没回到刚才那一格')

  focused = null
  await root.fire('click', control(101, { sandEmpty: '1' }))
  assert.equal(loadout(101).slots[1], null)
  assert.equal(focused, slot, '卸下之后焦点没留在同一格')
})

test('补强格只列补强装得上的，单件特许的从改修下限起', async () => {
  const { root, control, rows, showAll } = setup()
  await root.fire('click', control(100, { sandPick: '2' }))
  await showAll()
  assert.deepEqual(rows().map(({ name, star }) => [name, star]), [['高角炮', 7], ['机铳', 0]])
})

test('补强格的改修压不过下限，下拉写回实际的数；常规格随便改', async () => {
  const { root, control, loadout } = setup()
  const select = new FakeElement()
  byId.set('sand-star-100-2', select)
  select.value = '2'
  await root.fire('change', control(100, { sandStar: '2' }, '2'))
  assert.equal(loadout(100).ex.lv, 7)
  assert.equal(select.value, '7')
  await root.fire('change', control(100, { sandStar: '2' }, '9'))
  assert.equal(loadout(100).ex.lv, 9)
  await root.fire('change', control(100, { sandStar: '0' }, '1'))
  await root.fire('change', control(100, { sandAlv: '1' }, '7'))
  assert.deepEqual(loadout(100).slots, [sandboxItem(1, 1), sandboxItem(3, 0, 7)])
})

test('改补强的改修时主数据还没读到，等的工夫把它卸了，就不再装回去', async () => {
  const { root, control, loadout, gate, release } = setup()
  gate.hold = true
  await root.fire('change', control(100, { sandStar: '2' }, '9'))
  await root.fire('click', control(100, { sandEmpty: '2' }))
  release()
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(loadout(100).ex, null)
})

test('点开后主数据还没读完就切走，读完也不弹出来', async () => {
  const { root, control, picker, gate, release } = setup()
  await root.fire('click', control(101, { sandPick: '0' }))
  document.fire('pointerdown', new FakeElement())
  assert.ok(!picker().classList.contains('open'))
  gate.hold = true
  await root.fire('click', control(101, { sandPick: '0' }))
  root.classList.remove('active')
  release()
  await new Promise((resolve) => setImmediate(resolve))
  assert.ok(!picker().classList.contains('open'))
})

test('切到别的面板、或她被移出沙盘，浮层自己收', async () => {
  const { root, control, picker, sandbox, runtime } = setup()
  await root.fire('click', control(101, { sandPick: '0' }))
  root.classList.remove('active')
  for (const observer of observers) observer.cb()
  assert.ok(!picker().classList.contains('open'), '切走之后浮层还盖在别的面板上')

  root.classList.add('active')
  await root.fire('click', control(101, { sandPick: '0' }))
  assert.ok(picker().classList.contains('open'))
  sandbox.sandboxRemove(101)
  runtime.flush()
  assert.ok(!picker().classList.contains('open'), '人都移走了浮层还开着')
})
