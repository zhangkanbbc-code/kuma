import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { mock } from 'node:test'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

import { build, buildSync } from 'esbuild'

import {
  syntheticExpeditionPack,
  syntheticKcwikiPack,
  syntheticLocalizationPack,
  syntheticPoiPack,
  syntheticQuestPack,
} from './fixtures/quest-lodes.mjs'
import { questEntityMaster } from './fixtures/quest-entity-master.mjs'

// 体检 10-14：被测的 quest-counter 内部直接取 Date.now()（resetExpiredProgress 等），本文件又在顶层用 Date.now() 造状态；
// 跑测试时恰好跨过 JST 05:00 就确定性变红 9 条（周一 05:00 再加 5 条、每月 1 日 05:00 再加 3 条）。
// 整份测试把 Date 冻结在一个不贴任何重置线的时刻（周三中午、月中、季中）；只冻结 Date，不碰定时器。
mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-10-14T12:00:00+09:00') })
import battleModule from '../dist/main/mg/battle.js'

const { mergeNight, parseBattle } = battleModule

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kuma-quest-counter-rules-'))
const output = path.join(tempDir, 'quest-counter-rules.cjs')
buildSync({
  entryPoints: [fileURLToPath(new URL('../src/main/mg/quest-counter-rules.ts', import.meta.url))],
  outfile: output,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  logLevel: 'silent',
})
const require = createRequire(import.meta.url)
const rules = require(output)
const lodeUrls = {
  quests: new URL('../assets/lodes/quests-scn.json', import.meta.url),
  localization: new URL('../assets/lodes/kcwiki-localization.json', import.meta.url),
  requirements: new URL('../assets/lodes/kcwiki-quest-req.json', import.meta.url),
  poi: new URL('../assets/lodes/poi-quest-goal.json', import.meta.url),
  expedition: new URL('../assets/lodes/kcwiki-expedition.json', import.meta.url),
}
const usingFullLodes = process.env.KUMA_TEST_FORCE_SYNTHETIC !== '1'
  && Object.values(lodeUrls).every((url) => fs.existsSync(url))
const loadLode = (url, fallback) => (
  usingFullLodes ? JSON.parse(fs.readFileSync(url, 'utf8')) : fallback
)
const questPack = loadLode(lodeUrls.quests, syntheticQuestPack)
const localizationPack = loadLode(lodeUrls.localization, syntheticLocalizationPack)
const kcwikiRequirementsPack = loadLode(lodeUrls.requirements, syntheticKcwikiPack)
const poiQuestPack = loadLode(lodeUrls.poi, syntheticPoiPack)
const expeditionPack = loadLode(lodeUrls.expedition, syntheticExpeditionPack)
const questLode = questPack.data
const localizationLode = localizationPack.data
// 与主进程同源：zh + ja + 历史别名（展示名改直译系后，kcQuests 文本仍写旧译）
const equipTypeIds = rules.buildEquipTypeNameIndex(localizationLode.entities.equipType)
const engineOutput = path.join(tempDir, 'quest-counter.cjs')
// 入口是**装配层**：这条用例要的是「线上那台引擎接线之后的行为」，
// 所以照旧把 electron/矿脉/账本/状态四样换成假的，从 ipcMain 那两个口取状态。
// 引擎本体不带 electron 的这件事，由下面 'the engine bundles and runs outside Electron' 单独钉。
await build({
  entryPoints: [fileURLToPath(new URL('../src/main/mg/quest-counter-host.ts', import.meta.url))],
  outfile: engineOutput,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  logLevel: 'silent',
  plugins: [{
    name: 'quest-counter-harness',
    setup(build) {
      const virtual = (filter, name) => build.onResolve(
        { filter },
        () => ({ path: name, namespace: 'quest-counter-harness' }),
      )
      virtual(/^electron$/, 'electron')
      virtual(/^\.\.\/lode$/, 'lode')
      virtual(/^\.\/ledger$/, 'ledger')
      virtual(/^\.\/store$/, 'store')
      build.onLoad(
        { filter: /.*/, namespace: 'quest-counter-harness' },
        ({ path: moduleName }) => {
          const modules = {
            electron: `
              export const BrowserWindow = { getAllWindows: () => globalThis.__qpWindows ?? [] }
              export const ipcMain = {
                handle: (name, handler) => { globalThis.__qpHandlers[name] = handler }
              }
            `,
            lode: `
              export const getLode = (id) => globalThis.__qpLodes[id] ?? null
            `,
            ledger: `
              export default {
                loadQuestProgress: () => ({}),
                loadSnapshot: () => globalThis.__qpSnapshot ?? null,
                saveQuestProgress: () => {},
                deleteQuestProgress: () => {},
              }
            `,
            store: `
              export const getState = () => globalThis.__qpStore
            `,
          }
          return { contents: modules[moduleName], loader: 'js' }
        },
      )
    },
  }],
})
globalThis.__qpHandlers = {}
globalThis.__qpLodes = {
  'quests-scn': questPack,
  'kcwiki-localization': localizationPack,
  'kcwiki-quest-req': kcwikiRequirementsPack,
  'poi-quest-goal': poiQuestPack,
  'kcwiki-expedition': expeditionPack,
}
globalThis.__qpSnapshot = {
  body: {
    api_mst_ship: [
      { api_id: 20, api_name: '軽巡A', api_stype: 3, api_soku: 10, api_sortno: 1 },
      { api_id: 21, api_name: '駆逐A', api_stype: 2, api_soku: 10, api_sortno: 2 },
      { api_id: 22, api_name: '駆逐B', api_stype: 2, api_soku: 10, api_sortno: 3 },
      { api_id: 23, api_name: '駆逐C', api_stype: 2, api_soku: 10, api_sortno: 4 },
      { api_id: 30, api_name: '鳳翔', api_stype: 7, api_soku: 10, api_sortno: 5 },
      { api_id: 628, api_name: 'Fletcher Mk.II', api_stype: 2, api_soku: 10, api_sortno: 6, api_sort_id: 32511 },
      { api_id: 2001, api_name: '美艦A', api_stype: 9, api_soku: 5, api_sortno: 7, api_sort_id: 32512 },
      { api_id: 2002, api_name: '澳艦A', api_stype: 9, api_soku: 5, api_sortno: 8, api_sort_id: 38501 },
      { api_id: 900, api_name: '敵空母A', api_stype: 11, api_sortno: 0 },
      { api_id: 901, api_name: '敵空母B', api_stype: 7, api_sortno: 0 },
      { api_id: 1530, api_name: '潜水ヨ級', api_stype: 13, api_sortno: 0 },
      { api_id: 1532, api_name: '潜水カ級', api_stype: 13, api_sortno: 0 },
      { api_id: 1776, api_name: '空母ヲ級', api_stype: 11, api_sortno: 0 },
      { api_id: 2310, api_name: '軽母ヌ級 elite', api_stype: 7, api_sortno: 0 },
    ],
    api_mst_slotitem: [
      { api_id: 10, api_name: '12.7cm連装高角砲', api_type: [1, 2, 4, 16, 0] },
      { api_id: 11, api_name: '15.2cm単装砲', api_type: [1, 2, 4, 4, 0] },
      { api_id: 20, api_name: '零式艦戦21型', api_type: [3, 5, 6, 6, 11] },
      { api_id: 19, api_name: '九六式艦戦', api_type: [3, 5, 6, 6, 11] },
    ],
    api_mst_slotitem_equiptype: [],
    api_mst_useitem: [],
    api_mst_mission: [
      { api_id: 37, api_disp_no: '37', api_name: '東京急行' },
      { api_id: 38, api_disp_no: '38', api_name: '東京急行(弐)' },
    ],
    api_mst_stype: [],
  },
}
globalThis.__qpStore = {
  player: {
    questsTs: Date.now(),
    questActiveTs: Date.now(),
    quests: {
      103: { no: 103, state: 2, type: 1, category: 1, title: '水雷战队', progressFlag: 0 },
      201: { no: 201, state: 2, type: 1, category: 2, title: '击破敌舰队！', progressFlag: 0 },
      210: { no: 210, state: 2, type: 1, category: 2, title: '十场战斗', progressFlag: 1 },
      211: { no: 211, state: 2, type: 1, category: 2, title: '击沉敌方空母', progressFlag: 0 },
      214: { no: 214, state: 2, type: 2, category: 2, title: 'あ号作战', progressFlag: 0 },
      217: { no: 217, state: 1, type: 0, category: 2, title: '击沉敌方空母！', progressFlag: 0 },
      220: { no: 220, state: 1, type: 2, category: 2, title: 'い号作战', progressFlag: 0 },
      226: { no: 226, state: 2, type: 2, category: 2, title: '南西诸岛制海权', progressFlag: 0 },
      228: { no: 228, state: 1, type: 2, category: 2, title: '海上护卫战', progressFlag: 0 },
      230: { no: 230, state: 1, type: 1, category: 2, title: '压制敌方潜水舰！', progressFlag: 0 },
      410: { no: 410, state: 2, type: 1, category: 4, title: '南方运输', progressFlag: 0 },
      504: { no: 504, state: 2, type: 1, category: 6, title: '舰队酒保节', progressFlag: 1 },
      626: { no: 626, state: 2, type: 4, category: 6, title: '零战任务', progressFlag: 0 },
      920: { no: 920, state: 2, type: 1, category: 2, title: '美英澳荷舰队', progressFlag: 0 },
    },
    decks: [
      { id: 1, name: '第一舰队', ships: [1000, 1001, 1002, 1003], mission: [0, 0, 0, 0] },
      { id: 2, name: '第二舰队', ships: [1004, 1001, 1002, 1003], mission: [1, 37, 0, 0] },
      { id: 3, name: '多国舰队', ships: [2000, 2001, 2002], mission: [0, 0, 0, 0] },
    ],
    ships: {
      1000: { id: 1000, shipId: 30, lv: 80, slot: [200] },
      1001: { id: 1001, shipId: 21, lv: 50 },
      1002: { id: 1002, shipId: 22, lv: 50 },
      1003: { id: 1003, shipId: 23, lv: 50 },
      1004: { id: 1004, shipId: 20, lv: 80 },
      2000: { id: 2000, shipId: 628, lv: 90 },
      2001: { id: 2001, shipId: 2001, lv: 90 },
      2002: { id: 2002, shipId: 2002, lv: 90 },
    },
    slotitems: {
      200: { mstId: 20, level: 0, alv: 5, locked: true },
      201: { mstId: 19, level: 0, alv: 0, locked: false },
      202: { mstId: 20, level: 0, alv: 0, locked: false },
    },
    materials: [10000, 10000, 10000, 10000, 100, 100, 100, 100],
    useitems: {},
  },
  sortie: {
    practice: false,
    mapArea: 1,
    mapNo: 1,
    currentCell: 1,
    deckId: 1,
    nodes: [{ cell: 1, eventId: 4 }],
    battle: {
      prediction: { perfect: false },
      eShips: [
        { mstId: 900, hpEnd: 0, sunk: true },
        { mstId: 901, hpEnd: -2, sunk: true },
        { mstId: 900, hpEnd: 1, sunk: false },
      ],
    },
  },
}
// 把装配层那只分钟级定时器的回调接出来：跨日重播要连「谁去调它」一起验
let minuteTick = null
const realSetInterval = globalThis.setInterval
globalThis.setInterval = (fn, ms, ...rest) => {
  if (ms === 60_000) minuteTick = fn
  return realSetInterval(fn, ms, ...rest)
}
const engine = require(engineOutput)
globalThis.setInterval = realSetInterval

