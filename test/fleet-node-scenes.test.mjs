// 编队的地图节点小动画（维护者 2026-11-30 从「看看地图实际作战地图交互元素还有什么是可以加进编队的」的候选里勾的）：
// 涡潮、洋上补给、资源点与扬陆、战斗粮食。涡潮那一下游戏只给损失量，各舰油弹要等下一次舰队刷新才到，所以只演漩涡与「−N」。
// 这里测三层：进点报文存成结构化的 gains / happening（完整 store）、五样的编排（shared/air-raid）、ru.ts 里什么时候演（nodeScenesDue）
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

import { buildSync } from 'esbuild'
import { runtimeHost } from '../scripts/lib/player-view-runtime.mjs'

const require = createRequire(import.meta.url)
const ROOT = fileURLToPath(new URL('..', import.meta.url))
const air = require(path.join(ROOT, 'dist', 'shared', 'air-raid.js'))
const STAGE = { width: 760, height: 280 }

// ---- 进点报文 → 节点记录 ----
test('进点报文：拿到的资源（api_usemst 4）与道具、涡潮丢的，结构化地记进这一格；没有的整个不写', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kuma-node-scenes-'))
  try {
    const source = fs.readFileSync(path.join(ROOT, 'src', 'main', 'mg', 'store.ts'), 'utf8')
    const isolated = source
      .replace("import ledger from './ledger'", 'const ledger = new Proxy({}, { get: () => () => undefined })')
      .replace("import { getLode } from '../lode'", 'const getLode = () => null')
      .replace("import { recordAbyssVoiceSightings } from '../abyss-voice-sightings'", 'const recordAbyssVoiceSightings = () => {}')
    assert.notEqual(isolated, source)
    const outfile = path.join(dir, 'store.cjs')
    buildSync({ stdin: { contents: isolated, loader: 'ts', resolveDir: path.join(ROOT, 'src', 'main', 'mg') }, outfile, bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent' })
    const store = require(outfile)
    store.handle('/kcsapi/api_req_map/start', { api_maparea_id: 1, api_mapinfo_no: 2, api_no: 1, api_event_id: 2, api_itemget: [{ api_usemst: 4, api_id: 1, api_getcount: 40 }, { api_usemst: 5, api_id: 10, api_getcount: 1 }] }, { api_deck_id: '1' }, 100)
    store.handle('/kcsapi/api_req_map/next', { api_no: 2, api_event_id: 3, api_happening: { api_mst_id: 2, api_count: 30, api_dentan: 1 } }, {}, 200)
    store.handle('/kcsapi/api_req_map/next', { api_no: 3, api_event_id: 6 }, {}, 300)
    const nodes = store.getState().sortie.nodes
    assert.deepEqual(nodes[0].gains, [{ kind: 'material', id: 1, count: 40 }, { kind: 'item', id: 10, count: 1 }])
    assert.equal(nodes[0].happening, undefined)
    assert.deepEqual(nodes[1].happening, { id: 2, count: 30, dentan: true })
    assert.equal(nodes[1].gains, undefined)
    assert.ok(!('gains' in nodes[2]) && !('happening' in nodes[2]), '什么都没有的格不写这两个键')
    assert.match(nodes[1].note, /涡潮 弹药 -30/, '原来那句文字说明照旧')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

// ---- 编排 ----
test('涡潮：列表中间三圈漩涡转着缩进去，丢的那种资源「−N」从中间飘起淡出', () => {
  const plan = air.whirlpoolPlan(STAGE, { id: 1, count: 25 })
  const rings = plan.actors.filter((a) => a.kind === 'swirl')
  assert.equal(rings.length, 3)
  for (const r of rings) {
    assert.ok(r.frames.every((f) => f.x === STAGE.width / 2 && f.y === STAGE.height / 2), '在列表中间')
    assert.ok(r.frames.at(-1).rotate < -360, '转着')
    assert.ok(r.frames.at(-1).scale < r.frames[0].scale, '缩进去')
    assert.equal(r.frames.at(-1).opacity, 0)
  }
  const chip = plan.actors.find((a) => a.kind === 'chip')
  assert.deepEqual(chip.icon, { kind: 'material', id: 1 })
  assert.equal(chip.text, '−25')
  assert.ok(chip.frames.at(-1).y < chip.frames[0].y && chip.frames.at(-1).opacity === 0, '飘起淡出')
})

test('洋上补给：补给舰那一行沿左缘往每一艘被补给的舰送三个小点、到了冒一个圈；补给舰自己那一行不送', () => {
  const plan = air.supplyPlan(STAGE, 60, [60, 110, 160])
  const dots = plan.actors.filter((a) => a.kind === 'supply-dot')
  const pops = plan.actors.filter((a) => a.kind === 'pop')
  assert.equal(dots.length, 6)
  assert.deepEqual(pops.map((p) => p.frames[0].y), [110, 160])
  for (const d of dots) {
    assert.equal(d.frames[0].y, 60, '从补给舰那一行出发')
    assert.ok([110, 160].includes(d.frames.at(-1).y))
    assert.ok(d.frames.every((f) => f.x === d.frames[0].x), '沿一条竖线')
  }
  for (const p of pops) {
    const arrive = Math.max(...dots.filter((d) => d.frames.at(-1).y === p.frames[0].y).map((d) => d.delay + d.duration))
    assert.equal(p.delay, arrive, '最后一个小点到了才冒圈')
  }
})

test('资源点：拿到的一枚枚从右边飘进旗舰那一行，带图标与「+N」，前后错开 0.16 秒', () => {
  const plan = air.gainsPlan(STAGE, 70, [{ kind: 'material', id: 3, count: 50 }, { kind: 'item', id: 10, count: 1 }])
  assert.deepEqual(plan.actors.map((a) => [a.text, a.icon, a.delay]), [['+50', { kind: 'material', id: 3 }, 0], ['+1', { kind: 'item', id: 10 }, 160]])
  for (const c of plan.actors) {
    assert.ok(c.frames[0].x > STAGE.width && c.frames.at(-1).x < STAGE.width * 0.5, '从右边飘进来')
    assert.equal(c.frames.at(-2).y, 70, '落到旗舰那一行')
    assert.deepEqual([c.frames[0].opacity, c.frames.at(-1).opacity], [0, 0])
  }
})

test('扬陆：那几行各放一个物资箱往右边飘走；战斗粮食：那几行冒出一个小饭团、弹一下往上飘着淡出', () => {
  const land = air.landingPlan(STAGE, [50, 150])
  assert.equal(land.actors.length, 2)
  assert.deepEqual(land.actors.map((a) => a.delay), [0, 120])
  for (const c of land.actors) {
    assert.equal(c.kind, 'crate')
    assert.ok(c.frames[0].x < STAGE.width * 0.5 && c.frames.at(-1).x > STAGE.width, '往右飘走')
  }
  const meal = air.rationPlan(STAGE, [40, 90, 140])
  assert.deepEqual(meal.actors.map((a) => a.kind), ['onigiri', 'onigiri', 'onigiri'])
  for (const o of meal.actors) {
    assert.ok(Math.max(...o.frames.map((f) => f.scale)) > 1, '弹一下')
    assert.ok(o.frames.at(-1).y < o.frames[0].y && o.frames.at(-1).opacity === 0, '往上飘着淡出')
  }
  assert.equal(air.rationPlan(STAGE, []).actors.length, 0)
})

// ---- ru.ts：什么时候演 ----
const harness = ({ nodes, ageMs = 0, hitShake = true, shown = 1, practice = false } = {}) => {
  const sortie = { active: true, practice, startTs: 1795881566154, updatedTs: Date.now() - ageMs, nodes }
  const mg = {
    sortie,
    ships: { 11: { id: 11, slot: [901, -1], slotEx: 0 }, 12: { id: 12, slot: [902], slotEx: 903 }, 13: { id: 13, slot: [], slotEx: 0 } },
    slotitems: { 901: { mstId: 2 }, 902: { mstId: 3 }, 903: { mstId: 68 } },
    master: { slotitems: { 2: { type2: 1 }, 3: { type2: 2 }, 68: { type2: 24 } } },
  }
  const flags = { hitShake }
  const { api } = runtimeHost().extract('src/renderer/modules/ru.ts', ['nodeScenesDue'], {
    mg,
    hitShakeEnabled: () => flags.hitShake,
    document: { visibilityState: 'visible' },
    shipInSortie: (id) => [11, 12, 13].includes(id),
    shownFleetId: shown,
    // 司令部退避名单（kernel.escapedInSortie）：这份护栏里没人退避；退避舰不放物资箱钉在 test/sortie-escape
    escapedInSortie: () => null,
  })
  return { due: api.nodeScenesDue, sortie }
}
const fleet1 = { id: 1, ships: [11, 12, 13, -1] }

test('接线：进了新的一格按实况演——涡潮、洋上补给、资源点（飘进旗舰）、扬陆（带大发／运输桶的那几行）；每一格一次', () => {
  const h = harness({ nodes: [{ eventId: 2, gains: [{ kind: 'material', id: 1, count: 40 }] }] })
  assert.deepEqual(h.due(fleet1), [{ kind: 'gains', target: 11, gains: [{ kind: 'material', id: 1, count: 40 }] }])
  assert.deepEqual(h.due(fleet1), [], '同一格不再演')
  h.sortie.nodes.push({ eventId: 3, happening: { id: 2, count: 30, dentan: false } })
  assert.deepEqual(h.due(fleet1), [{ kind: 'whirlpool', loss: { id: 2, count: 30 } }])
  h.sortie.nodes.push({ eventId: 6, offshoreSupply: { supplyShip: 13, givenShips: [11, 12, 13], useNum: 2 } })
  assert.deepEqual(h.due(fleet1), [{ kind: 'supply', from: 13, to: [11, 12, 13] }])
  h.sortie.nodes.push({ eventId: 9 })
  assert.deepEqual(h.due(fleet1), [{ kind: 'landing', from: [12] }], '补强增设里的大发也算')
  h.sortie.nodes.push({ eventId: 6 })
  assert.deepEqual(h.due(fleet1), [], '无事点')
  const noCarrier = harness({ nodes: [{ eventId: 9 }] })
  const fleetNoLanding = { id: 1, ships: [11, 13] }
  assert.deepEqual(noCarrier.due(fleetNoLanding), [{ kind: 'landing', from: [11] }], '都没带运输装备：旗舰放')
  assert.deepEqual(harness({ nodes: [{ eventId: 3, happening: { id: 1, count: 0, dentan: true } }] }).due(fleet1), [], '电探把损失减到 0')
})

test('接线：战斗粮食要等舰船报文确认吃了饭的那几艘，另起一次；旧的、演习、开关关着、不是出击那一队都不演', () => {
  const h = harness({ nodes: [{ eventId: 4 }] })
  assert.deepEqual(h.due(fleet1), [])
  h.sortie.nodes[0].rationShips = [11, 13]
  assert.deepEqual(h.due(fleet1), [{ kind: 'ration', ships: [11, 13] }], '确认到了再演')
  assert.deepEqual(h.due(fleet1), [])
  const node = [{ eventId: 2, gains: [{ kind: 'material', id: 1, count: 40 }] }]
  assert.deepEqual(harness({ nodes: node, ageMs: 16_000 }).due(fleet1), [], '旧的（重开 kuma）')
  assert.deepEqual(harness({ nodes: node, practice: true }).due(fleet1), [], '演习')
  assert.deepEqual(harness({ nodes: node, hitShake: false }).due(fleet1), [], '被弹动画关着')
  assert.deepEqual(harness({ nodes: node }).due({ id: 2, ships: [21] }), [], '眼前不是出击那一队')
  assert.deepEqual(harness({ nodes: node, shown: 2 }).due(fleet1), [], 'DOM 里还是别的队')
  assert.deepEqual(harness({ nodes: [] }).due(fleet1), [], '还没进格')
})

test('render 里地图节点的小动画和 MVP 一样排到下一帧（提交之后）演（文本护栏）', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'modules', 'ru.ts'), 'utf8')
  const body = src.slice(src.indexOf('const render = (force = false) =>'))
  const at = (s) => {
    const i = body.indexOf(s)
    assert.ok(i >= 0, s)
    return i
  }
  assert.ok(at('shownFleetId = ') < at('nodeScenesDue('))
  assert.ok(at('nodeScenesDue(') < at('requestAnimationFrame(() => {'))
  assert.ok(at('requestAnimationFrame(() => {') < at('playNodeScenes(mvpList, nodeScenes, airIconHtml)'))
  assert.ok(at('playNodeScenes(mvpList, nodeScenes, airIconHtml)') < at("if (!commitPaneHtml(pane, 'ru', html)) return"))
})