test('当日演习跨 05:00 清计数和旧粗档，受领刷新后从一重计；任务周期不变', () => {
  const oldLodes = globalThis.__qpLodes
  const oldStore = globalThis.__qpStore
  const oldNow = Date.now
  let now = Date.parse('2026-09-07T19:59:59.999Z')
  const samples = [
    { id: 9901, code: 'C9901', daily: true, desc: '演习胜利六次', type: 0, sameDay: true },
    { id: 9902, code: 'Cq1', daily: true, desc: '演习胜利六次', type: 5, sameDay: true },
    { id: 9903, code: 'C9903', desc: '演习胜利六次', type: 0, sameDay: false },
    { id: 9904, code: 'C9904', desc: '当日演习胜利六次', type: 0, sameDay: true },
    { id: 9905, code: 'B9905', memo2: '奖励说明：本日奖励', desc: '演习胜利六次', type: 0, sameDay: false },
    { id: 9906, code: 'Cm1', desc: '同一天演习胜利六次', type: 3, sameDay: true },
    { id: 9907, code: 'Cw1', desc: '本日演习胜利六次', type: 2, sameDay: true },
    { id: 9908, code: 'WC01', daily: true, desc: '演习胜利六次', type: 0, sameDay: true },
  ]
  const player = {
    ...oldStore.player,
    questActiveTs: now, questsTs: now,
    questActiveIds: samples.map(({ id }) => id),
    quests: Object.fromEntries(samples.map(({ id, type }) => [id, { no: id, state: 2, type, progressFlag: 1 }])),
  }
  globalThis.__qpStore = { ...oldStore, player }
  globalThis.__qpLodes = {
    ...oldLodes,
    'quests-scn': { data: Object.fromEntries(samples.map(({ id, code, desc, memo2 }) => [id, { code, desc, memo2 }])) },
    'kcwiki-quest-req': { data: Object.fromEntries(samples.map(({ id, daily }) => [id, { category: 'excercise', times: 6, daily }])) },
    'poi-quest-goal': { data: {} },
  }
  const state = () => globalThis.__qpHandlers['qp:get']()
  const advance = () => engine.onQuestApi('/kcsapi/api_req_practice/battle_result', { api_win_rank: 'S' }, {})
  try {
    Date.now = () => now
    engine.initQuestCounter()
    for (const { id, sameDay } of samples) assert.equal(state().trackers[id].sameDay, sameDay, String(id))
    for (let i = 0; i < 3; i++) advance()
    for (const { id } of samples) assert.deepEqual(state().progress[id], [3], String(id))
    now++ // 05:00:00 JST，旧受领与旧服务器粗档仍停在前一天。
    const crossed = state()
    for (const { id, sameDay } of samples) {
      assert.deepEqual(crossed.progress[id], sameDay ? undefined : [3], String(id))
      assert.equal(Boolean(crossed.serverFloors[id]), !sameDay, String(id))
      assert.equal(crossed.trackers[id].blocked, sameDay ? 'periodStale' : null, String(id))
    }
    advance()
    assert.equal(state().progress[9901], undefined, '旧受领不能把清零计数重新加起来')
    player.questActiveTs = now
    player.questsTs = now
    for (const quest of Object.values(player.quests)) quest.progressFlag = 0
    advance()
    for (const { id, sameDay, type } of samples) {
      assert.deepEqual(state().progress[id], [sameDay ? 1 : 5], String(id))
      assert.equal(player.quests[id].type, type, '任务自身的游戏周期不得被改写')
    }
  } finally {
    for (const { id } of samples) delete state().progress[id]
    Date.now = oldNow
    globalThis.__qpLodes = oldLodes
    globalThis.__qpStore = oldStore
    engine.initQuestCounter()
  }
})

test('待领取的任务单列一种原因：不计数，也不混成「没领取」；上一周期的完成不作数', () => {
  const oldStore = globalThis.__qpStore
  const player = { ...oldStore.player, questActiveTs: Date.now(), quests: structuredClone(oldStore.player.quests) }
  globalThis.__qpStore = { ...oldStore, player }
  const tracker = () => globalThis.__qpHandlers['qp:get']().trackers[504]
  const charge = () => engine.onQuestApi('/kcsapi/api_req_hokyu/charge', {}, { api_id_items: '1' })
  const count = () => globalThis.__qpHandlers['qp:get']().progress[504]
  try {
    engine.initQuestCounter()
    // questActiveIds 有没有都得认：旧快照没有这一格，只剩 state
    for (const activeIds of [null, [201]]) {
      player.questActiveIds = activeIds
      player.quests[504].state = 3
      assert.equal(tracker().blocked, 'completed')
      const before = count()
      charge()
      assert.deepEqual(count(), before, '待领取的任务不该再涨')
      player.quests[504].state = 1
      assert.equal(tracker().blocked, 'notReceived')
    }
    player.quests[504].state = 3
    player.questActiveTs = Date.now() - 3 * 86_400_000
    assert.equal(tracker().blocked, 'periodStale')
  } finally {
    globalThis.__qpStore = oldStore
    engine.initQuestCounter()
  }
})

test.after(() => {
  delete globalThis.__qpHandlers
  delete globalThis.__qpLodes
  delete globalThis.__qpSnapshot
  delete globalThis.__qpStore
  fs.rmSync(tempDir, { recursive: true, force: true })
})

test('跨过 05:00 时主动把受领门的新结论播出去：没有报文会替它触发', () => {
  const oldStore = globalThis.__qpStore
  const oldNow = Date.now
  let now = Date.parse('2026-10-15T04:58:30+09:00') // 游戏日仍是 14 日，与引擎启动同一天
  const player = { ...oldStore.player, questsTs: now, questActiveTs: now, quests: structuredClone(oldStore.player.quests) }
  player.quests[504].state = 3
  const states = []
  globalThis.__qpStore = { ...oldStore, player }
  globalThis.__qpWindows = [{
    isDestroyed: () => false,
    webContents: { send: (channel, payload) => { if (channel === 'qp:state') states.push(payload) } },
  }]
  const minute = () => { now += 60_000; minuteTick() }
  try {
    Date.now = () => now
    engine.initQuestCounter()
    assert.equal(globalThis.__qpHandlers['qp:get']().trackers[504].blocked, 'completed')
    states.length = 0
    minute() // 04:59:30
    assert.equal(states.length, 0, '没跨日就不该每分钟重播整份状态')
    minute() // 05:00:30
    assert.equal(states.length, 1)
    assert.equal(states[0].trackers[504].blocked, 'periodStale')
    minute()
    assert.equal(states.length, 1, '跨一次日只播一次')
  } finally {
    Date.now = oldNow
    globalThis.__qpStore = oldStore
    delete globalThis.__qpWindows
    engine.initQuestCounter()
  }
})

test('base practice quests get local counters even when EO has no tracker', () => {
  assert.deepEqual(
    rules.derivePracticeTasks('Cd1', '今天对其他司令官的舰队发起3次「演习」！', '无论胜负'),
    [{ kind: 'exercise', rank: 0, count: 3 }],
  )
  assert.deepEqual(
    rules.derivePracticeTasks('Cd2', '今天对其他司令官的舰队发起「演习」胜利5次以上！'),
    [{ kind: 'exercise', rank: 4, count: 5 }],
  )
  assert.deepEqual(
    rules.derivePracticeTasks('C32', '使用该舰队在本日演习中获得【S胜利】4次以上！'),
    [{ kind: 'exercise', rank: 6, count: 4 }],
  )
})

test('practice fallback refuses partial counters for composite quests', () => {
  assert.deepEqual(
    rules.derivePracticeTasks(
      'C15',
      '第一舰队演习胜利3次，并在之后将该舰队投入西南诸岛海域出击。',
    ),
    [],
  )
})

test('generic expedition counters distinguish dispatch from successful return', () => {
  assert.deepEqual(
    rules.deriveExpeditionTasks('D1', '舰队出发「远征」！', '任意远征1次'),
    [{ kind: 'action', action: 'expedition_start', label: '派出远征', count: 1 }],
  )
  assert.deepEqual(
    rules.deriveExpeditionTasks('Dw1', '本周「远征」成功30次！'),
    [{ kind: 'expedition', missionId: 0, count: 30 }],
  )
})

test('periodic counters wait for an active-set confirmation in the current reset period', () => {
  const player = globalThis.__qpStore.player
  const current = player.questActiveTs
  const before = globalThis.__qpHandlers['qp:get']().progress[504]
  player.questActiveTs = Date.now() - 2 * 86_400_000
  engine.onQuestApi('/kcsapi/api_req_hokyu/charge', {}, {})
  assert.deepEqual(globalThis.__qpHandlers['qp:get']().progress[504], before)
  player.questActiveTs = current
})

test('only the three generic daily sortie memos derive battle counters', () => {
  assert.deepEqual(
    rules.deriveSortieTasks('Bd1', '出击胜利一次'),
    [{ kind: 'battleWin', rank: 4, count: 1 }],
  )
  assert.deepEqual(
    rules.deriveSortieTasks('Bd3', '十场战斗可完成'),
    [{ kind: 'battleWin', rank: 0, count: 10 }],
  )
  assert.deepEqual(
    rules.deriveSortieTasks('Bd2', '出击一次（失败可完成）'),
    [{ kind: 'battleWin', rank: 0, count: 1 }],
  )
})

test('sortie fallback refuses composite, map-specific, and enemy-type objectives', () => {
  assert.deepEqual(
    rules.deriveSortieTasks('Bw1', '出击36次 进入BOSS点24次 BOSS战胜利12次 S胜6次'),
    [],
  )
  assert.deepEqual(
    rules.deriveSortieTasks('Bd7', '击破「南西群岛海域」任意BOSS点五次'),
    [],
  )
  assert.deepEqual(
    rules.deriveSortieTasks('Bd4', '击沉敌方3艘正规空母或轻空母 日期尾数为3/7/0时出现'),
    [],
  )
})

test('sortie fallback remains limited to the audited three quests', () => {
  const derived = Object.entries(questLode)
    .filter(([, quest]) => rules.deriveSortieTasks(quest.code ?? '', quest.memo2 ?? '').length > 0)
    .map(([id]) => Number(id))
  assert.deepEqual(derived, [201, 210, 216])
})

test('quest counter reports the audited synthetic-master coverage split', () => {
  const state = globalThis.__qpHandlers['qp:get']()
  if (usingFullLodes) {
    // ⚠ 这几个数只在**这份十条舰的合成主数据**下成立，不是真机口径：
    // 自研那几档要拿真实主数据解具名舰/装备/点位，合成主数据下大批规则整条弃用
    // （日志里那串「kuma规则 xxx 跳过」正是护栏在起作用）。真机数字看 packCredit。
    //
    // EO（quest-trackers）2026-08-21 整层退场，原来钉的 eo 163 一并撤销；
    // 它供的那 164 条现在按优先级落回 kcwiki / poi / 自研三层，
    // 所以 kcwiki 与 kuma 两栏都涨了，总数则因为「合成主数据解不出的整条弃用」而下降。
    // 2026-11-25 游戏任务列表核出 2611Cw3＝369，定号后由自研演习规则接住，总数 +1。
    // 2026-12-20 任务页修订：369/381/386 三条限时演习退场 −3；1138 的 poi 写法改对后由自研规则
    // 供给，这份合成主数据里没有 91 式高射装置，整条弃用 −1（真机照常在位）。
    assert.equal(Object.keys(state.trackers).length, 244)
    // 2026-08-20 第二批文案清扫：逐源拆分与源站名号撤出 packCredit（那是发布侧悬停），
    // 审计本身改从 trackers 直接算——覆盖数字仍要逐源钉死，只是不再摆给玩家。
    const split = {}
    for (const tracker of Object.values(state.trackers)) {
      split[tracker.source] = (split[tracker.source] ?? 0) + 1
    }
    // 2026-08-27 接上 kcwiki 的 simple/scrapship：603（原落中文散文兜底）与 609（原落 poi
    // 的 destroy_ship）改由结构化层供规则，kcwiki +2、text −1、poi −1，总数 249 不变。
    // 2026-08-30 近代化改修族：714-717 从文本兜底（都被解成「1 次就满」）改由自研层接住，
    // text −4、kuma +4；718/719 的最上型条件要从主数据查舰级，这份十条舰的合成主数据里
    // 没有最上，两条按纪律整条弃用（日志里那两行「kuma规则 G10/G11 跳过」），kuma −2、
    // 总数 −2。真机主数据下这两条照常在位——见下面那组近代化改修用例，它们自带最上型。
    // 2026-09-11 定号补入四条任务，合成主数据下可解析的自研规则增加两条。
    // 2026-10-16 季节页移出旧任务；本次六条在此合成主数据下仅演习可推导。
    // 2026-11-25 2611Cw3 定号 369，此合成主数据下自研演习规则 +1。
    // 2026-12-20 poi 换读合并后的全量表：313/314 由自研、601/602/618/701/704 由文本兜底改由 poi
    // 供给，判定内容不变（poi +7 −1138，text −5，kuma −2 −3）。
    assert.deepEqual(split, { kcwiki: 148, poi: 31, text: 10, kuma: 55 })
    // 2026-09-15 新增 B217/F143；合成主数据不含北上改三，覆盖数不变，目录增至 650。
    // 2026-10-21 六条定号使目录增至 654，合成主数据下可计数覆盖仍为 247。
    // 维护者裁决 2026-11-15：退场 13 条；此主数据仅失去 359、382 两条演习。
    // 维护者裁决 2026-11-15：两条定号使目录增加 2，此合成主数据可解析演习增加 1。
    // 舰娘百科任务页 2026-11-17 修订：2611Cw2 定号使目录增加 1，此合成主数据可解析演习增加 1。
    // 舰娘百科「任务/最新任务」2026-11-25 修订：秋刀鱼主线 866～868 入目录（+3），
    // 三条都是持有秋刀鱼的条件，此合成主数据下不增可计数覆盖。
    // 2026-11-25 2611Cw3 定号 369：目录 +1，此合成主数据可解析演习 +1。
    // 2026-12-02 2611F1 定号 1110（游戏任务列表核出）：目录 +1，持有秋刀鱼的条件，此合成主数据下不增可计数覆盖。
    // 2026-12-20 任务页修订：7 条退场、4 条圣诞与 B219 补入，B218 定号，目录 649 → 648。
    assert.match(state.packCredit, /精确计数覆盖 244 \/ 648 条/)
    assert.match(state.packCredit, / · 规则更新 \d{4}-\d{2}-\d{2}$/)
    assert.doesNotMatch(state.packCredit, /EO|KCWiki|poi/, '发布侧署名不该回潮')
    return
  }
  assert.match(state.packCredit, new RegExp(`/ ${Object.keys(questLode).length} 条`))
  assert.ok(Object.keys(state.trackers).length >= 10)
})

test('quest rule sources keep KCWiki, poi, kuma, and text in strict priority order', () => {
  const state = globalThis.__qpHandlers['qp:get']()
  assert.equal(state.trackers[410].source, 'kcwiki')
  assert.equal(state.trackers[605].source, 'poi')
  // kuma自研排在两个上游之后、文本兜底之前：342/Cq4 两个上游都没有，落到自研；
  // 601/F1「「建造」舰船1次」2026-12-20 起 poi 收录；文本兜底的样本改取 679/F71。
  assert.equal(state.trackers[342].source, 'kuma')
  assert.equal(state.trackers[601].source, 'poi')
  assert.equal(state.trackers[679].source, 'text')
  // 上游有的，自研一条都不许抢——410 是 kcwiki 的远征任务，正是自研这批的射程之内
  assert.equal(state.trackers[433].source, 'kuma')
  assert.equal(state.trackers[402].source, 'kcwiki')
  // EO（quest-trackers）2026-08-21 整层退场：这个源号不该以任何形式回潮
  assert.ok(
    Object.values(state.trackers).every((tracker) => tracker.source !== 'eo'),
    'EO 已退场，不该再有 source==="eo" 的追踪器',
  )
})

test('quest counter feeds the 881 note into the shared longest-match augmentation', {
  skip: !usingFullLodes,
}, () => {
  const ships = [
    [17, '陽炎', 225],
    [18, '不知火', 226],
    [198, '霰改二', 0],
    [464, '霞改二', 0],
    [470, '霞改二乙', 0],
    [225, '陽炎改', 566],
    [226, '不知火改', 567],
    [566, '陽炎改二', 0],
    [567, '不知火改二', 0],
  ].map(([api_id, api_name, api_aftershipid], index) => ({
    api_id,
    api_name,
    api_aftershipid: `${api_aftershipid}`,
    api_stype: 2,
    api_soku: 10,
    api_sortno: index + 1,
  }))
  try {
    engine.initQuestCounter({ api_mst_ship: ships, api_mst_shipupgrade: [] })
    const goal = globalThis.__qpHandlers['qp:get']().trackers[881].fleetGoal
    assert.deepEqual(goal.groups.map((group) => group.ships), [
      [198],
      [464, 470],
      [225, 566],
      [226, 567],
    ])
    assert.equal(goal.allowOnlyGoalShips, undefined)
  } finally {
    engine.initQuestCounter()
  }
})

test('one expedition result advances a shared alternative slot only once', () => {
  // missionId 由调用方在归约**前**抓好、经 context 传入——归约器处理 mission/result
  // 时会把 deck.mission 清零，事后从 state 读永远是 0，指定远征任务就全都不涨
  engine.onQuestApi(
    '/kcsapi/api_req_mission/result',
    { api_clear_result: 1 },
    { api_deck_id: '2' },
    { expeditionMissionId: 37 },
  )
  assert.deepEqual(globalThis.__qpHandlers['qp:get']().progress[410], [1])
})

test('expedition counting must not read deck.mission after reduction zeroed it', () => {
  // 不带 context（= 归约后 state 里已经没有 missionId）：指定远征不得误涨
  const before = globalThis.__qpHandlers['qp:get']().progress[410]?.[0] ?? 0
  engine.onQuestApi(
    '/kcsapi/api_req_mission/result',
    { api_clear_result: 1 },
    { api_deck_id: '2' },
  )
  assert.equal(globalThis.__qpHandlers['qp:get']().progress[410]?.[0] ?? 0, before)
})

test('2606Cm1 人工规则接住更新后八艘改造链，凑五艘且本日 A 胜三次', () => {
  const oldStore = globalThis.__qpStore
  const oldLodes = globalThis.__qpLodes
  const chains = [
    ['花月', '花月改'], ['桐', '桐改'], ['竹', '竹改'], ['樫', '樫改'],
    ['榧', '榧改'], ['杉', '杉改'], ['潮', '潮改', '潮改二'], ['響', '響改', 'Верный'],
  ]
  const outsiders = ['涼月改', 'Johnston改', 'Samuel B.Roberts Mk.II', '霞改二', '時雨改三', '雪風改二']
  const names = [...chains.flat(), ...outsiders]
  const idOf = (name) => names.indexOf(name) + 1
  const ships = names.map((api_name, index) => {
    const chain = chains.find((entry) => entry.includes(api_name)) ?? [api_name]
    const next = chain[chain.indexOf(api_name) + 1]
    return {
      api_id: index + 1, api_name, api_sortno: index + 1, api_sort_id: index + 1,
      api_stype: 2, api_soku: 10, api_aftershipid: String(next ? idOf(next) : 0),
    }
  })
  const screenshotFleet = ['涼月改', 'Johnston改', 'Samuel B.Roberts Mk.II', 'Верный', '霞改二', '時雨改三', '雪風改二']
  const eligibleFleet = ['花月改', '桐改', '竹改', '樫改', '榧改', '杉改']
  const player = {
    ...oldStore.player,
    quests: { 382: { no: 382, state: 2, type: 3, category: 3, progressFlag: 0 } },
    ships: Object.fromEntries(ships.map((ship) => [ship.api_id, { shipId: ship.api_id, lv: 99 }])),
    decks: [
      { id: 3, ships: screenshotFleet.map(idOf) },
      { id: 2, ships: eligibleFleet.map(idOf) },
    ],
  }
  globalThis.__qpStore = { ...oldStore, player }
  globalThis.__qpLodes = {
    ...oldLodes,
    'quests-scn': { data: {
      ...oldLodes['quests-scn'].data,
      382: questLode[382] ?? { code: '2606Cm1', desc: '于本日内在演习中达成【A判定】胜利3次以上！' },
    } },
  }
  try {
    engine.initQuestCounter({ api_mst_ship: ships, api_mst_shipupgrade: [] })
    const tracker = globalThis.__qpHandlers['qp:get']().trackers[382]
    assert.equal(tracker.source, 'kuma')
    assert.equal(tracker.approx, false)
    assert.equal(tracker.sameDay, true)
    assert.deepEqual(tracker.tasks, [{ kind: 'exercise', rank: 5, count: 3 }])
    assert.equal(tracker.fleetGoal.fleetId, undefined)
    assert.equal(tracker.fleetGoal.groups.length, 1)
    assert.equal(tracker.fleetGoal.groups[0].amount, 5)
    assert.deepEqual(new Set(tracker.fleetGoal.groups[0].ships), new Set(chains.flat().map(idOf)))
    const check = globalThis.__qpHandlers['qp:check-fleet']()[382]
    assert.equal(check.approx, false)
    assert.deepEqual(check.decks, [2], '演习不限制舰队号')
    assert.equal(check.diffs[0].ok, false)
    assert.equal(check.diffs[0].lines[0].current, 1)
    assert.equal(check.diffs[0].lines[0].required, 5)
    assert.match(check.diffs[0].lines[0].issue, /还差 4 艘/)
    assert.equal(check.diffs[1].ok, true)
  } finally {
    globalThis.__qpStore = oldStore
    globalThis.__qpLodes = oldLodes
    engine.initQuestCounter()
  }
})

// 2026-09-08 真实 api_start2 裁剪夹具，计数轴来自修前离线引擎输出。
const gateFixture = JSON.parse(fs.readFileSync(new URL('./fixtures/quest-fleet-gate-master.json', import.meta.url), 'utf8'))
const gateCases = [
  {
    id: 352, code: 'C57', amounts: [1, 4],
    fleets: [
      [false, ['矢矧改二', '早霜', '秋霜', '朝霜']],
      [true, ['矢矧改二', '早霜', '秋霜', '朝霜', '清霜']],
      [true, ['矢矧改二乙', '早霜', '秋霜', '朝霜', '清霜']],
      [false, ['矢矧改', '早霜', '秋霜', '朝霜', '清霜']],
      [false, ['早霜', '矢矧改二', '秋霜', '朝霜', '清霜']],
    ],
  },
  {
    id: 1001, code: 'B194', amounts: [1, 2],
    fleets: [
      [false, ['清霜改二', '霞']],
      [true, ['霞', '清霜改二', '朝霜']], // 清霜不限旗舰；未注明形态者接受素名。
      [true, ['大淀改', '足柄改二', '清霜改二丁']],
      [false, ['清霜改', '霞', '朝霜']],
      [false, ['霞', '朝霜', '大淀']],
    ],
  },
  {
    id: 1017, code: 'B204', amounts: [3],
    fleets: [
      [false, ['早霜', '秋霜']],
      [true, ['早霜', '秋霜', '朝霜']],
      [true, ['清霜改二丁', '早霜改二', '朝霜改二']],
      [false, ['夕雲', '早霜', '秋霜', '朝霜']], // 同夕云型也不能替代四舰之一作旗舰。
      [false, ['早霜', '秋霜', '夕雲']],
    ],
  },
  {
    id: 1160, code: 'F138', amounts: [1, 3],
    fleets: [
      [false, ['飛龍改二', '玉波改二', '涼波改二']],
      [true, ['飛龍改二', '玉波改二', '涼波改二', '風雲改二']],
      [true, ['飛龍改三', '藤波改二', '早波改二', '浜波改二']],
      [false, ['飛龍改二', '玉波改', '涼波改二', '風雲改二']],
      [false, ['飛龍改', '玉波改二', '涼波改二', '風雲改二']],
      [false, ['玉波改二', '飛龍改二', '涼波改二', '風雲改二']],
      [false, ['飛龍改二', '玉波改二', '涼波改二', '風雲改二'], 2],
    ],
  },
  {
    id: 1012, code: 'By14', amounts: [1, 1],
    fleets: [
      [false, ['鵜来']], // 旗舰不能兼占僚舰名额。
      [true, ['鵜来', '占守']],
      [true, ['稲木改', '鵜来改', '占守', '占守改']],
      [false, ['鵜来', '鵜来改', '稲木', '稲木改', '占守']],
      [false, ['鵜来', '占守', '霞']],
      [false, ['占守', '鵜来']],
    ],
  },
]
for (const sample of gateCases) {
  test(`${sample.code} 真实主数据：不合规编成拒绝、合规编成通过，tasks 与修前逐项一致`, () => {
    const oldStore = globalThis.__qpStore
    const oldLodes = globalThis.__qpLodes
    const idOf = (name) => {
      const ship = gateFixture.master.api_mst_ship.find((entry) => entry.api_name === name)
      assert.ok(ship, `真实主数据夹具缺少 ${name}`)
      return ship.api_id
    }
    const player = {
      ...oldStore.player,
      quests: { [sample.id]: { no: sample.id, state: 2, type: 1, progressFlag: 0 } },
      questActiveIds: [sample.id], questActiveTs: Date.now(), questsTs: Date.now(),
      ships: Object.fromEntries(gateFixture.master.api_mst_ship.map((ship) => [ship.api_id, { shipId: ship.api_id, lv: 99 }])),
      decks: [],
    }
    globalThis.__qpStore = { ...oldStore, player }
    globalThis.__qpLodes = {
      ...oldLodes,
      'quests-scn': { data: { ...oldLodes['quests-scn'].data, [sample.id]: gateFixture.quests[sample.id] } },
    }
    try {
      engine.initQuestCounter(gateFixture.master)
      const tracker = globalThis.__qpHandlers['qp:get']().trackers[sample.id]
      assert.equal(tracker.source, 'kuma')
      assert.equal(tracker.approx, false)
      assert.deepEqual(tracker.tasks, gateFixture.before[sample.id].tasks)
      assert.deepEqual(tracker.stateGoal, gateFixture.before[sample.id].stateGoal)
      assert.deepEqual(tracker.stockGoals, gateFixture.before[sample.id].stockGoals)
      assert.deepEqual(tracker.fleetGoal.groups.map((group) => group.amount), sample.amounts)
      for (const [ok, names, deckId = 1] of sample.fleets) {
        player.decks = [{ id: deckId, ships: names.map(idOf) }]
        const check = globalThis.__qpHandlers['qp:check-fleet']()[sample.id]
        assert.ok(check, sample.code)
        assert.deepEqual(check.decks, ok ? [deckId] : [], `${sample.code}: ${names.join('/')}，第${deckId}舰队`)
        assert.equal(check.diffs[0].ok, ok)
      }
    } finally {
      globalThis.__qpStore = oldStore
      globalThis.__qpLodes = oldLodes
      engine.initQuestCounter()
    }
  })
}

test('fleet checks carry each tracker approximation flag', () => {
  const { trackers } = globalThis.__qpHandlers['qp:get']()
  const player = globalThis.__qpStore.player
  const oldQuests = player.quests
  // 默认遂行中的任务全是精确判定；把夹具里的全部追踪器临时设为遂行中，覆盖真假两支。
  player.quests = Object.fromEntries(Object.keys(trackers).map((id) => [id, { ...oldQuests[id], state: 2 }]))
  try {
    const check = globalThis.__qpHandlers['qp:check-fleet']()
    assert.ok(Object.values(check).some((entry) => entry.approx === true))
    assert.ok(Object.values(check).some((entry) => entry.approx === false))
    for (const [id, entry] of Object.entries(check)) {
      assert.equal(entry.approx, trackers[id].approx, id)
    }
  } finally {
    player.quests = oldQuests
  }
})

test('出击编成检查跳过联合与七舰队，编成及演习任务仍检查四队', () => {
  const oldStore = globalThis.__qpStore
  const oldLodes = globalThis.__qpLodes
  const groups = [{ ship: '鳳翔', flagship: true }]
  const sortie = { category: 'sortie', times: 1, groups }
  const requirements = {
    9950: sortie,
    9951: { category: 'fleet', groups },
    9952: { category: 'or', list: [sortie] }, // task.fleetGoal 分支
    9953: { category: 'excercise', times: 1, groups },
    9954: { category: 'sortie', times: 1 }, // 无编成门分支
    9955: { ...sortie, map: '1-6', result: 'クリア' },
    9956: { ...sortie, map: '1-1', result: 'クリア' },
    9957: { category: 'fleet', groups, fleetid: 3 }, // A82 的第三舰队限定反例
  }
  const player = {
    ...oldStore.player,
    combinedFlag: 0,
    quests: Object.fromEntries(Object.keys(requirements).map((id) => [id, { no: Number(id), state: 2, type: 1, progressFlag: 0 }])),
    decks: [1, 2, 3, 4].map((id) => ({ id, ships: id === 1 ? [1000, 1001, 1002] : [1001] })),
  }
  globalThis.__qpStore = { ...oldStore, player }
  globalThis.__qpLodes = {
    ...oldLodes,
    'kcwiki-quest-req': { data: requirements },
    'poi-quest-goal': { data: {} },
    'quests-scn': { data: Object.fromEntries(Object.keys(requirements).map((id) => [id, {
      code: `${[9951, 9957].includes(Number(id)) ? 'A' : 'B'}${id}`, name: '编成检查夹具', desc: '', memo: '', memo2: '', pre: [],
    }])) },
  }
  const checks = () => globalThis.__qpHandlers['qp:check-fleet']()
  try {
    engine.initQuestCounter()
    const trackers = globalThis.__qpHandlers['qp:get']().trackers
    assert.equal(trackers[9950].tasks[0].kind, 'battleWin')
    assert.ok(trackers[9952].tasks[0].fleetGoal)
    assert.equal(trackers[9955].tasks[0].kind, 'mapGoal')
    assert.equal(trackers[9956].tasks[0].kind, 'mapFirstClear')
    assert.deepEqual(checks()[9950].decks, [1])
    player.combinedFlag = 1
    for (const id of [9950, 9952, 9955, 9956]) {
      assert.deepEqual(checks()[id].decks, [], String(id))
      assert.ok(!(checks()[id].diffs ?? []).some((diff) => [1, 2].includes(diff.deckId)))
      assert.deepEqual(checks()[id].excludedDecks, [
        { deckId: 1, reason: 'combined' }, { deckId: 2, reason: 'combined' },
      ])
    }
    assert.deepEqual(checks()[9954].decks, [3, 4])
    // 沙盘随查询带过来，结论单放一栏：decks／diffs 说的都是游戏里真有的舰队，一个字不能变
    const sandboxOf = (fleet, id) => globalThis.__qpHandlers['qp:check-fleet']({}, fleet)[id]
    const roster = (ids) => ids.map((id) => ({ mstId: player.ships[id].shipId, lv: player.ships[id].lv, soku: 0 }))
    for (const id of Object.keys(requirements)) {
      const { sandbox: _sandbox, ...rest } = sandboxOf(roster([1000]), id)
      assert.deepEqual(rest, checks()[id], id)
      assert.equal(checks()[id].sandbox, undefined, `${id}：没带沙盘却出了沙盘结论`)
    }
    assert.equal(sandboxOf(roster([1000, 1001]), 9950).sandbox.ok, true)
    assert.equal(sandboxOf(roster([1001, 1000]), 9950).sandbox.ok, false, '旗舰不对')
    assert.equal(sandboxOf(roster([1000, 1001]), 9952).sandbox.ok, true, 'task.fleetGoal 分支')
    assert.equal(sandboxOf(roster([1001]), 9952).sandbox.ok, false)
    assert.equal(sandboxOf(roster([1000]), 9954).sandbox, undefined, '没有编成条件的任务不出沙盘一栏')
    // 沙盘没有舰队号：限定第 3 舰队的任务照实判不满足，提示说明要放到哪一队
    const limited = sandboxOf(roster([1000]), 9957).sandbox
    assert.equal(limited.ok, false)
    assert.deepEqual(limited.diff.lines.filter((line) => !line.ok).map((line) => line.issue), ['仅限第3舰队'])
    for (const id of [9951, 9953]) {
      assert.deepEqual(checks()[id].decks, [1])
      assert.deepEqual(checks()[id].diffs.map((diff) => diff.deckId), [1, 2, 3, 4])
      assert.equal(checks()[id].excludedDecks, undefined)
    }
    player.decks[2].ships = [1000, 1001, 1002, 1003, 1004, 2000, 2001, -1, 0]
    for (const flag of [0, 1]) {
      player.combinedFlag = flag
      for (const id of [9950, 9952, 9954, 9955, 9956]) {
        assert.ok(!checks()[id].decks.includes(3))
        assert.ok(!(checks()[id].diffs ?? []).some((diff) => diff.deckId === 3))
        assert.ok(checks()[id].excludedDecks.some((deck) => deck.deckId === 3 && deck.reason === 'guerrilla'))
      }
      assert.deepEqual(checks()[9957].decks, [3])
      assert.equal(checks()[9957].excludedDecks, undefined)
    }
  } finally {
    globalThis.__qpStore = oldStore
    globalThis.__qpLodes = oldLodes
    engine.initQuestCounter()
  }
})

test('fleet checks expose a readable difference for every deck', () => {
  const check = globalThis.__qpHandlers['qp:check-fleet']()
  assert.deepEqual(check[103].decks, [2])
  assert.equal(check[103].diffs[0].ok, false)
  // 抽屉「编成检查」这一半也走 group.label：2026-09-01 起装配完追踪器统一中文化
  //（shared/ship-type-name），kcwiki 的「軽巡」到这里已经是「轻巡」。
  // 这一条钉的正是「一个出口两条腿同时受益」——任务行那半在
  // core-regressions 的『编成门标签语』里，两处必须说同一个词。
  assert.equal(check[103].diffs[0].lines[0].label, '轻巡')
  assert.equal(check[103].diffs[0].lines[0].issue, '旗舰不符合「轻巡」')
  assert.equal(check[103].diffs[1].ok, true)
})

test('nationality gates resolve through api_sort_id and still admit the right deck', () => {
  // EO 退场前这道门由 EO 的条件树（tag 6）表达，测的是 920/B148；退场后它由自研的
  // fleetGoal 表达，编号段仍按 api_sort_id 算——与装备加成、图鉴筛选共用
  // shared/ship-nationality 那一份。判据没变：**只有多国舰队那一队能过门**。
  // 这里注入一条合成任务而不是继续钉 920：本套用例跑的是十条舰的合成主数据，
  // 真任务的旗舰具名舰在里面解析不出来，钉真任务等于钉住了「主数据够不够全」。
  const originalQuests = globalThis.__qpLodes['quests-scn']
  const player = globalThis.__qpStore.player
  globalThis.__qpLodes['quests-scn'] = {
    data: {
      ...originalQuests.data,
      9940: {
        code: 'C9940',
        name: '多国籍演习',
        desc: '编成包含美国、澳大利亚出身的舰娘2艘以上的演习舰队，本日中取得4次S胜！',
        memo: '',
        memo2: '',
        pre: [],
      },
    },
  }
  player.quests[9940] = { no: 9940, state: 2, type: 1, category: 2, title: '多国籍编队', progressFlag: 0 }
  try {
    engine.initQuestCounter()
    const goal = globalThis.__qpHandlers['qp:get']().trackers[9940].fleetGoal
    const nation = goal.groups.find((group) => group.amount === 2)
    // 628/2001 的 api_sort_id 落在美国段、2002 落在澳大利亚段；日本籍那几艘一个都不该进来
    assert.deepEqual([...nation.ships].sort((a, b) => a - b), [628, 2001, 2002])
    const check = globalThis.__qpHandlers['qp:check-fleet']()
    assert.equal(check[9940].hasCond, true)
    assert.deepEqual(check[9940].decks, [3])
  } finally {
    globalThis.__qpLodes['quests-scn'] = originalQuests
    delete player.quests[9940]
    engine.initQuestCounter()
  }
})

test('model conversion scraps count only while the secretary equipment gate is satisfied', () => {
  const firstDeck = globalThis.__qpStore.player.decks[0]
  const originalShips = firstDeck.ships
  firstDeck.ships = [-1, ...originalShips]
  let check = globalThis.__qpHandlers['qp:check-fleet']()
  assert.match(
    check[626].stateGoal.lines.find((line) => line.label.startsWith('秘书舰')).issue,
    /没有秘书舰/,
  )
  firstDeck.ships = originalShips

  check = globalThis.__qpHandlers['qp:check-fleet']()
  assert.equal(check[626].stateGoal.ok, false)
  assert.match(
    check[626].stateGoal.lines.find((line) => line.label === '零式舰战21型').issue,
    /练度不满/,
  )

  engine.onQuestApi(
    '/kcsapi/api_req_kousyou/destroyitem2',
    {},
    { api_slotitem_ids: '201' },
  )
  assert.equal(globalThis.__qpHandlers['qp:get']().progress[626], undefined)

  globalThis.__qpStore.player.slotitems[200].alv = 7
  check = globalThis.__qpHandlers['qp:check-fleet']()
  assert.equal(check[626].stateGoal.ok, true)
  engine.onQuestApi(
    '/kcsapi/api_req_kousyou/destroyitem2',
    {},
    { api_slotitem_ids: '201' },
  )
  assert.deepEqual(globalThis.__qpHandlers['qp:get']().progress[626], [0, 1])
})

test('sortie results add every enemy sunk in the audited stypes', () => {
  engine.onQuestApi('/kcsapi/api_req_sortie/battleresult', { api_win_rank: 'B' }, {})
  assert.deepEqual(globalThis.__qpHandlers['qp:get']().progress[211], [2])
})

const fieldCoverage = JSON.parse(
  fs.readFileSync(new URL('./fixtures/battle-field-coverage.json', import.meta.url), 'utf8'),
)
const subAirRaidFixture = fieldCoverage.find((entry) => entry.name === 'sortie-battle-sub-air-raid')
assert.ok(subAirRaidFixture, 'fixture 里没有真实对潜空袭报文 #29731')
const battleContext = {
  fleetShips: (deckId) =>
    Array.from({ length: 6 }, (_unused, index) => ({
      rosterId: deckId * 100 + index,
      mstId: deckId * 100 + index,
      name: `D${deckId}-${index + 1}`,
      lv: 1,
      nowHp: 50,
      maxHp: 50,
      equipments: [],
    })),
  masterName: (mstId) => `E${mstId}`,
  combinedType: () => 0,
}
const parseSubAirRaid = (mutate) => {
  const raw = structuredClone(subAirRaidFixture.battle)
  mutate?.(raw)
  return parseBattle(subAirRaidFixture.path, raw, battleContext, 0)
}
const setOnlyActive = (...questIds) => {
  const states = new Map(
    Object.values(globalThis.__qpStore.player.quests).map((quest) => [quest.no, quest.state]),
  )
  const battle = globalThis.__qpStore.sortie.battle
  for (const quest of Object.values(globalThis.__qpStore.player.quests)) {
    quest.state = questIds.includes(quest.no) ? 2 : 1
  }
  return () => {
    for (const quest of Object.values(globalThis.__qpStore.player.quests)) {
      quest.state = states.get(quest.no)
    }
    globalThis.__qpStore.sortie.battle = battle
  }
}
const progressDelta = (questId, run) => {
  const before = globalThis.__qpHandlers['qp:get']().progress[questId]?.[0] ?? 0
  run()
  return (globalThis.__qpHandlers['qp:get']().progress[questId]?.[0] ?? 0) - before
}

test('真报文 #29731：受领 Bw2 后，mst 2310 后方轻母不增长', () => {
  const restore = setOnlyActive(220)
  try {
    engine.onQuestApi('/kcsapi/api_req_quest/start', {}, { api_quest_id: '220' })
    globalThis.__qpStore.sortie.battle = parseSubAirRaid()
    assert.equal(
      progressDelta(220, () =>
        engine.onQuestApi('/kcsapi/api_req_sortie/battleresult', { api_win_rank: 'S' }, {})),
      0,
    )
  } finally {
    restore()
  }
})

test('同场 Bw5/Bd8 照常计入三条真实击沉潜艇', () => {
  const restore = setOnlyActive(228, 230)
  try {
    engine.onQuestApi('/kcsapi/api_req_quest/start', {}, { api_quest_id: '228' })
    engine.onQuestApi('/kcsapi/api_req_quest/start', {}, { api_quest_id: '230' })
    globalThis.__qpStore.sortie.battle = parseSubAirRaid()
    const before228 = globalThis.__qpHandlers['qp:get']().progress[228]?.[0] ?? 0
    const before230 = globalThis.__qpHandlers['qp:get']().progress[230]?.[0] ?? 0
    engine.onQuestApi('/kcsapi/api_req_sortie/battleresult', { api_win_rank: 'S' }, {})
    assert.equal((globalThis.__qpHandlers['qp:get']().progress[228]?.[0] ?? 0) - before228, 3)
    assert.equal((globalThis.__qpHandlers['qp:get']().progress[230]?.[0] ?? 0) - before230, 3)
  } finally {
    restore()
  }
})

test('普通战中真正击沉的 stype 7/11 敌空母仍各增长一次', () => {
  const restore = setOnlyActive(220)
  try {
    for (const mstId of [901, 900]) {
      globalThis.__qpStore.sortie.battle = {
        prediction: { perfect: false },
        eShips: [{ mstId, hpEnd: 0, sunk: true, unattackable: false }],
      }
      assert.equal(
        progressDelta(220, () =>
          engine.onQuestApi('/kcsapi/api_req_sortie/battleresult', { api_win_rank: 'B' }, {})),
        1,
      )
    }
  } finally {
    restore()
  }
})

test('两条 "N/A" 后方空母都不计入击沉任务', () => {
  const restore = setOnlyActive(220)
  try {
    globalThis.__qpStore.sortie.battle = parseSubAirRaid((battle) => {
      battle.api_ship_ke = [...battle.api_ship_ke, 1776]
      battle.api_ship_lv = [...battle.api_ship_lv, 1]
      battle.api_e_nowhps = [...battle.api_e_nowhps, 'N/A']
      battle.api_e_maxhps = [...battle.api_e_maxhps, 'N/A']
      battle.api_eSlot = [...battle.api_eSlot, [-1, -1, -1, -1, -1]]
      battle.api_eParam = [...battle.api_eParam, [0, 0, 0, 0]]
    })
    assert.equal(
      globalThis.__qpStore.sortie.battle.eShips.filter((ship) => ship.unattackable).length,
      2,
    )
    assert.equal(
      progressDelta(220, () =>
        engine.onQuestApi('/kcsapi/api_req_sortie/battleresult', { api_win_rank: 'S' }, {})),
      0,
    )
  } finally {
    restore()
  }
})

test('昼转夜合并后 unattackable 仍不计入击沉任务', () => {
  const restore = setOnlyActive(220)
  try {
    const day = parseSubAirRaid()
    globalThis.__qpStore.sortie.battle = mergeNight(
      day,
      {
        api_deck_id: 3,
        api_f_nowhps: day.fShips.map((ship) => ship.hpEnd),
        api_e_nowhps: [0, 0, 0, 'N/A'],
      },
      battleContext,
      1,
    )
    assert.equal(globalThis.__qpStore.sortie.battle.hasNight, true)
    assert.equal(globalThis.__qpStore.sortie.battle.eShips[3].unattackable, true)
    assert.equal(
      progressDelta(220, () =>
        engine.onQuestApi('/kcsapi/api_req_sortie/battleresult', { api_win_rank: 'S' }, {})),
      0,
    )
  } finally {
    restore()
  }
})

test('对潜空袭的 S 胜照常推进 Bw1 的 S 胜轴', () => {
  const restore = setOnlyActive(214)
  try {
    globalThis.__qpStore.sortie.battle = parseSubAirRaid()
    const before = (
      globalThis.__qpHandlers['qp:get']().progress[214] ?? [0, 0, 0, 0]
    ).slice()
    engine.onQuestApi('/kcsapi/api_req_sortie/battleresult', { api_win_rank: 'S' }, {})
    const after = globalThis.__qpHandlers['qp:get']().progress[214]
    assert.equal((after[3] ?? 0) - (before[3] ?? 0), 1)
  } finally {
    restore()
  }
})

test('battle results count B victories but not C defeats for generic sortie wins', () => {
  engine.onQuestApi('/kcsapi/api_req_quest/clearitemget', {}, { api_quest_id: '201' })
  engine.onQuestApi('/kcsapi/api_req_sortie/battleresult', { api_win_rank: 'C' }, {})
  assert.equal(globalThis.__qpHandlers['qp:get']().progress[201], undefined)

  engine.onQuestApi('/kcsapi/api_req_sortie/battleresult', { api_win_rank: 'B' }, {})
  assert.deepEqual(globalThis.__qpHandlers['qp:get']().progress[201], [1])
})

test('kcwiki map-range alternatives count into one boss-win slot', () => {
  const sortie = globalThis.__qpStore.sortie
  const before = {
    mapArea: sortie.mapArea,
    mapNo: sortie.mapNo,
    currentCell: sortie.currentCell,
    nodes: sortie.nodes,
  }
  Object.assign(sortie, {
    mapArea: 2,
    mapNo: 3,
    currentCell: 7,
    nodes: [{ cell: 7, eventId: 5 }],
  })
  for (let i = 0; i < 5; i += 1) {
    engine.onQuestApi('/kcsapi/api_req_sortie/battleresult', { api_win_rank: 'B' }, {})
  }
  assert.deepEqual(globalThis.__qpHandlers['qp:get']().progress[226], [5])
  Object.assign(sortie, before)
})

test('Bq13 的编成二选一门：不符合不计，符合由良编成计入 5-1 槽', () => {
  const oldSnapshot = globalThis.__qpSnapshot
  const oldStore = globalThis.__qpStore
  const row = (name) => {
    const found = questEntityMaster.api_mst_ship.find((ship) => ship.api_name === name)
    assert.ok(found, `主数据夹具缺少 ${name}`)
    return found
  }
  const setFleet = (names) => {
    const ships = Object.fromEntries(names.map((name, index) => [
      3000 + index,
      { id: 3000 + index, shipId: row(name).api_id, lv: 99 },
    ]))
    globalThis.__qpStore.player.decks[0].ships = Object.keys(ships).map(Number)
    globalThis.__qpStore.player.ships = ships
  }
  const now = Date.now()
  globalThis.__qpSnapshot = { body: questEntityMaster }
  globalThis.__qpStore = {
    player: {
      ...oldStore.player,
      questActiveTs: now,
      questActiveIds: [903],
      questsTs: now,
      quests: {
        903: { no: 903, state: 2, type: 2, category: 2, title: 'Bq13', progressFlag: 0 },
      },
      decks: [{ id: 1, name: '第一舰队', ships: [], mission: [0, 0, 0, 0] }],
      ships: {},
    },
    sortie: {
      ...oldStore.sortie,
      practice: false,
      mapArea: 5,
      mapNo: 1,
      currentCell: 1,
      deckId: 1,
      nodes: [{ cell: 1, eventId: 5 }],
    },
  }
  try {
    engine.initQuestCounter()
    delete globalThis.__qpHandlers['qp:get']().progress[903]
    setFleet(['日向改二', '伊勢改二', '最上改二特', '矢矧改二乙', '白露改二', '時雨改三'])
    engine.onQuestApi('/kcsapi/api_req_sortie/battleresult', { api_win_rank: 'S' }, {})
    assert.equal(globalThis.__qpHandlers['qp:get']().progress[903], undefined)

    setFleet(['夕張改二', '由良改二', '吹雪改', '白雪改', '深雪改', '磯波改'])
    engine.onQuestApi('/kcsapi/api_req_sortie/battleresult', { api_win_rank: 'S' }, {})
    assert.deepEqual(globalThis.__qpHandlers['qp:get']().progress[903], [1, 0, 0, 0])
  } finally {
    delete globalThis.__qpHandlers['qp:get']().progress[903]
    globalThis.__qpSnapshot = oldSnapshot
    globalThis.__qpStore = oldStore
    engine.initQuestCounter()
  }
})

test('a-gou advances sortie, boss arrival, boss victory, and S victory separately', () => {
  const sortie = globalThis.__qpStore.sortie
  const beforeProgress = (
    globalThis.__qpHandlers['qp:get']().progress[214] ?? [0, 0, 0, 0]
  ).slice()
  const before = {
    mapArea: sortie.mapArea,
    mapNo: sortie.mapNo,
    currentCell: sortie.currentCell,
    nodes: sortie.nodes,
  }
  Object.assign(sortie, {
    mapArea: 2,
    mapNo: 3,
    currentCell: 7,
    nodes: [{ cell: 7, eventId: 5 }],
  })
  engine.onQuestApi('/kcsapi/api_req_map/start', { api_no: 7 }, {})
  engine.onQuestApi('/kcsapi/api_req_sortie/battleresult', { api_win_rank: 'S' }, {})
  const afterProgress = globalThis.__qpHandlers['qp:get']().progress[214]
  assert.deepEqual(
    afterProgress.map((count, index) => count - (beforeProgress[index] ?? 0)),
    [1, 1, 1, 1],
  )
  Object.assign(sortie, before)
})

// ---- あ号（Bw1/214）四轴口径的钉子 ----
//
// 钉子取自本机账本的真实场次：修正前多计、修正后不计。
// 口径出处见 kcwiki-quest-rules.ts 的 decodeAGou 与 quest-counter.ts 的 bossReach 分支。
const agouDelta = (run) => {
  const sortie = globalThis.__qpStore.sortie
  const before = {
    mapArea: sortie.mapArea,
    mapNo: sortie.mapNo,
    currentCell: sortie.currentCell,
    nodes: sortie.nodes,
  }
  const start = (globalThis.__qpHandlers['qp:get']().progress[214] ?? [0, 0, 0, 0]).slice()
  try {
    run(sortie)
  } finally {
    Object.assign(sortie, before)
  }
  const end = globalThis.__qpHandlers['qp:get']().progress[214] ?? [0, 0, 0, 0]
  return [0, 1, 2, 3].map((i) => (end[i] ?? 0) - (start[i] ?? 0))
}

test('a-gou: 到达 boss 后撤退不打，ボス到達 不计', () => {
  // 实弹：2026-08-12 01:28:41 6-5 cell18 到达 boss 未交战（本机账本共 7 次这样的场次）。
  // 修正前挂在 map/next 上照样 +1，游戏那边一次都没算。
  const delta = agouDelta((sortie) => {
    Object.assign(sortie, { mapArea: 6, mapNo: 5, currentCell: 18, nodes: [{ cell: 18, eventId: 5 }] })
    engine.onQuestApi('/kcsapi/api_req_map/next', { api_no: 18 }, {})
    // 提督在 boss 格按了撤退：没有任何 battleresult
  })
  assert.deepEqual(delta, [0, 0, 0, 0], '到达 boss 却没打，四轴一个都不该动')
})

test('a-gou: boss 战打输，ボス到達 照计、ボス撃破 不计', () => {
  // 到達与胜负无关（C 败也 +1），撃破要 B 以上
  //（wikiwiki 任務攻略データ：「ボス勝利はAやBでも良い」）。
  const delta = agouDelta((sortie) => {
    Object.assign(sortie, { mapArea: 2, mapNo: 3, currentCell: 7, nodes: [{ cell: 7, eventId: 5 }] })
    engine.onQuestApi('/kcsapi/api_req_map/next', { api_no: 7 }, {})
    engine.onQuestApi('/kcsapi/api_req_sortie/battleresult', { api_win_rank: 'C' }, {})
  })
  assert.deepEqual(delta, [0, 1, 0, 0], 'C 败：只进ボス到達')
})

test('a-gou: 出撃按出港次数计，零战斗也算', () => {
  // 6-1 带 2 战舰走 B 格「気のせいだった」，一场不打直接回港，出撃仍 +1
  //（wikiwiki 6-1 页 + ElectronicObserver kcmemo「戦闘を行う必要はない」）。
  const delta = agouDelta((sortie) => {
    Object.assign(sortie, { mapArea: 6, mapNo: 1, currentCell: 2, nodes: [{ cell: 2, eventId: 6 }] })
    engine.onQuestApi('/kcsapi/api_req_map/start', { api_no: 2 }, {})
  })
  assert.deepEqual(delta, [1, 0, 0, 0], '零战斗出港：只进出撃轴')
})

test('a-gou: 道中 S 胜计入 S勝利，演習 S 胜不计', () => {
  // 「S勝利は道中でも良く」——不限 boss 格；演習走 practice 分支，与出撃任务无关。
  const roaming = agouDelta((sortie) => {
    Object.assign(sortie, { mapArea: 2, mapNo: 3, currentCell: 4, nodes: [{ cell: 4, eventId: 4 }] })
    engine.onQuestApi('/kcsapi/api_req_sortie/battleresult', { api_win_rank: 'S' }, {})
  })
  assert.deepEqual(roaming, [0, 0, 0, 1], '道中 S：只进 S勝利轴，不碰 boss 两轴')

  const practice = agouDelta(() => {
    engine.onQuestApi('/kcsapi/api_req_practice/battle_result', { api_win_rank: 'S' }, {})
  })
  assert.deepEqual(practice, [0, 0, 0, 0], '演習 S 胜一轴都不该动')
})

test('server progress flags expose a lower bound without overwriting or lowering local counts', () => {
  let state = globalThis.__qpHandlers['qp:get']()
  assert.deepEqual(state.serverFloors[504], { flag: 1, counts: [8] })
  assert.equal(state.progress[504], undefined)

  for (let i = 0; i < 9; i += 1) {
    engine.onQuestApi('/kcsapi/api_req_hokyu/charge', {}, {})
  }
  state = globalThis.__qpHandlers['qp:get']()
  assert.deepEqual(state.progress[504], [9])

  globalThis.__qpStore.player.quests[504].progressFlag = 0
  engine.onQuestApi('/kcsapi/api_get_member/questlist', { api_list: [] }, {})
  state = globalThis.__qpHandlers['qp:get']()
  assert.equal(state.serverFloors[504], undefined)
  assert.deepEqual(state.progress[504], [9])
})

test('multi-task quests never get per-slot floors from the whole-quest flag', () => {
  // 用户实弹撞到的：自报 ≥50% 是整条任务的口径，四个废弃子项里三满一零
  // 平均照样过半——把它摊到每个槽会把没做的那项凭空抬到 ≥10/20，
  // 玩家反而不知道还要拆多少。多计数槽的任务不允许从粗档推逐槽下限。
  const quest214 = globalThis.__qpStore.player.quests[214]
  const originalFlag = quest214.progressFlag
  quest214.progressFlag = 1
  try {
    const state = globalThis.__qpHandlers['qp:get']()
    assert.ok(state.trackers[214].tasks.length > 1, 'あ号必须是多子项样本')
    assert.equal(state.serverFloors[214], undefined)
  } finally {
    quest214.progressFlag = originalFlag
  }
})

test('equipment-category scrapping derives counts and marks resource preparation partial', () => {
  assert.deepEqual(
    rules.deriveFallbackTracker(
      questLode[673].code,
      questLode[673].desc,
      questLode[673].memo2,
      equipTypeIds,
    ),
    {
      tasks: [{ kind: 'scrapCategory', category: 1, count: 4 }],
      partial: false,
    },
  )
  assert.deepEqual(
    rules.deriveFallbackTracker(
      questLode[676].code,
      questLode[676].desc,
      questLode[676].memo2,
      equipTypeIds,
    ),
    {
      tasks: [
        { kind: 'scrapCategory', category: 2, count: 3 },
        { kind: 'scrapCategory', category: 4, count: 3 },
      ],
      partial: true,
    },
  )
})

test('equipment-category scrapping remains limited to the audited fourteen quests', () => {
  // 这一条钉的是**文本兜底解析器自己**的射程，与「最后谁供给这条任务」无关
  // （EO 退场前这里拿 EO 覆盖集当排除项，那只是当时的一个代理；1139/F124 与
  // 1151/F132 就是被那个代理挡掉的两条，射程里本来就有它们）。
  // 现役废弃类基本已由 kcwiki/poi/自研推导接住，兜底解析器只该在这十四条上开火；
  // 多一条就说明正则放宽了，少一条说明它哑了。
  const derived = Object.entries(questLode)
    .filter(([, quest]) => (
      rules.deriveFallbackTracker(
        quest.code ?? '',
        quest.desc ?? '',
        quest.memo2 ?? '',
        equipTypeIds,
      ).tasks.some((task) => task.kind === 'scrapCategory')
    ))
    .map(([id]) => Number(id))
  assert.deepEqual(derived, [657, 661, 662, 663, 665, 673, 675, 676, 679, 682, 691, 692, 1139, 1151])
})

test('factory fallback keeps material names and specified equipment out of action counters', () => {
  assert.deepEqual(rules.deriveActionTasks('准备高速建造材5个及开发资材10个。'), [])
  assert.deepEqual(rules.deriveActionTasks('废弃「零式舰战21型」×2。'), [])
  assert.deepEqual(
    rules.deriveActionTasks('从各舰队入渠5艘以上需要整备的舰艇，实施大规模整备！'),
    [{ kind: 'action', action: 'nyukyo', label: '入渠', count: 5 }],
  )
})

test('batched factory APIs increment by actual operations instead of requests', () => {
  assert.equal(rules.actionIncrement('destroyship', {}, { api_ship_id: '11,12,13' }), 3)
  // 一括廃棄＝1 回：613「资源的再利用」按操作回数计，不是件数。
  // 真报文样本（一次勾十件按「廃棄」）——2026-08-27 用户实测就是这么弃的，游戏只给了 1 回。
  assert.equal(
    rules.actionIncrement(
      'destroyitem',
      {},
      { api_slotitem_ids: '1381,1382,1383,1384,1385,1386,1387,1388,1389,1390' },
    ),
    1,
  )
  assert.equal(rules.actionIncrement('destroyitem', {}, { api_slotitem_ids: '21,22' }), 1)
  assert.equal(rules.actionIncrement('destroyitem', {}, { api_slotitem_ids: '21' }), 1)
  // batch:true 那一族（624 等）反过来按件：同一份批量报文要给出 +n。
  assert.equal(
    rules.actionIncrement(
      'destroyitem',
      {},
      { api_slotitem_ids: '1381,1382,1383,1384,1385,1386,1387' },
      { perItem: true },
    ),
    7,
  )
  assert.equal(
    rules.actionIncrement('destroyitem', {}, { api_slotitem_ids: '21' }, { perItem: true }),
    1,
  )
  // perItem 只对废弃生效：解体本来就按艘，补给这类没有件数概念的仍是每次操作 +1。
  assert.equal(
    rules.actionIncrement('charge', {}, { api_slotitem_ids: '21,22' }, { perItem: true }),
    1,
  )
  assert.equal(
    rules.actionIncrement(
      'createitem',
      { api_get_items: [{ api_id: 1 }, { api_id: -1 }, { api_id: 2 }] },
      {},
    ),
    3,
  )
  assert.equal(rules.actionIncrement('nyukyo', {}, {}), 1)
})

// 上面那条只钉纯函数。这两条走**真派发**，把「同一份批量报文，两族任务各走各的口径」按住：
// 613 那种「任意装备废弃 N 回」按操作回数 +1，626 那种「××を2つ廃棄」仍按件数 +n。
// 这两族同走 destroyitem2，改错一边不会被纯函数用例照出来。
test('one batch scrap advances the any-equipment quest by a single operation', {
  skip: !usingFullLodes,
}, () => {
  const player = globalThis.__qpStore.player
  // 613「资源的再利用」（Fw1，memo2 写「废弃装备24次」）。2026-08-27 用户实测：
  // 批量弃 10+10+2 件后游戏进度远不到一半，逐件弃到第 24 次操作才达成。
  player.quests[613] = {
    no: 613,
    state: 2,
    type: 3,
    category: 6,
    title: '资源的再利用',
    progressFlag: 0,
  }
  try {
    const tracker = globalThis.__qpHandlers['qp:get']().trackers[613]
    assert.deepEqual(
      tracker.tasks.map((task) => [task.kind, task.action, task.count]),
      [['action', 'destroyitem', 24]],
      '613 必须还是走 action 轴的 destroyitem 任务，否则这条用例护不到东西',
    )
    const before = globalThis.__qpHandlers['qp:get']().progress[613]?.[0] ?? 0
    engine.onQuestApi(
      '/kcsapi/api_req_kousyou/destroyitem2',
      { api_get_material: [0, 0, 20, 4] },
      { api_slotitem_ids: '1381,1382,1383,1384,1385,1386,1387,1388,1389,1390' },
    )
    assert.equal(
      globalThis.__qpHandlers['qp:get']().progress[613][0],
      before + 1,
      '一次批量弃十件只算 1 回；按件计会直接虚报成 10',
    )
  } finally {
    delete player.quests[613]
    delete globalThis.__qpHandlers['qp:get']().progress[613]
  }
})

test('a batch scrap fills a per-item quest by the number of items', {
  skip: !usingFullLodes,
}, () => {
  const player = globalThis.__qpStore.player
  // 624「试作舣装的准备」（F21）：上游 kcwiki 标 batch:true，任务正文写「7 个装备道具废弃」、
  // memo2 写「废弃 7 个装备完成任务」——个≠次，所以一次批量弃 7 件就该直接满。
  player.quests[624] = {
    no: 624,
    state: 2,
    type: 1,
    category: 6,
    title: '试作舣装的准备',
    progressFlag: 0,
  }
  try {
    const tracker = globalThis.__qpHandlers['qp:get']().trackers[624]
    assert.equal(tracker.source, 'kcwiki', '624 必须走 kcwiki 结构化层，否则这条护不到 batch 分流')
    assert.deepEqual(
      tracker.tasks.map((task) => [task.kind, task.action, task.count, task.perItem ?? false]),
      [['action', 'destroyitem', 7, true]],
      '624 得是标了 perItem 的 destroyitem 任务',
    )
    const before = globalThis.__qpHandlers['qp:get']().progress[624]?.[0] ?? 0
    engine.onQuestApi(
      '/kcsapi/api_req_kousyou/destroyitem2',
      { api_get_material: [0, 0, 14, 3] },
      { api_slotitem_ids: '1381,1382,1383,1384,1385,1386,1387' },
    )
    assert.equal(
      globalThis.__qpHandlers['qp:get']().progress[624][0],
      before + 7,
      '一括廃棄 7 件要一次填满；按操作回数只会 +1、少计到永远差 6 格',
    )
  } finally {
    delete player.quests[624]
    delete globalThis.__qpHandlers['qp:get']().progress[624]
  }
})

test('a batch dismantle advances the scrap-ship quest once per ship', {
  skip: !usingFullLodes,
}, () => {
  const player = globalThis.__qpStore.player
  // 609「军缩条约对应！」（Fd5）：上游 kcwiki 给了 scrapship，接上之后不该再穿透到散文层。
  // 口径按**艘**——2026-08-27 用户实测一次批量解体 2 艘直接达成（11:51:15 解体 → 11:52:13 领奖），
  // 尽管 memo2 那栏写的是「解体舰船2次」。
  player.quests[609] = {
    no: 609,
    state: 2,
    type: 2,
    category: 6,
    title: '军缩条约对应！',
    progressFlag: 0,
  }
  try {
    const tracker = globalThis.__qpHandlers['qp:get']().trackers[609]
    assert.equal(tracker.source, 'kcwiki', '609 得从 kcwiki 的 scrapship 拿规则，不再走中文散文兜底')
    assert.deepEqual(
      tracker.tasks.map((task) => [task.kind, task.action, task.count]),
      [['action', 'destroyship', 2]],
    )
    const before = globalThis.__qpHandlers['qp:get']().progress[609]?.[0] ?? 0
    engine.onQuestApi(
      '/kcsapi/api_req_kousyou/destroyship',
      { api_material: [0, 0, 0, 0] },
      { api_ship_id: '301,302' },
    )
    assert.equal(
      globalThis.__qpHandlers['qp:get']().progress[609][0],
      before + 2,
      '一次批量解体 2 艘要 +2 并直接达成',
    )
  } finally {
    delete player.quests[609]
    delete globalThis.__qpHandlers['qp:get']().progress[609]
  }
})

test('the same batch still advances a named-equipment scrap quest once per item', () => {
  const player = globalThis.__qpStore.player
  // 626 是「零式艦戦21型×2、九六式艦戦×1」——指定装备件数任务，一次弃两件目标装备就该 +2。
  player.slotitems = { ...player.slotitems }
  player.slotitems[200].alv = 7 // 秘书舰装备门（同上一条用例）
  player.slotitems[210] = { mstId: 20, level: 0, alv: 0, locked: false }
  player.slotitems[211] = { mstId: 20, level: 0, alv: 0, locked: false }
  const slot0 = globalThis.__qpHandlers['qp:get']().progress[626]?.[0] ?? 0
  engine.onQuestApi(
    '/kcsapi/api_req_kousyou/destroyitem2',
    { api_get_material: [0, 0, 4, 0] },
    { api_slotitem_ids: '210,211' },
  )
  assert.equal(
    globalThis.__qpHandlers['qp:get']().progress[626][0],
    slot0 + 2,
    '指定装备件数任务不受废弃回数改动影响，一次弃两件仍 +2',
  )
})

test('every standalone practice quest gets a safe fallback counter from its text alone', {
  skip: !usingFullLodes,
}, () => {
  let checked = 0
  for (const [, quest] of Object.entries(questLode)) {
    const text = `${quest?.desc ?? ''} ${quest?.memo2 ?? ''}`.normalize('NFKC')
    if (!quest?.code?.startsWith('C') || !/演习/.test(text)) continue
    if (/出击|废弃|解体|搭载|装备于|配置于|之后/.test(text)) continue
    const tasks = rules.derivePracticeTasks(quest.code, quest.desc, quest.memo2)
    assert.equal(tasks.length, 1, `${quest.code} ${quest.name}`)
    assert.equal(tasks[0].kind, 'exercise')
    assert.ok(tasks[0].count >= 1)
    checked += 1
  }
  assert.ok(checked >= 20)
})

test('convertible remodels still satisfy bare-name fleet gates after reinit', () => {
  // 实弹事故（2026-08-10）：初夏限定 1031 的编成判定不认榛名改二乙/丙、
  // 夕張改二/特/丁、宗谷后两形态——单值 prev 反向链被可逆改装的回环边覆盖，
  // 链根回溯走进环就折返，真实主数据 332 个改造家族里 23 个因此分裂。
  // 这里以最小家族复刻：340→341→342⇄343 回环 + 344 只在原生升级表里有边。
  //
  // 2026-08-21 EO 退场后这条路改由 kcwiki 的具名舰组走（形态展开在装载期完成，
  // 判定期不再回溯改造链），复刻的注入源随之从 quest-trackers 换成 kcwiki-quest-req；
  // 咬人的那个判据一个字没变：**素名必须展开到整条链，回环与升级表独占分支都要认**。
  const originalKcwiki = globalThis.__qpLodes['kcwiki-quest-req']
  const originalQuests = globalThis.__qpLodes['quests-scn']
  const player = globalThis.__qpStore.player
  globalThis.__qpLodes['kcwiki-quest-req'] = {
    data: {
      ...originalKcwiki.data,
      9931: { category: 'fleet', groups: [{ ship: '回归舰' }] },
    },
  }
  globalThis.__qpLodes['quests-scn'] = {
    data: {
      ...originalQuests.data,
      9931: { code: 'A9931', name: '可逆改装回归', desc: '', memo: '', memo2: '', pre: [] },
    },
  }
  player.quests[9931] = { no: 9931, state: 2, type: 1, category: 2, title: '可逆改装回归', progressFlag: 0 }
  player.decks.push({ id: 4, name: '回归舰队', ships: [4001], mission: [0, 0, 0, 0] })
  player.ships[4001] = { id: 4001, shipId: 343, lv: 90 }
  try {
    engine.initQuestCounter({
      ...globalThis.__qpSnapshot.body,
      api_mst_ship: [
        ...globalThis.__qpSnapshot.body.api_mst_ship,
        { api_id: 340, api_name: '回归舰', api_stype: 3, api_soku: 10, api_sortno: 90, api_aftershipid: '341' },
        { api_id: 341, api_name: '回归舰改', api_stype: 3, api_soku: 10, api_sortno: 91, api_aftershipid: '342' },
        { api_id: 342, api_name: '回归舰改二', api_stype: 3, api_soku: 10, api_sortno: 92, api_aftershipid: '343' },
        { api_id: 343, api_name: '回归舰改二乙', api_stype: 3, api_soku: 10, api_sortno: 93, api_aftershipid: '342' },
        { api_id: 344, api_name: '回归舰改二丙', api_stype: 3, api_soku: 10, api_sortno: 94 },
      ],
      api_mst_shipupgrade: [
        { api_id: 344, api_current_ship_id: 342, api_original_ship_id: 340, api_upgrade_level: 2 },
      ],
    })
    // 改二乙（回环成员）在队 → 素名「回归舰」的编成门必须认
    const check = globalThis.__qpHandlers['qp:check-fleet']()
    assert.deepEqual(check[9931].decks, [4])
    // 升级表独占的分支形态（没有 aftershipid 指向它）同样要认
    player.ships[4001].shipId = 344
    assert.deepEqual(globalThis.__qpHandlers['qp:check-fleet']()[9931].decks, [4])
    // 展开集合本身也钉住：五个形态一个都不能漏（漏了就是链又被劈开了）
    const goal = globalThis.__qpHandlers['qp:get']().trackers[9931].fleetGoal
    assert.deepEqual([...goal.groups[0].ships].sort((a, b) => a - b), [340, 341, 342, 343, 344])
  } finally {
    globalThis.__qpLodes['kcwiki-quest-req'] = originalKcwiki
    globalThis.__qpLodes['quests-scn'] = originalQuests
    delete player.quests[9931]
    player.decks.pop()
    delete player.ships[4001]
    engine.initQuestCounter()
  }
})

// ---- 近代化改修的精确计数（Gy1-Gy4 / G10-G11）----
//
// 玩家反馈（2026-08-30）：Gy1 要成功两次，kuma 一次就报满。根因是 714-717 一路掉到
// 中文正文兜底——正文里「成功2次」与「近代化改修」不在同一小句、够不着取数窗口，
// 四条全解成 count 1。现在改由 kuma-quest-rules 逐条接住，并按**这一次用了谁改谁**
// 校验目标舰与素材舰。
//
// 报文形状取自本机账本 events 表的真实 powerup 样本（125 条形状一致）：
// api_id = 目标舰在籍 id，api_id_items = 素材舰在籍 id 的逗号串。令牌一律打码。
const MODERNIZATION_MASTER = [
  // 最上型：同一舰级横跨重巡/航巡/水母/軽空母四个舰种，所以条件按 ctype 判不按 stype
  { api_id: 70, api_name: '最上', api_stype: 5, api_ctype: 9, api_soku: 10, api_sortno: 70, api_sort_id: 1701 },
  { api_id: 506, api_name: '最上改二特', api_stype: 16, api_ctype: 9, api_soku: 10, api_sortno: 71, api_sort_id: 1702 },
  { api_id: 60, api_name: '重巡B', api_stype: 5, api_ctype: 40, api_soku: 10, api_sortno: 60 },
  { api_id: 61, api_name: '航巡B', api_stype: 6, api_ctype: 41, api_soku: 10, api_sortno: 61 },
  { api_id: 62, api_name: '軽巡B', api_stype: 3, api_ctype: 42, api_soku: 10, api_sortno: 62 },
  { api_id: 63, api_name: '雷巡B', api_stype: 4, api_ctype: 43, api_soku: 10, api_sortno: 63 },
  { api_id: 64, api_name: '練巡B', api_stype: 21, api_ctype: 44, api_soku: 10, api_sortno: 64 },
]
const MODERNIZATION_ROSTER = {
  6000: { id: 6000, shipId: 21, lv: 30 }, // 駆逐A
  6001: { id: 6001, shipId: 22, lv: 30 }, // 駆逐B
  6002: { id: 6002, shipId: 23, lv: 30 }, // 駆逐C
  6003: { id: 6003, shipId: 21, lv: 30 }, // 駆逐A（改修对象）
  6010: { id: 6010, shipId: 20, lv: 30 }, // 軽巡A
  6011: { id: 6011, shipId: 62, lv: 30 }, // 軽巡B
  6012: { id: 6012, shipId: 63, lv: 30 }, // 雷巡B
  6013: { id: 6013, shipId: 64, lv: 30 }, // 練巡B
  6020: { id: 6020, shipId: 60, lv: 30 }, // 重巡B
  6021: { id: 6021, shipId: 61, lv: 30 }, // 航巡B
  6022: { id: 6022, shipId: 60, lv: 30 },
  6023: { id: 6023, shipId: 61, lv: 30 },
  6030: { id: 6030, shipId: 506, lv: 80 }, // 最上改二特（水母，但舰级仍是最上型）
}
const MODERNIZATION_QUESTS = [702, 714, 715, 716, 717, 718, 719]

const withModernizationWorld = (run) => {
  const player = globalThis.__qpStore.player
  const originalShips = player.ships
  player.ships = { ...originalShips, ...MODERNIZATION_ROSTER }
  for (const no of MODERNIZATION_QUESTS) {
    player.quests[no] = { no, state: 2, type: 1, category: 6, title: `近代化改修${no}`, progressFlag: 0 }
  }
  engine.initQuestCounter({
    ...globalThis.__qpSnapshot.body,
    api_mst_ship: [...globalThis.__qpSnapshot.body.api_mst_ship, ...MODERNIZATION_MASTER],
  })
  // 素材舰在真实归约里当场就被删了，任务引擎只能靠动作前这份快照——夹具照此供给。
  const powerup = (targetId, materialIds, { flag = 1, snapshot = true } = {}) => {
    const shipIds = {}
    if (snapshot) {
      for (const id of [targetId, ...materialIds]) {
        const ship = MODERNIZATION_ROSTER[id]
        if (ship) shipIds[id] = ship.shipId
      }
    }
    engine.onQuestApi(
      '/kcsapi/api_req_kaisou/powerup',
      { api_powerup_flag: flag },
      {
        api_token: '<REDACTED>',
        api_verno: '1',
        api_id: `${targetId}`,
        api_id_items: materialIds.join(','),
        api_slot_dest_flag: '1',
        api_limited_feed_type: '0',
      },
      { powerupShipIds: shipIds },
    )
  }
  const state = () => globalThis.__qpHandlers['qp:get']()
  const count = (questId) => state().progress[questId]?.[0] ?? 0
  try {
    run({ powerup, state, count })
  } finally {
    const progress = state().progress
    for (const no of MODERNIZATION_QUESTS) {
      delete player.quests[no]
      delete progress[no]
    }
    player.ships = originalShips
    engine.initQuestCounter()
  }
}

test('modernization quests keep the real two-success target instead of the text fallback one', {
  skip: !usingFullLodes,
}, () => {
  withModernizationWorld(({ powerup, state, count }) => {
    const tracker = state().trackers[714]
    assert.equal(tracker.source, 'kuma', '714 得由自研层接住，掉回正文兜底就又会变成 1 次满')
    assert.equal(tracker.approx, false)
    assert.equal(tracker.partial, false)
    assert.deepEqual(
      tracker.tasks.map((task) => [task.kind, task.action, task.count]),
      [['action', 'powerup', 2]],
    )
    assert.deepEqual(
      tracker.stockGoals.map((goal) => [goal.label, goal.count]),
      [['钢材', 600], ['铝土', 300]],
    )

    powerup(6003, [6000, 6001, 6002])
    assert.equal(count(714), 1)
    powerup(6003, [6000, 6001, 6002])
    assert.equal(count(714), 2, '两次成功才算做完，一次就满正是玩家撞到的那个 bug')
    // 无 powerupCond 的那一族（702 Gd1「成功实施2次以上近代化改修」）口径不变：每次都算
    assert.equal(state().trackers[702].tasks[0].powerupCond, undefined)
    assert.equal(count(702), 2)
  })
})

test('a modernization that misses the target or material gate counts for nothing', {
  skip: !usingFullLodes,
}, () => {
  withModernizationWorld(({ powerup, count }) => {
    powerup(6003, [6000, 6001]) // 素材只有 2 艘
    assert.equal(count(714), 0)
    powerup(6003, [6000, 6001, 6010]) // 第三艘是軽巡，不是驱逐
    assert.equal(count(714), 0)
    powerup(6010, [6000, 6001, 6002]) // 对象是軽巡，不是驱逐
    assert.equal(count(714), 0)
    // 715 素材写的是「軽巡洋艦」，雷巡/練巡不算——poi 那条也只编了 [3]
    powerup(6003, [6010, 6012, 6013])
    assert.equal(count(715), 0)
    powerup(6003, [6010, 6011, 6010])
    assert.equal(count(715), 1)
    // 上面五次都是**成功**的改修，无条件那族一次不落
    assert.equal(count(702), 2, '702 的上限是 2，五次操作照旧顶格')
  })
})

test('a failed modernization advances nothing at all', { skip: !usingFullLodes }, () => {
  withModernizationWorld(({ powerup, count }) => {
    powerup(6003, [6000, 6001, 6002], { flag: 0 })
    assert.equal(count(714), 0)
    assert.equal(count(702), 0, 'api_powerup_flag ≠ 1 是失败，老口径本来就不计——别改回去')
  })
})

test('unresolvable ships stop the exact counters instead of guessing', {
  skip: !usingFullLodes,
}, () => {
  withModernizationWorld(({ powerup, count }) => {
    powerup(6003, [90001, 90002, 90003], { snapshot: false }) // 素材舰查不到
    assert.equal(count(714), 0)
    powerup(6003, [], { snapshot: false }) // 请求里根本没有 api_id_items
    assert.equal(count(714), 0)
    // 判不出双方只堵带条件的那几条，不带条件的仍按老口径走
    assert.equal(count(702), 2)
  })
})

test('the Mogami-class gate reads the ship class, not the ship type', {
  skip: !usingFullLodes,
}, () => {
  withModernizationWorld(({ powerup, count }) => {
    // 最上改二特是**水上機母艦**（stype 16），按舰种判会漏；舰级 ctype 9 才圈得住
    powerup(6030, [6011, 6012, 6013])
    assert.equal(count(718), 1)
    assert.equal(count(716), 0, '对象舰种不是「軽巡」級，Gy3 不该跟着涨')
    // G11 素材是 4 艘「重巡」級，不是 3 艘
    powerup(6030, [6020, 6021, 6022])
    assert.equal(count(719), 0)
    powerup(6030, [6020, 6021, 6022, 6023])
    assert.equal(count(719), 1)
    assert.equal(count(718), 1, '素材换成重巡后 G10 不再命中')
  })
})
