// 制空动画（维护者 2026-11-30 定）：空确三队、空优一队从左飞到右；空均原定不演，改定「加入两方各掉一部分的空均」；
// 空劣、空丧改定为「跟空确一样，只不过是两边各只迎击一队，只是我方这边被打下来的多少区别而已」；
// 接线按「把制空动画和被弹动画分开，即先播完制空然后再接着播被弹」：演的时候压住编队重画，演完再画这一战的结果与被弹
// 贴图按「如果某边没有CV系包括可以搭载舰战的BBV等的话就播放水侦的贴图」：每一边各判一次；
// 「如果我方是水侦的空确空优就飞几架就行了」：我方水侦时空确一队三架、空优一对两架
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

import { runtimeHost } from '../scripts/lib/player-view-runtime.mjs'

const require = createRequire(import.meta.url)
const ROOT = fileURLToPath(new URL('..', import.meta.url))
const air = require(path.join(ROOT, 'dist', 'shared', 'air-raid.js'))
const damage = require(path.join(ROOT, 'dist', 'shared', 'hit-damage.js'))

const STAGE = { width: 760, height: 280 }
const kinds = (plan) => plan.actors.reduce((m, a) => ({ ...m, [a.kind]: (m[a.kind] ?? 0) + 1 }), {})
/** 演员在动画开始后 t 毫秒的横坐标（关键帧之间线性，和 renderer 的 easing: linear 一致） */
const xAt = (actor, t) => {
  const k = (t - actor.delay) / actor.duration
  const fs = actor.frames
  for (let i = 1; i < fs.length; i++) {
    if (k <= fs[i].offset) {
      const a = fs[i - 1]
      const b = fs[i]
      const u = b.offset === a.offset ? 1 : (k - a.offset) / (b.offset - a.offset)
      return a.x + (b.x - a.x) * u
    }
  }
  return fs.at(-1).x
}

test('api_disp_seiku 对档：0 均衡 1 确保 2 优势 3 劣势 4 丧失，没有航空战不演', () => {
  assert.deepEqual([0, 1, 2, 3, 4].map(air.airTierOf), ['parity', 'supremacy', 'superiority', 'denial', 'incapability'])
  for (const v of [null, undefined, 5, -1]) assert.equal(air.airTierOf(v), null)
})

test('空优我方一队三架、空确三队九架，都没有敌机', () => {
  assert.deepEqual(kinds(air.airRaidPlan('superiority', STAGE)), { ally: 3, shadow: 3 })
  assert.deepEqual(kinds(air.airRaidPlan('supremacy', STAGE)), { ally: 9, shadow: 9 })
})

test('空均（改定「加入两方各掉一部分的空均」）：敌我各一队对穿，两边各被打下一架，各自被对面那架打下', () => {
  const plan = air.airRaidPlan('parity', STAGE)
  assert.deepEqual(kinds(plan), { foe: 2, 'foe-downed': 1, ally: 2, 'ally-downed': 1, shadow: 6, spark: 2, puff: 8, tracer: 6 })
  for (const width of [320, 760, 1560]) {
    const p = air.airRaidPlan('parity', { width, height: 280 })
    const foeDown = p.actors.find((a) => a.kind === 'foe-downed')
    const allies = p.actors.filter((a) => a.kind === 'ally')
    const hit = foeDown.frames[2]
    const tHit = foeDown.delay + foeDown.duration * hit.offset
    const spark = p.actors.find((a) => a.kind === 'spark' && Math.abs(a.delay - tHit) < 1e-6 && Math.abs(a.frames[0].y - hit.y) < 1e-6)
    assert.ok(spark && Math.abs(spark.frames[0].x - hit.x) < 1e-6, '火星就在中弹处')
    // 对面那架（我方同一槽位）：中弹时还在它左边，没交错
    const ally = allies.find((a) => a.delay === foeDown.delay && Math.abs(a.frames[1].y - hit.y) < 12)
    assert.ok(ally, '同一槽位有我方那架')
    const gap = hit.x - xAt(ally, tHit)
    assert.ok(gap > 20 && gap < 60, `宽 ${width}：中弹时两机隔 ${gap.toFixed(1)}px`)
    const last = p.actors.filter((a) => a.kind === 'tracer' && Math.abs(a.frames[1].y - hit.y) < 1e-6).sort((a, b) => a.delay - b.delay).at(-1)
    assert.ok(Math.abs(last.delay + last.duration - tHit) < 1e-6, '最后一发落到就是中弹那一刻')
    assert.ok(Math.abs(last.frames[1].x - (hit.x - 4)) < 1e-6, '落点在敌机机头（朝左）')
    assert.ok(last.frames[0].x < last.frames[1].x, '从左边我方那架打过来')
    // 朝左飞的那架：机头 180°，中弹后往左前方掉、反着转、越来越小、淡出
    assert.equal(foeDown.frames[0].rotate, 180)
    const after = foeDown.frames.slice(2)
    for (let i = 1; i < after.length; i++) {
      assert.ok(after[i].x < after[i - 1].x, '惯性往左')
      assert.ok(after[i].scale < after[i - 1].scale, '越掉越小')
      assert.ok(after[i].rotate < after[i - 1].rotate, '打着转')
    }
    assert.equal(foeDown.frames.at(-1).opacity, 0)
  }
  // 两边被打下的不是同一对：我方下僚机、敌方上僚机
  const allyDown = plan.actors.find((a) => a.kind === 'ally-downed')
  const foeDown = plan.actors.find((a) => a.kind === 'foe-downed')
  assert.notEqual(allyDown.delay, foeDown.delay)
})

test('空劣、空丧：敌我各一队三架，只差在我方被打下几架（空劣一架、空丧两架）', () => {
  const denial = kinds(air.airRaidPlan('denial', STAGE))
  const incap = kinds(air.airRaidPlan('incapability', STAGE))
  assert.deepEqual(denial, { foe: 3, ally: 2, 'ally-downed': 1, shadow: 6, spark: 1, puff: 4, tracer: 3 })
  assert.deepEqual(incap, { foe: 3, ally: 1, 'ally-downed': 2, shadow: 6, spark: 2, puff: 8, tracer: 6 })
  for (const k of ['bomber', 'bomb', 'blast', 'smoke']) assert.equal(incap[k] ?? 0, 0, `投弹已随改定拿掉：${k}`)
})

for (const width of [320, 760, 1560]) {
  test(`宽 ${width}px：被打下的那架在和对面交错之前中弹，最后一发曳光弹正落在它身上`, () => {
    const plan = air.airRaidPlan('incapability', { width, height: 280 })
    const downed = plan.actors.filter((a) => a.kind === 'ally-downed')
    const foes = plan.actors.filter((a) => a.kind === 'foe')
    const sparks = plan.actors.filter((a) => a.kind === 'spark')
    const tracers = plan.actors.filter((a) => a.kind === 'tracer')
    assert.equal(downed.length, 2)
    downed.forEach((plane, j) => {
      const spark = sparks[j]
      const tHit = spark.delay
      const hit = plane.frames[2]
      assert.ok(Math.abs(plane.delay + plane.duration * hit.offset - tHit) < 1e-6, '中弹一闪就在机身停止直飞那一拍')
      assert.ok(Math.abs(spark.frames[0].x - hit.x) < 1e-6 && Math.abs(spark.frames[0].y - hit.y) < 1e-6, '火星就在中弹处')
      // 对面那架：同一时刻还在它右边（没交错），上下只错半个间距
      const foe = foes.find((f) => Math.abs(f.frames[1].y - hit.y) < 12 && f.delay === plane.delay)
      assert.ok(foe, '同一槽位有对面那架')
      const gap = xAt(foe, tHit) - hit.x
      assert.ok(gap > 20 && gap < 60, `中弹时两机隔 ${gap.toFixed(1)}px`)
      // 三发曳光弹里最后一发在中弹那一刻落到机身
      const last = tracers.filter((t) => Math.abs(t.frames[1].y - hit.y) < 1e-6).sort((a, b) => a.delay - b.delay).at(-1)
      assert.ok(last, '有朝它打的曳光弹')
      assert.ok(Math.abs(last.delay + last.duration - tHit) < 1e-6, '最后一发落到就是中弹那一刻')
      assert.ok(Math.abs(last.frames[1].x - (hit.x + 4)) < 1e-6, '落点在机头')
      assert.ok(last.frames[0].x > last.frames[1].x, '从右边对面那架打过来')
      // 中弹后越变越小、打着转、最后淡出
      const after = plane.frames.slice(2)
      for (let i = 1; i < after.length; i++) {
        assert.ok(after[i].scale < after[i - 1].scale, '越掉越小')
        assert.ok(after[i].rotate > after[i - 1].rotate, '打着转')
      }
      assert.equal(plane.frames.at(-1).opacity, 0)
    })
  })
}

test('所有演员：关键帧从 0 到 1 不倒退、出场时刻不早于零、整层撤场时刻是最后一个退场的；飞机进出场都在画面外且淡入淡出', () => {
  for (const tier of ['supremacy', 'superiority', 'parity', 'denial', 'incapability']) {
    const plan = air.airRaidPlan(tier, STAGE)
    let end = 0
    for (const a of plan.actors) {
      assert.ok(a.delay >= 0 && a.duration > 0, `${tier} ${a.kind}`)
      assert.equal(a.frames[0].offset, 0)
      assert.equal(a.frames.at(-1).offset, 1)
      for (let i = 1; i < a.frames.length; i++) assert.ok(a.frames[i].offset >= a.frames[i - 1].offset)
      end = Math.max(end, a.delay + a.duration)
      if (a.kind === 'ally' || a.kind === 'foe') {
        const [first, last] = [a.frames[0], a.frames.at(-1)]
        assert.equal(first.opacity, 0)
        assert.equal(last.opacity, 0)
        assert.ok(first.x < 0 || first.x > STAGE.width, `${tier} ${a.kind} 从画面外进场`)
        assert.ok(last.x < 0 || last.x > STAGE.width, `${tier} ${a.kind} 飞出画面`)
        assert.equal(Math.sign(last.x - first.x), a.kind === 'ally' ? 1 : -1, '我方往右、敌方往左')
      }
    }
    assert.equal(plan.totalMs, end, tier)
  }
})

// ---- 切 ru.ts 真代码：先演完制空再画这一战的结果与被弹（holdRenderForAirRaid） ----
const MASTER = {
  ships: { 1: { stype: 2, fighterCapable: false }, 2: { stype: 11, fighterCapable: true }, 1501: { stype: 2, fighterCapable: false }, 1510: { stype: 11, fighterCapable: true } },
  slotitems: { 25: { type2: 10 }, 20: { type2: 6 } },
}
const bship = (mstId, equip = [], extra = {}) => ({ mstId, equipment: equip.map((id) => ({ mstId: id })), escaped: false, ...extra })
/** 交给 playAirRaid 的选项里认得的几项；多出别的（比如撤掉了的烟幕、气球）就记进 extra */
const PLAY_KEYS = new Set(['craft', 'allyPlanes', 'waves', 'aaCutinShip', 'support', 'friendlyAir', 'seed'])
const harness = ({ seiku = 4, practice = false, kind = 'day', ageMs = 0, hitShake = true, shown = 1, sortieShips = [11, 12], durationMs = 40, fShips = [bship(2, [20])], eShips = [bship(1510)], stages = [], slotitems = {}, smokeType = 0, balloonCell, aaCutinIdx = null, hasNight = false, flarePos = null, nightContact = null, activeDeck = null, friendShips = [] } = {}) => {
  const plays = []
  const nights = []
  let renders = 0
  const list = { tag: 'ships-list' }
  const now = Date.now()
  const battle = { kind, ts: now - ageMs, air: seiku == null ? null : { seiku, aaCutinIdx }, fShips, eShips, stages, smokeType, ...(balloonCell ? { balloonCell } : {}), hasNight, flarePos, nightContact, activeDeck, friendShips }
  const sortie = { active: true, practice, startTs: 1795881566154, battleCount: 1, battle }
  const mg = { sortie, master: { ships: MASTER.ships, slotitems: { ...MASTER.slotitems, ...slotitems } } }
  const flags = { hitShake }
  const { api } = runtimeHost().extract('src/renderer/modules/ru.ts', ['holdRenderForAirRaid'], {
    mg,
    hitShakeEnabled: () => flags.hitShake,
    document: { visibilityState: 'visible' },
    pane: { querySelector: (sel) => (sel === '.ships[data-hit-fx]' ? list : null) },
    playAirRaid: (el, tier, options) => {
      plays.push({ el, tier, craft: options?.craft, allyPlanes: options?.allyPlanes, waves: options?.waves, aaCutinShip: options?.aaCutinShip, support: options?.support, friendlyAir: options?.friendlyAir, seed: options?.seed, extra: Object.keys(options ?? {}).filter((k) => !PLAY_KEYS.has(k)) })
      return durationMs
    },
    playNightOpening: (el, options) => {
      nights.push({ el, ...options })
      return durationMs
    },
    shipInSortie: (id) => sortieShips.includes(id),
    shownFleetId: shown,
    scheduleRender: () => { renders++ },
  })
  return { hold: api.holdRenderForAirRaid, plays, nights, list, sortie, flags, renders: () => renders }
}
const fleet1 = { id: 1, ships: [11, 12, -1] }
const fleet2 = { id: 2, ships: [21, 22] }
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

test('新的一战带航空战结果、眼前就是出击那一队：先在战前那份列表上演制空，压住重画；演完放行再画一次，同一战不再演', async () => {
  const h = harness({ durationMs: 40 })
  assert.equal(h.hold(fleet1), true, '压住这一次重画')
  assert.deepEqual(h.plays, [{ el: h.list, tier: 'incapability', craft: { ally: 'carrier', foe: 'carrier' }, allyPlanes: [{ sprite: 'fighter', count: 1 }], waves: [], aaCutinShip: undefined, support: undefined, friendlyAir: false, seed: damage.damageSeedOf(1795881566154, 1), extra: [] }], '种子按这一战（出击开始时刻、第几战）取')
  assert.equal(h.hold(fleet1), true, '演的时候再来的重画也压住')
  assert.equal(h.plays.length, 1, '不重演')
  await wait(80)
  assert.equal(h.renders(), 1, '演完自己再画一次')
  assert.equal(h.hold(fleet1), false, '放行：这一次往下画结果、播被弹')
  // 夜战并进同一战：白天那一出不再演，改演一次夜战开场
  h.sortie.battle = { ...h.sortie.battle, hasNight: true, ts: Date.now() }
  assert.equal(h.hold(fleet1), true, '夜战开场也先演完再画')
  assert.equal(h.plays.length, 1)
  assert.equal(h.nights.length, 1)
  await wait(80)
  assert.equal(h.hold(fleet1), false, '夜战开场演过了')
  assert.equal(h.nights.length, 1)
  // 下一战：再演
  h.sortie.battleCount = 2
  h.sortie.battle = { kind: 'day', ts: Date.now(), air: { seiku: 1 }, fShips: [bship(1, [25])], eShips: [bship(1510)], stages: [] }
  assert.equal(h.hold(fleet1), true)
  assert.equal(h.plays.at(-1).tier, 'supremacy')
})

test('演的时候换了页签或关了被弹动画：不等了，直接画，演完也不再补画', async () => {
  const h = harness({ durationMs: 40 })
  assert.equal(h.hold(fleet1), true)
  assert.equal(h.hold(fleet2), false, '换到第二队')
  await wait(80)
  assert.equal(h.renders(), 0, '计时撤掉了')
  const off = harness({ durationMs: 40 })
  assert.equal(off.hold(fleet1), true)
  off.flags.hitShake = false
  assert.equal(off.hold(fleet1), false, '关了开关')
  const away = harness({ durationMs: 40 })
  assert.equal(away.hold(fleet1), true)
  assert.equal(away.hold(null), false, '切到陆航 / 泊地修理 / 沙盘')
})

test('不演的情形：没有航空战、演习、基地防空、旧战报（重开 kuma）、开关关着、眼前不是出击那一队或还没画出那一队', () => {
  const cases = [
    ['没有航空战', { seiku: null }, fleet1, 0],
    ['演习', { practice: true }, fleet1, 0],
    ['基地防空', { kind: 'baseDefense' }, fleet1, 0],
    ['旧战报', { ageMs: 16_000 }, fleet1, 0],
    ['开关关着', { hitShake: false }, fleet1, 0],
    ['眼前是别的队', {}, fleet2, 0],
    ['DOM 里还是别的队', { shown: 2 }, fleet1, 0],
  ]
  for (const [name, opts, deck, plays] of cases) {
    const h = harness(opts)
    assert.equal(h.hold(deck), false, name)
    assert.equal(h.plays.length, plays, `${name}：调用 playAirRaid ${plays} 次`)
  }
  // 轮到时不该演的那一战，之后切回出击那一队也不补演
  const h = harness()
  assert.equal(h.hold(fleet2), false)
  assert.equal(h.hold(fleet1), false)
  assert.equal(h.plays.length, 0)
  // 空均改定后也演
  const parity = harness({ seiku: 0 })
  assert.equal(parity.hold(fleet1), true, '空均也先演完再画')
  assert.equal(parity.plays[0].tier, 'parity')
})

test('render 里先问要不要压住（在记被弹之前），提交 DOM 前记下眼前是哪一队（文本护栏，逻辑由上面几条切真代码的测）', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'modules', 'ru.ts'), 'utf8')
  const body = src.slice(src.indexOf('const render = (force = false) =>'))
  const at = (s) => {
    const i = body.indexOf(s)
    assert.ok(i >= 0, s)
    return i
  }
  assert.ok(at('holdRenderForAirRaid(') < at('observeFleetHits(deck)'), '压住时这一战的掉血还没记，演完那次重画才记、才播被弹')
  assert.ok(at('shownFleetId = ') < at("commitPaneHtml(pane, 'ru', html)"))
})

test('哪一边没有空母系、也没有能装舰战的舰（伊势改二、秋津丸这类）就画成水侦；深海レ级这类主数据装不了舰战、却实际带着舰载机的算舰载机', () => {
  const ship = (stype, fighterCapable = false, equipTypes = []) => ({ stype, fighterCapable, equipTypes })
  assert.equal(air.airCraftOf([ship(2), ship(11, true)]), 'carrier', '有正规空母')
  for (const stype of [7, 11, 18]) assert.equal(air.airCraftOf([ship(stype)]), 'carrier', `空母系舰种 ${stype}`)
  assert.equal(air.airCraftOf([ship(10, true, [10])]), 'carrier', '伊势改二（能装舰战），只带水侦也算')
  assert.equal(air.airCraftOf([ship(17, true)]), 'carrier', '秋津丸')
  assert.equal(air.airCraftOf([ship(10, false, [10, 11]), ship(5, false, [10]), ship(2)]), 'seaplane', '扶桑改二这类航战、重巡只带水侦水爆')
  assert.equal(air.airCraftOf([ship(10, false, [7, 10])]), 'carrier', 'レ级：装不了舰战，但带着舰爆')
  for (const t of [6, 8, 56, 57, 58]) assert.equal(air.airCraftOf([ship(9, false, [t])]), 'carrier', `带着种别 ${t}`)
  assert.equal(air.airCraftOf([]), 'seaplane')
})

test('飞机与影子都标了属于哪一边（按那一边的贴图画），曳光弹、火星、烟不标', () => {
  for (const tier of ['supremacy', 'superiority', 'parity', 'denial', 'incapability']) {
    for (const a of air.airRaidPlan(tier, STAGE).actors) {
      if (a.kind === 'ally' || a.kind === 'ally-downed') assert.equal(a.side, 'ally')
      else if (a.kind === 'foe' || a.kind === 'foe-downed') assert.equal(a.side, 'foe')
      else if (a.kind === 'shadow') assert.ok(a.side === 'ally' || a.side === 'foe')
      else assert.equal(a.side, undefined, a.kind)
    }
    const plan = air.airRaidPlan(tier, STAGE)
    const shadows = plan.actors.filter((a) => a.kind === 'shadow')
    const planes = plan.actors.filter((a) => ['ally', 'ally-downed', 'foe', 'foe-downed'].includes(a.kind))
    assert.deepEqual(shadows.map((a) => a.side).sort(), planes.map((a) => a.side).sort(), `${tier}：一架一个影子，同一边`)
  }
})

test('接线：按这一战两边的舰判贴图（退避了的不算），交给 playAirRaid', () => {
  const sea = harness({ fShips: [bship(1, [25]), bship(2, [20], { escaped: true })], eShips: [bship(1501)] })
  assert.equal(sea.hold(fleet1), true)
  assert.deepEqual(sea.plays[0].craft, { ally: 'seaplane', foe: 'seaplane' }, '空母退避了，剩下的只带水侦；敌方只有驱逐')
  assert.deepEqual(sea.plays[0].allyPlanes, [{ sprite: 'seaplane', count: 1 }], '剪影也只算没退避的：水侦一架，退避空母的舰战不算')
  const mixed = harness({ fShips: [bship(1, [25])], eShips: [bship(1501, [20])] })
  mixed.hold(fleet1)
  assert.deepEqual(mixed.plays[0].craft, { ally: 'seaplane', foe: 'carrier' }, '敌方实际带着舰战')
})

// 主数据：start2 时按舰种默认＋逐舰例外算出能不能装舰战（只隔离持久化、资源包和语音记录）
test('start2 时按舰种默认＋api_mst_equip_ship 逐舰例外算出 fighterCapable', async () => {
  const { buildSync } = await import('esbuild')
  const os = await import('node:os')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kuma-air-master-'))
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
    store.handle('/kcsapi/api_start2/getData', {
      api_mst_stype: [
        { api_id: 2, api_name: '駆逐艦', api_equip_type: { 1: 1, 2: 0, 6: 0 } },
        { api_id: 10, api_name: '航空戦艦', api_equip_type: { 3: 1, 6: 0, 10: 1, 11: 1 } },
        { api_id: 11, api_name: '正規空母', api_equip_type: { 6: 1, 7: 1, 8: 1 } },
      ],
      api_mst_ship: [
        { api_id: 1, api_name: '駆逐', api_stype: 2 },
        { api_id: 26, api_name: '扶桑改二', api_stype: 10 },
        { api_id: 553, api_name: '伊勢改二', api_stype: 10 },
        { api_id: 83, api_name: '赤城', api_stype: 11 },
        { api_id: 1528, api_name: '戦艦レ級', api_stype: 10 },
        { api_id: 900, api_name: '艦爆だけ', api_stype: 10 },
      ],
      api_mst_equip_ship: { 553: { api_equip_type: { 3: null, 6: null, 7: null, 10: null } }, 900: { api_equip_type: { 7: null, 10: null } } },
      api_mst_slotitem: [],
    }, {}, 1)
    const ships = store.getState().master.ships
    assert.deepEqual([1, 26, 553, 83, 1528, 900].map((id) => ships[id].fighterCapable), [false, false, true, true, false, false], '只认舰战（种别 6），能装舰爆不算')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('我方是水侦：空确只飞一队三架、空优一对两架；空劣空丧空均照旧', () => {
  assert.deepEqual(kinds(air.airRaidPlan('supremacy', STAGE, { allyCraft: 'seaplane' })), { ally: 3, shadow: 3 })
  assert.deepEqual(kinds(air.airRaidPlan('superiority', STAGE, { allyCraft: 'seaplane' })), { ally: 2, shadow: 2 })
  assert.deepEqual(kinds(air.airRaidPlan('supremacy', STAGE, { allyCraft: 'carrier' })), { ally: 9, shadow: 9 }, '舰载机照旧三队')
  assert.deepEqual(kinds(air.airRaidPlan('superiority', STAGE, { allyCraft: 'carrier' })), { ally: 3, shadow: 3 })
  for (const tier of ['denial', 'incapability', 'parity']) {
    assert.deepEqual(air.airRaidPlan(tier, STAGE, { allyCraft: 'seaplane' }), air.airRaidPlan(tier, STAGE), tier)
  }
  // 画法那一层把我方贴图交给编排（文本护栏：renderer 要 DOM，切不出来跑）
  const renderer = fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'air-raid.ts'), 'utf8')
  assert.match(renderer, /airRaidPlan\(tier, stage, \{\s*allyCraft: craft\.ally,\s*allyPlanes: options\.allyPlanes,\s*waves: options\.waves,/)
  assert.match(renderer, /aaCutinY: rowCenterOf\(list, options\.aaCutinShip\),/, '对空 CI 那一行的中线由画法那一层按在籍 id 量')
})

// ---- 白天战斗开场的小动画（他从「看看地图实际作战地图交互元素还有什么是可以加进编队的」的候选里勾的） ----
test('对空 CI（改定「像游戏里面的那样简单不超过或者仅超过少量自身格子」）：舰队那一出开演 0.25 秒后，那一行里连打五发短曳光、每发炸开一小团炮烟与一闪，不出这一行太多；舰队没有航空战时不打', () => {
  const base = air.airRaidPlan('superiority', STAGE)
  const plan = air.airRaidPlan('superiority', STAGE, { aaCutinY: 150 })
  const flak = plan.actors.filter((a) => a.kind === 'tracer')
  assert.equal(flak.length, 5)
  assert.equal(plan.actors.filter((a) => a.kind === 'puff').length, 5)
  assert.equal(plan.actors.filter((a) => a.kind === 'spark').length, 5)
  assert.equal(Math.min(...flak.map((a) => a.delay)), 250)
  const x0 = STAGE.width * 0.3
  for (const t of flak) {
    assert.equal(t.frames[0].y, 150, '从那一行打出')
    assert.ok(t.frames[1].y < 150 && t.frames[1].x > t.frames[0].x, '朝右上')
    assert.ok(150 - t.frames[1].y <= 20, '最高只升 20px，还在这一行里（行中线往上 24px 是行顶）')
    assert.ok(t.frames[1].x - x0 <= 160, '往右不出 160px')
    const burst = plan.actors.find((a) => a.kind === 'puff' && a.frames[0].x === t.frames[1].x && a.frames[0].y === t.frames[1].y)
    assert.ok(burst && Math.abs(burst.delay - (t.delay + 150)) < 1e-6, '打到头炸开')
  }
  // 炮烟、火星炸开后的最大半径（元素 14px × 结束时的缩放 / 2）加上漂移，最多比行顶高出 8px
  for (const a of plan.actors.filter((x) => (x.kind === 'puff' || x.kind === 'spark') && x.delay >= 250)) {
    const top = Math.min(...a.frames.map((f) => f.y - (14 * f.scale) / 2))
    assert.ok(top >= 150 - 24 - 8, `只超出行顶一点：${(150 - 24 - top).toFixed(1)}px`)
  }
  const withWaves = air.airRaidPlan('superiority', STAGE, { aaCutinY: 150, waves: [wave()] })
  assert.equal(Math.min(...withWaves.actors.filter((a) => a.kind === 'tracer').map((a) => a.delay)), 250, '陆航与舰队是同一趟，对空 CI 照样 0.25 秒打')
  assert.equal(air.airRaidPlan(null, STAGE, { aaCutinY: 150, waves: [wave()] }).actors.filter((a) => a.kind === 'tracer').length, 0)
  assert.equal(base.actors.length + 15, plan.actors.length)
})

test('支援舰队：航空支援一队三架掠过上方；炮击支援（改定「跟游戏里面很像的从我方上方打向敌人的弹道」）六发炮弹从左上方外面进来、越落越陡地打向右边列表外；舰队有航空战时跟在后面 0.9 秒，没有就直接来', () => {
  const air1 = air.airRaidPlan('superiority', STAGE, { support: 'air' })
  const top = air1.actors.filter((a) => a.kind === 'ally' && a.delay >= 900)
  assert.equal(top.length, 3, '舰队那一队之后再来一队三架')
  assert.equal(Math.min(...top.map((a) => a.delay)), 900)
  assert.ok(top.every((a) => Math.abs(a.frames[0].y - STAGE.height * 0.16) <= 18), '在列表上方')
  const gun = air.airRaidPlan(null, STAGE, { support: 'shelling' })
  const shells = gun.actors.filter((a) => a.kind === 'shell')
  assert.equal(shells.length, 6)
  assert.equal(Math.min(...shells.map((a) => a.delay)), 0, '舰队没有航空战：直接来')
  for (const sh of shells) {
    const f = sh.frames
    assert.ok(f[0].y < 0 && f[0].x < STAGE.width * 0.35, '从列表左上方外面进来')
    assert.ok(f.at(-1).x > STAGE.width && f.at(-1).y > STAGE.height * 0.2, '打向右边列表外')
    for (let i = 1; i < f.length; i++) {
      assert.ok(f[i].x > f[i - 1].x && f[i].y >= f[i - 1].y, '一路往右下')
      assert.ok(f[i].rotate > f[i - 1].rotate, '越落越陡，弹头顺着弹道转')
      assert.ok(f[i].scale <= f[i - 1].scale, '越低越小')
    }
  }
  assert.equal(Math.min(...air.airRaidPlan('denial', STAGE, { support: 'shelling', waves: [wave(), wave()] }).actors.filter((a) => a.kind === 'shell').map((a) => a.delay)), 900, '陆航与舰队是同一趟，支援照样 0.9 秒到')
  assert.equal(Math.min(...air.airRaidPlan(null, STAGE, { support: 'shelling', waves: [wave()] }).actors.filter((a) => a.kind === 'shell').map((a) => a.delay)), 900, '只有陆航也算有航空战：支援跟在后面')
})

test('接线：对空 CI 那艘、白天支援的种类从这一战取，只有支援、舰队没有航空战时也先演；烟幕、气球他定「气球和烟雾不画吧」，有也不演', () => {
  const stages = [
    { phase: 'support', source: 'api_support_info', air: { seiku: 1 } },
    { phase: 'support', source: 'api_n_support_info', air: null },
  ]
  const h = harness({ seiku: 2, smokeType: 2, balloonCell: true, aaCutinIdx: 7, stages, fShips: [bship(2, [20], { index: 0, rosterId: 11 }), bship(1, [], { index: 7, rosterId: 812 })] })
  assert.equal(h.hold(fleet1), true)
  const p = h.plays[0]
  assert.deepEqual([p.aaCutinShip, p.support], [812, 'air'], 'api_idx 7＝护卫舰队第二艘')
  assert.deepEqual(p.extra, [], '烟幕、气球不往下传')
  const gun = harness({ seiku: null, stages: [{ phase: 'support', source: 'api_support_info', air: null }] })
  assert.equal(gun.hold(fleet1), true, '只有炮击支援也演')
  assert.equal(gun.plays[0].support, 'shelling')
  const nightOnly = harness({ seiku: null, stages: [{ phase: 'support', source: 'api_n_support_info', air: null }] })
  assert.equal(nightOnly.hold(fleet1), false, '夜战支援不算白天这一出')
  assert.equal(harness({ seiku: null, smokeType: 2, balloonCell: true }).hold(fleet1), false, '只有烟幕、气球：不演，直接画')
  const noCi = harness({ seiku: 2, aaCutinIdx: -1 })
  noCi.hold(fleet1)
  assert.equal(noCi.plays[0].aaCutinShip, undefined)
})

// ---- 陆航（他问「看看能不能加入陆航」，选了「先陆航后舰队」「错开叠着飞」） ----
const wave = (over = {}) => ({ squadrons: ['land', 'land', 'fighter', 'land'], count: 58, lost: 0, interceptors: 0, interceptorsLost: 0, ...over })

test('剪影（他定「不需要细分，只用做基础的一些区别」）：Me163B、秋水、Ho229 画飞镖，B-25 画双垂尾，Me 262 与喷气机画喷气机，其余按大类', () => {
  for (const id of [350, 351, 352]) assert.equal(air.planeSpriteOf(48, id), 'dart', `局战 ${id}`)
  assert.equal(air.planeSpriteOf(57, 561), 'dart', 'Ho229 是喷气机种别，也画飞镖')
  assert.equal(air.planeSpriteOf(47, 459), 'b25')
  assert.equal(air.planeSpriteOf(48, 516), 'jet', 'Me 262 是局战种别，画喷气机')
  for (const t of [56, 57, 58]) assert.equal(air.planeSpriteOf(t, 1), 'jet', String(t))
  assert.equal(air.planeSpriteOf(53, 395), 'heavy', '深山')
  for (const t of [47, 49, 41]) assert.equal(air.planeSpriteOf(t, 1), 'land', String(t))
  for (const t of [10, 11, 45]) assert.equal(air.planeSpriteOf(t, 1), 'seaplane', String(t))
  for (const t of [6, 48]) assert.equal(air.planeSpriteOf(t, 1), 'fighter', String(t))
  for (const t of [7, 8, 9, 0]) assert.equal(air.planeSpriteOf(t, 1), 'attacker', String(t))
})

test('我方舰队实际带的飞机：按剪影归类、按搭载架数加总，舰侦、观测机、联络机、飞行艇不算；n 架按比例分（最大余数），多的那类排前面', () => {
  const planes = air.fleetPlanesOf([
    { mstId: 1, type2: 6, count: 20 },
    { mstId: 2, type2: 6, count: 18 },
    { mstId: 3, type2: 8, count: 27 },
    { mstId: 4, type2: 7, count: 0 },
    { mstId: 5, type2: 9, count: 4 },
    { mstId: 6, type2: 25, count: 1 },
    { mstId: 138, type2: 41, count: 1 },
    { mstId: 561, type2: 57, count: 12 },
  ])
  assert.deepEqual(planes, [{ sprite: 'fighter', count: 38 }, { sprite: 'attacker', count: 27 }, { sprite: 'dart', count: 12 }])
  assert.deepEqual(air.fleetSpritesOf(planes, 3), ['fighter', 'fighter', 'attacker'], '38/27/12 分三架：1.48、1.05、0.47，多出的一架给余数最大的战斗机')
  assert.deepEqual(air.fleetSpritesOf(planes, 9), ['fighter', 'fighter', 'fighter', 'fighter', 'fighter', 'attacker', 'attacker', 'attacker', 'dart'])
  assert.deepEqual(air.fleetSpritesOf([{ sprite: 'attacker', count: 1 }, { sprite: 'fighter', count: 5 }], 2), ['fighter', 'fighter'], '0.33 架攻击机让给余数大的')
  assert.deepEqual(air.fleetSpritesOf([], 3), [undefined, undefined, undefined], '没带飞机：按那一边的默认贴图')
  assert.deepEqual(air.fleetPlanesOf([{ mstId: 4, type2: 7, count: 0 }]), [], '舰爆全被打光的那一格不算')
  assert.deepEqual(air.fleetSpritesOf([{ sprite: 'attacker', count: 30 }, { sprite: 'fighter', count: 60 }], 3), ['fighter', 'fighter', 'attacker'], '传进来没排序也是多的那类排前面')
  assert.deepEqual(air.fleetSpritesOf(planes, 0), [])
})

test('舰队那一出我方各架按实际带的飞机画：空确九架分三队（多的那类排头一队），空劣对穿那一队三架；敌机不指定剪影', () => {
  const planes = [{ sprite: 'fighter', count: 60 }, { sprite: 'attacker', count: 30 }]
  const mix = [{ sprite: 'fighter', count: 40 }, { sprite: 'attacker', count: 30 }, { sprite: 'jet', count: 20 }]
  const sup = air.airRaidPlan('supremacy', STAGE, { allyPlanes: mix })
  assert.deepEqual(sup.actors.filter((a) => a.kind === 'ally').map((a) => a.sprite), ['fighter', 'fighter', 'fighter', 'fighter', 'attacker', 'attacker', 'attacker', 'jet', 'jet'], '头一队、第二队、第三队依次取')
  const den = air.airRaidPlan('denial', STAGE, { allyPlanes: planes })
  assert.deepEqual(den.actors.filter((a) => a.kind === 'ally' || a.kind === 'ally-downed').map((a) => a.sprite), ['fighter', 'fighter', 'attacker'])
  assert.ok(den.actors.filter((a) => a.kind === 'foe').every((a) => a.sprite === undefined))
  for (const a of den.actors.filter((x) => x.kind === 'shadow' && x.side === 'ally')) assert.ok(['fighter', 'attacker'].includes(a.sprite), '影子跟着剪影')
  assert.ok(air.airRaidPlan('supremacy', STAGE).actors.every((a) => a.sprite === undefined), '没给飞机：都不指定')
})

test('陆航那一波的横幅（wikiwiki 基地航空隊）：按全部中队的生存率，不到 40% 未归还多数、不到 25% 被害甚大、0% 全灭，边界都是「未满」', () => {
  assert.equal(air.airBaseBannerOf(58, 4), 'none', '活下 93%')
  assert.equal(air.airBaseBannerOf(58, 34), 'none', '活下 41%')
  assert.equal(air.airBaseBannerOf(50, 30), 'none', '正好 40%：不弹')
  assert.equal(air.airBaseBannerOf(58, 38), 'missing', '活下 34%：未归还多数')
  assert.equal(air.airBaseBannerOf(40, 30), 'missing', '正好 25%：还是未归还多数')
  assert.equal(air.airBaseBannerOf(72, 55), 'severe', 'wiki 的例子：活下 17/72＝23.6%')
  assert.equal(air.airBaseBannerOf(58, 57), 'severe')
  assert.equal(air.airBaseBannerOf(58, 58), 'annihilated')
  assert.equal(air.airBaseBannerOf(58, 70), 'annihilated', '报文打下的比起飞的多也算全灭')
  assert.equal(air.airBaseBannerOf(0, 0), 'none', '没有 stage1 架数')
})

test('陆航一波打下几个中队按横幅定（他定「可以用这个来定基地航空队的战损」）：不弹不打下、未归还多数一半、被害甚大四分之三、全灭全部，先殿后再下、上、长机；迎击机至少两架、被打下的都对着敌机，敌机有损失时被没中弹的那架打下一架', () => {
  assert.deepEqual(air.airBaseWavePlan(wave({ lost: 29 })), { downed: [], foeSlots: [], foeDowned: [] }, '掉一半、活下 50%：游戏不弹横幅，不画被打下')
  assert.deepEqual(air.airBaseWavePlan(wave({ lost: 38 })), { downed: [3, 2], foeSlots: [], foeDowned: [] }, '未归还多数：打下殿后与下中队，对空炮火打的')
  assert.deepEqual(air.airBaseWavePlan(wave({ lost: 47 })).downed, [3, 2, 1], '被害甚大：只剩长机')
  assert.deepEqual(air.airBaseWavePlan(wave({ lost: 58 })).downed, [3, 2, 1, 0], '全灭')
  assert.deepEqual(air.airBaseWavePlan(wave({ squadrons: ['land', 'land'], lost: 47 })).downed, [1, 0], '两个中队被害甚大：四舍五入两个')
  assert.deepEqual(air.airBaseWavePlan(wave({ squadrons: ['land', 'land', 'land'], lost: 38 })).downed, [2, 1], '三个中队未归还多数：1.5 四舍五入两个')
  assert.deepEqual(air.airBaseWavePlan(wave({ count: 0, lost: 0 })).downed, [], '没有 stage1 架数')
  assert.deepEqual(air.airBaseWavePlan(wave({ interceptors: 20 })), { downed: [], foeSlots: [1, 2], foeDowned: [] }, '没打下也有两架迎击机掠过')
  assert.deepEqual(air.airBaseWavePlan(wave({ lost: 38, interceptors: 20, interceptorsLost: 3 })), { downed: [3, 2], foeSlots: [3, 2], foeDowned: [] }, '迎击机都在打人：没有空出来的我方那架去打它')
  assert.deepEqual(air.airBaseWavePlan(wave({ lost: 47, interceptors: 20 })).foeSlots, [3, 2, 1], '被打下三个：迎击机也来三架')
  assert.deepEqual(air.airBaseWavePlan(wave({ lost: 6, interceptors: 20, interceptorsLost: 3 })), { downed: [], foeSlots: [1, 2], foeDowned: [1] }, '没弹横幅：上中队打下它对面那架')
  assert.deepEqual(air.airBaseWavePlan(wave({ squadrons: ['land'], lost: 0, interceptors: 9 })).foeSlots, [0], '只有一个中队')
})

test('一次动画（改定「把整个航空判定流程压缩成一次动画」）：陆航、舰队、友军航空合成同一趟，一起出场（只差槽位的 40ms），陆航各中队按机种标剪影；舰队没有航空战时只有陆航那几架', () => {
  const waves = [wave(), wave({ squadrons: ['land', 'fighter'] })]
  const plan = air.airRaidPlan('superiority', STAGE, { waves, seed: 7 })
  const planes = plan.actors.filter((a) => ['ally', 'ally-downed', 'foe', 'foe-downed'].includes(a.kind))
  assert.ok(Math.max(...planes.map((a) => a.delay)) < 9 * 40, '一起出场')
  const allies = plan.actors.filter((a) => a.kind === 'ally' || a.kind === 'ally-downed')
  assert.equal(allies.length, 9, '舰队三架＋陆航六个中队，抽到上限九架')
  assert.ok(allies.filter((a) => a.sprite).every((a) => ['land', 'fighter'].includes(a.sprite)), '陆航按机种')
  assert.ok(plan.totalMs < 2600, `四舍五入也就两秒多：${plan.totalMs}`)
  const four = air.airRaidPlan('supremacy', STAGE, { waves: [wave(), wave(), wave(), wave()], seed: 3 })
  assert.ok(four.totalMs < 2600, '四波陆航也只是一趟')
  const lbasOnly = air.airRaidPlan(null, STAGE, { waves })
  assert.equal(lbasOnly.tier, null)
  assert.equal(lbasOnly.actors.filter((a) => a.kind === 'ally').length, 6, '只有陆航那六个中队')
  assert.equal(air.airRaidPlan(null, STAGE).actors.length, 0)
  assert.deepEqual(air.airRaidPlan('superiority', STAGE, { waves: [] }), air.airRaidPlan('superiority', STAGE), '没有陆航、友军航空时照原来的编队')
  for (const a of plan.actors.filter((x) => x.kind === 'shadow' && x.side === 'ally' && x.sprite)) assert.ok(['land', 'fighter'].includes(a.sprite), '影子跟着剪影')
})

test('单画面上限（改定「设定单画面飞机上限，如果种类很多就随机选择」）：我方最多九架、敌机最多四架（窄框六架、三架）；超出时随机抽、被打下的按比例留（至少一架）；同一个种子每次一样，种类多时不同种子抽到的剪影不同', () => {
  const kinds4 = (k) => wave({ squadrons: [k, k, k, k], lost: 47, interceptors: 24, interceptorsLost: 4 })
  const heavy = { waves: [kinds4('b25'), kinds4('heavy'), kinds4('dart'), kinds4('jet')], friendlyAir: true, allyPlanes: [{ sprite: 'fighter', count: 40 }, { sprite: 'attacker', count: 30 }] }
  const count = (plan, kinds) => plan.actors.filter((a) => kinds.includes(a.kind)).length
  for (const [st, allyCap, foeCap] of [[STAGE, 9, 4], [{ width: 420, height: 290 }, 6, 3]]) {
    const plan = air.airRaidPlan('incapability', st, { ...heavy, seed: 11 })
    assert.equal(count(plan, ['ally', 'ally-downed']), allyCap, `宽 ${st.width}：我方 ${allyCap} 架`)
    assert.ok(count(plan, ['foe', 'foe-downed']) <= foeCap, `宽 ${st.width}：敌机最多 ${foeCap} 架`)
    const downed = count(plan, ['ally-downed'])
    assert.ok(downed >= 1 && downed < allyCap, '被打下的按比例留')
  }
  const a = air.airRaidPlan('supremacy', STAGE, { ...heavy, seed: 5 })
  assert.deepEqual(air.airRaidPlan('supremacy', STAGE, { ...heavy, seed: 5 }), a, '同一个种子同一出')
  const spritesOf = (plan) => plan.actors.filter((x) => x.kind === 'ally' || x.kind === 'ally-downed').map((x) => x.sprite ?? 'default').sort().join(',')
  const variety = new Set([1, 2, 3, 4, 5, 6, 7, 8].map((seed) => spritesOf(air.airRaidPlan('supremacy', STAGE, { ...heavy, seed }))))
  assert.ok(variety.size > 1, '种类多时换个种子抽到的不一样')
  const pool = new Set(['b25', 'heavy', 'dart', 'jet', 'fighter', 'attacker', 'default'])
  assert.ok(spritesOf(a).split(',').every((k) => pool.has(k)), '抽到的都是这一战真有的')
  // 被打下的只占一点点（27 架里一架）时也至少留一架
  const rare = air.airRaidPlan('supremacy', STAGE, { waves: [wave(), wave(), wave(), wave(), wave({ squadrons: ['land', 'land'], lost: 38 })], seed: 4 })
  assert.equal(count(rare, ['ally-downed']), 1, '按比例四舍五入是 0，也留一架')
  // 不超上限时一架不少
  const small = air.airRaidPlan('superiority', STAGE, { waves: [wave({ squadrons: ['land', 'land'] })], friendlyAir: true })
  assert.equal(count(small, ['ally', 'ally-downed']), 3 + 2 + 3)
})

test('同一趟里谁打下谁：舰队对穿的三档来三架敌机、有迎击机的陆航再来两架；被敌机打下的各有一架迎面的；没有迎击机的陆航损失是对空炮火打的；空均、陆航迎击机有损失时各打下一架敌机', () => {
  const count = (plan, kind) => plan.actors.filter((a) => a.kind === kind).length
  const flakOnly = air.airRaidPlan('superiority', STAGE, { waves: [wave({ lost: 38 })] })
  assert.equal(count(flakOnly, 'ally-downed'), 2, '未归还多数：四个中队打下两个')
  assert.equal(count(flakOnly, 'foe'), 0, '没有迎击机、舰队也没对穿：一架敌机都不来')
  assert.equal(count(flakOnly, 'tracer'), 0, '对空炮火打的，没有曳光弹')
  const met = air.airRaidPlan('superiority', STAGE, { waves: [wave({ lost: 38, interceptors: 20 })] })
  assert.equal(count(met, 'foe'), 2, '迎击机两架')
  assert.equal(count(met, 'tracer'), 6, '两架被打下的各挨三发')
  const parity = air.airRaidPlan('parity', STAGE, { waves: [wave({ interceptors: 20, interceptorsLost: 3 })], seed: 2 })
  assert.equal(count(parity, 'foe') + count(parity, 'foe-downed'), 4, '对穿三架＋迎击两架，上限四架')
  assert.equal(count(parity, 'foe-downed'), 2, '空均打下一架、迎击机有损失再打下一架')
  assert.equal(count(parity, 'ally-downed'), 1, '空均我方被打下一架')
})

test('陆航被打下：有迎击机时在和对面那架交错前中弹、最后一发落在机头；没有迎击机时在列表右半边被对空炮火打下，没有曳光弹、中弹前炸开两团炮烟', () => {
  for (const width of [600, 760, 1560]) {
    const st = { width, height: 280 }
    const met = air.airRaidPlan(null, st, { waves: [wave({ lost: 38, interceptors: 20 })] })
    const downs = met.actors.filter((a) => a.kind === 'ally-downed')
    assert.deepEqual(downs.map((d) => d.sprite), ['fighter', 'land'], '下中队是战斗机、殿后是陆攻，各按自己的剪影掉')
    for (const down of downs) {
      const hit = down.frames[2]
      const tHit = down.delay + down.duration * hit.offset
      const foe = met.actors.find((a) => a.kind === 'foe' && a.delay === down.delay && Math.abs(a.frames[1].y - hit.y) < 12)
      const gap = xAt(foe, tHit) - hit.x
      assert.ok(gap > 20 && gap < 60, `宽 ${width}：中弹时两机隔 ${gap.toFixed(1)}px`)
      const last = met.actors.filter((a) => a.kind === 'tracer' && Math.abs(a.frames[1].y - hit.y) < 1e-6).sort((a, b) => a.delay - b.delay).at(-1)
      assert.ok(Math.abs(last.delay + last.duration - tHit) < 1e-6 && Math.abs(last.frames[1].x - (hit.x + 4)) < 1e-6)
    }

    const flak = air.airRaidPlan(null, st, { waves: [wave({ lost: 38 })] })
    assert.equal(flak.actors.filter((a) => a.kind === 'ally-downed').length, 2)
    assert.equal(flak.actors.filter((a) => a.kind === 'tracer').length, 0, '没有迎击机就没有曳光弹')
    assert.equal(flak.actors.filter((a) => a.kind === 'foe').length, 0)
    for (const d of flak.actors.filter((a) => a.kind === 'ally-downed')) {
      const h = d.frames[2]
      const t = d.delay + d.duration * h.offset
      assert.ok(h.x > width * 0.45 && h.x < width * 0.8, `在列表右半边中弹：${h.x.toFixed(0)}/${width}`)
      const bursts = flak.actors.filter((a) => a.kind === 'puff' && a.delay < t && a.delay > t - 200 && Math.abs(a.frames[0].y - h.y) < 12)
      assert.equal(bursts.length, 2, '中弹前两团炮烟')
    }
  }
})

test('接线：从这一战的陆航各段取出各波（中队按机种、损失与迎击机取那一波自己的航空战），舰队没有航空战、只有陆航时也演', () => {
  const master = { 169: { type2: 47 }, 20: { type2: 6 }, 178: { type2: 41 } }
  const stages = [
    { phase: 'lbas', squadronPlanes: [{ mstId: 169, count: 18 }, { mstId: 20, count: 18 }, { mstId: 178, count: 0 }], air: { fCount: 36, fLost: 2, fLost2: 5, eCount: 12, eLost: 1 } },
    { phase: 'gun1' },
    { phase: 'lbas', squadronPlanes: [{ mstId: 178, count: 4 }], air: null },
  ]
  const h = harness({ seiku: null, stages, slotitems: master })
  assert.equal(h.hold(fleet1), true, '舰队没有航空战，陆航来过也演')
  assert.equal(h.plays[0].tier, null)
  assert.deepEqual(h.plays[0].waves, [
    { squadrons: ['land', 'fighter'], count: 36, lost: 7, interceptors: 12, interceptorsLost: 1 },
    { squadrons: ['land'], count: 0, lost: 0, interceptors: 0, interceptorsLost: 0 },
  ])
  const none = harness({ seiku: null, stages: [{ phase: 'lbas', squadronPlanes: [], air: null }] })
  assert.equal(none.hold(fleet1), false, '没有中队的陆航段不算')
})


// ---- 夜战开场（同一批勾的「夜战开场」） ----
test('夜战开场：整块列表先暗下来再亮回去（至少 1 秒），暗幕画在最底下；什么都没有时只暗一下', () => {
  const bare = air.nightOpeningPlan(STAGE)
  assert.deepEqual(bare.actors.map((a) => a.kind), ['night-veil'])
  assert.equal(bare.totalMs, 1000)
  const veil = bare.actors[0]
  assert.deepEqual(veil.frames.map((f) => f.opacity), [0, 1, 1, 0])
  assert.ok(Math.abs(veil.frames[1].offset * veil.duration - 250) < 1e-6, '0.25 秒暗下来')
  assert.ok(Math.abs((1 - veil.frames[2].offset) * veil.duration - 300) < 1e-6, '0.3 秒亮回去')
  const full = air.nightOpeningPlan(STAGE, { flareY: 120, enemyFlare: true, contact: true, friendly: 'shelling', support: 'air' })
  assert.equal(full.actors[0].kind, 'night-veil', '暗幕先排＝最底下')
  const end = Math.max(...full.actors.slice(1).map((a) => a.delay + a.duration))
  assert.equal(full.totalMs, end + 200, '各样演完再亮回去')
  assert.equal(full.actors[0].duration, full.totalMs)
})

// 维护者 2026-12-02：「照明弹的动画改成目标舰投到画面右侧的外面，然后有一个漏进来的泛光特效」
test('照明弹：我方从那一行往右上抛出列表右边缘、泛光从右边缘外漏进来闪两下淡掉；敌方从右边缘外丢进来、在我方上空炸开；夜侦是一架水侦慢慢掠过上方', () => {
  const plan = air.nightOpeningPlan(STAGE, { flareY: 150, enemyFlare: true, contact: true })
  const flares = plan.actors.filter((a) => a.kind === 'flare')
  assert.equal(flares.length, 2)
  const ally = flares.find((f) => f.frames[0].y === 150)
  assert.ok(ally, '从那一行抛出去')
  assert.ok(ally.frames[0].x < STAGE.width * 0.5)
  for (let i = 1; i < ally.frames.length; i++) assert.ok(ally.frames[i].x > ally.frames[i - 1].x, '一路往右')
  assert.ok(ally.frames.at(-1).x > STAGE.width, '飞出右边缘')
  const highest = Math.min(...ally.frames.map((f) => f.y))
  assert.ok(highest < 150 && 150 - highest <= 56, `往上抛、只高出那一行一点：${150 - highest}px`)
  assert.ok(ally.frames.every((f) => f.opacity === 1), '飞出去之前一直亮着，不在列表里淡掉')
  const leaks = plan.actors.filter((a) => a.kind === 'flare-leak')
  assert.equal(leaks.length, 1, '我方那颗不再在列表里炸开，换成漏进来的泛光')
  const leak = leaks[0]
  assert.ok(leak.frames.every((f) => f.x > STAGE.width), '泛光的圆心在右边缘外，只有一半漏进来')
  assert.ok(Math.abs(leak.frames[0].y - ally.frames.at(-1).y) < 1e-6, '在照明弹飞出去的地方')
  assert.ok(leak.delay >= ally.delay + ally.duration * 0.8 && leak.delay <= ally.delay + ally.duration, '飞出去那一刻漏进来')
  const ops = leak.frames.map((f) => f.opacity)
  assert.equal(ops[0], 0)
  assert.equal(ops.at(-1), 0)
  assert.ok(ops.some((o, i) => i > 1 && i < ops.length - 1 && o > ops[i - 1]), `闪两下：${ops.join(' → ')}`)
  // 维护者 2026-12-02：「敌方照明弹同理也是从框外丢过来的」
  const enemy = flares.find((f) => f !== ally)
  assert.ok(enemy.frames[0].x > STAGE.width, '敌方从右边缘外丢进来')
  for (let i = 1; i < enemy.frames.length; i++) assert.ok(enemy.frames[i].x < enemy.frames[i - 1].x, '一路往左飞进来')
  const glows = plan.actors.filter((a) => a.kind === 'flare-glow')
  assert.equal(glows.length, 1, '炸开一片光的只有敌方那颗')
  const burst = enemy.frames.find((f) => f.x === glows[0].frames[0].x && f.y === glows[0].frames[0].y)
  assert.ok(burst && burst.x < STAGE.width && burst.y >= 14, '在列表里、我方上空炸开，不过顶边')
  assert.ok(Math.abs(glows[0].delay - (enemy.delay + enemy.duration * burst.offset)) < 1e-6, '飞到那一刻炸开')
  assert.ok(enemy.frames.at(-1).y > burst.y && enemy.frames.at(-1).opacity === 0, '炸开后往下坠着淡出')
  assert.equal(Math.min(...air.nightOpeningPlan(STAGE, { flareY: 30 }).actors.find((a) => a.kind === 'flare').frames.map((f) => f.y)), 10, '抛不过顶边')
  const scout = plan.actors.find((a) => a.kind === 'ally')
  assert.equal(scout.sprite, 'seaplane')
  assert.ok(scout.duration >= 1800 && scout.frames[1].y < STAGE.height * 0.2, '慢慢掠过上方')
})

test('友军舰队与夜战支援在暗下来之后从左边来（0.7 秒）；两样都有时支援再晚 0.3 秒', () => {
  const both = air.nightOpeningPlan(STAGE, { friendly: 'shelling', support: 'shelling' })
  const shells = both.actors.filter((a) => a.kind === 'shell').sort((a, b) => a.delay - b.delay)
  assert.equal(shells.length, 12)
  const expected = [...Array.from({ length: 6 }, (_, i) => 700 + 70 * i), ...Array.from({ length: 6 }, (_, i) => 1000 + 70 * i)].sort((a, b) => a - b)
  assert.deepEqual(shells.map((a) => a.delay), expected, '友军 0.7 秒起、支援 1.0 秒起，各六发')
  const air1 = air.nightOpeningPlan(STAGE, { support: 'air' })
  assert.equal(Math.min(...air1.actors.filter((a) => a.kind === 'ally').map((a) => a.delay)), 700)
})

test('接线：夜战包并进同一战、开幕夜战各演一次夜战开场；照明弹那艘按夜战那一队的位置找（联合舰队夜战是护卫舰队）', async () => {
  const ships = [bship(2, [20], { fleet: 'main', position: 0, index: 0, rosterId: 11 }), bship(1, [], { fleet: 'main', position: 2, index: 2, rosterId: 13 }), bship(1, [], { fleet: 'escort', position: 2, index: 8, rosterId: 82 })]
  const merged = harness({ hasNight: true, flarePos: [2, 1], nightContact: [102, -1], fShips: ships, friendShips: [{}], stages: [{ phase: 'support', source: 'api_n_support_info', air: null }] })
  assert.equal(merged.hold(fleet1), true)
  assert.equal(merged.plays.length, 0, '白天那一出不补演')
  const n = merged.nights[0]
  assert.deepEqual([n.flareShip, n.enemyFlare, n.contact, n.friendly, n.support], [13, true, true, 'shelling', 'shelling'])
  const escort = harness({ hasNight: true, flarePos: [2, -1], activeDeck: [2, 1], fShips: ships })
  escort.hold(fleet1)
  assert.deepEqual([escort.nights[0].flareShip, escort.nights[0].enemyFlare, escort.nights[0].contact, escort.nights[0].friendly, escort.nights[0].support], [82, false, false, undefined, undefined])
  const opening = harness({ kind: 'nightonly', seiku: null })
  assert.equal(opening.hold(fleet1), true, '开幕夜战')
  assert.equal(opening.nights.length, 1)
  await wait(80)
  opening.sortie.battle = { ...opening.sortie.battle, kind: 'day', hasNight: false }
  assert.equal(opening.hold(fleet1), false, '同一战的白天那一出不会再演')
  const friendlyNight = harness({ hasNight: true, stages: [{ phase: 'friendly' }] })
  friendlyNight.hold(fleet1)
  assert.equal(friendlyNight.nights[0].friendly, 'shelling', '友军夜战段')
  const flareless = harness({ hasNight: true, flarePos: [-1, -1] })
  flareless.hold(fleet1)
  assert.equal(flareless.nights[0].flareShip, undefined)
  assert.equal(harness({ hasNight: true, ageMs: 16_000 }).hold(fleet1), false, '旧战报不演')
})

test('接线：白天的友军航空（api_friendly_kouku）并进航空战那一趟，只有它时也演', () => {
  const h = harness({ seiku: null, stages: [{ phase: 'friendlyAir', air: { seiku: 2 } }] })
  assert.equal(h.hold(fleet1), true)
  const plan = air.airRaidPlan(null, STAGE, { friendlyAir: true })
  const allies = plan.actors.filter((a) => a.kind === 'ally')
  assert.equal(allies.length, 3)
  assert.ok(allies.every((a) => a.sprite === undefined && a.delay < 200), '三架、默认样子、一起出场')
  const both = air.airRaidPlan('superiority', STAGE, { support: 'shelling', friendlyAir: true })
  const together = both.actors.filter((a) => a.kind === 'ally')
  assert.equal(together.length, 6, '舰队三架＋友军三架同一趟')
  assert.ok(together.every((a) => a.delay < 300))
  assert.equal(Math.min(...both.actors.filter((a) => a.kind === 'shell').map((a) => a.delay)), 900, '支援照样跟在后面')
})

// ---- MVP（同一批勾的） ----
test('MVP：那一行一道金光从左扫到右、名字一带蹦出四颗星（转着变大再缩没）；两个 MVP 前后错开 0.18 秒', () => {
  const plan = air.mvpPlan(STAGE, [{ y: 100, emblem: 'battle-star' }, { y: 200 }])
  const sweeps = plan.actors.filter((a) => a.kind === 'mvp-sweep')
  const stars = plan.actors.filter((a) => a.kind === 'star')
  assert.equal(sweeps.length, 2)
  assert.equal(stars.length, 8)
  assert.deepEqual(sweeps.map((a) => a.delay), [0, 180])
  for (const s of sweeps) {
    assert.ok(s.frames[0].x < 0 && s.frames.at(-1).x > STAGE.width, '扫过整行')
    assert.deepEqual(s.frames.map((f) => f.opacity), [0, 1, 1, 0])
    assert.ok(s.frames.every((f) => f.y === s.frames[0].y), '贴着那一行')
  }
  for (const st of stars) {
    const row = Math.abs(st.frames[0].y - 100) < Math.abs(st.frames[0].y - 200) ? 100 : 200
    assert.ok(Math.abs(st.frames[0].y - row) <= 12 && st.frames[0].x < STAGE.width * 0.4, '名字一带')
    assert.ok(st.frames[1].scale > 1 && st.frames.at(-1).scale < st.frames[1].scale, '变大再缩')
    assert.ok(st.frames.at(-1).rotate > st.frames[0].rotate, '转着')
    assert.equal(st.frames.at(-1).opacity, 0)
  }
  assert.equal(plan.totalMs, Math.max(...plan.actors.map((a) => a.delay + a.duration)))
  assert.equal(air.mvpPlan(STAGE, []).actors.length, 0)
  assert.deepEqual(stars.map((st) => st.emblem), ['battle-star', 'battle-star', 'battle-star', 'battle-star', 'sparkle', 'sparkle', 'sparkle', 'sparkle'], '星按那一国的奖励星，没给国籍是金色闪星')
})

// 切 ru.ts 真代码：mvpShipsDue
const mvpHarness = ({ mvp = 1, mvpCombined = -1, practice = false, ageMs = 0, hitShake = true, shown = 1, result = true } = {}) => {
  const ships = [
    { fleet: 'main', position: 0, rosterId: 11, mstId: 1 },
    { fleet: 'main', position: 1, rosterId: 12, mstId: 2 },
    { fleet: 'escort', position: 2, rosterId: 83, mstId: 3 },
  ]
  const sortie = { active: true, practice, startTs: 1795881566154, battleCount: 3, updatedTs: Date.now() - ageMs, battle: { fShips: ships, result: result ? { mvp, mvpCombined } : null } }
  const flags = { hitShake }
  const { api } = runtimeHost().extract('src/renderer/modules/ru.ts', ['mvpShipsDue'], {
    // 国籍按 api_sort_id 的号段：大和 1xxx 日本、Iowa 32xxx 美国、未收录的号段判不出
    mg: { sortie, master: { ships: { 1: { sortId: 1131 }, 2: { sortId: 32231 }, 3: { sortId: 99999 } } } },
    hitShakeEnabled: () => flags.hitShake,
    document: { visibilityState: 'visible' },
    shipInSortie: (id) => [11, 12].includes(id),
    shownFleetId: shown,
  })
  return { due: api.mvpShipsDue, sortie, flags }
}

test('接线：结算刚到、眼前就是出击那一队时给 MVP 那一行闪金光；联合舰队主力、护卫各一个；每一战一次', () => {
  const h = mvpHarness({ mvp: 1 })
  assert.deepEqual(h.due(fleet1), [{ ship: 12, emblem: 'battle-star' }], '美国舰：战斗之星')
  assert.deepEqual(h.due(fleet1), [], '同一战不再闪')
  h.sortie.battleCount = 4
  h.sortie.battle.result = { mvp: 0, mvpCombined: 2 }
  assert.deepEqual(h.due(fleet1), [{ ship: 11, emblem: 'sakura' }, { ship: 83, emblem: 'sparkle' }], '联合舰队：主力第一艘（日本樱花）、护卫第三艘（判不出国籍：金色闪星）')
  const late = mvpHarness({ result: false })
  assert.deepEqual(late.due(fleet1), [], '还没结算')
  late.sortie.battle.result = { mvp: 0, mvpCombined: -1 }
  assert.deepEqual(late.due(fleet1), [{ ship: 11, emblem: 'sakura' }], '结算到了再闪（没结算那一次不算轮过）')
  assert.deepEqual(mvpHarness({ ageMs: 16_000 }).due(fleet1), [], '旧结算（重开 kuma）')
  assert.deepEqual(mvpHarness({ practice: true }).due(fleet1), [], '演习')
  assert.deepEqual(mvpHarness({ hitShake: false }).due(fleet1), [], '被弹动画关着')
  assert.deepEqual(mvpHarness().due(fleet2), [], '眼前不是出击那一队')
  assert.deepEqual(mvpHarness({ shown: 2 }).due(fleet1), [], 'DOM 里还是别的队')
  assert.deepEqual(mvpHarness({ mvp: -1 }).due(fleet1), [], '没有 MVP')
  assert.deepEqual(mvpHarness().due(null), [], '眼前不是舰队页')
})

test('render 里先记下眼前是哪一队、再问要不要闪 MVP，排到下一帧（提交之后）才在列表上演，且不动「DOM 没换就不重绑」那一句（文本护栏）', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'modules', 'ru.ts'), 'utf8')
  const body = src.slice(src.indexOf('const render = (force = false) =>'))
  const at = (s) => {
    const i = body.indexOf(s)
    assert.ok(i >= 0, s)
    return i
  }
  assert.ok(at('shownFleetId = ') < at('mvpShipsDue('))
  assert.ok(at('mvpShipsDue(') < at('requestAnimationFrame(() => {'))
  assert.ok(at('requestAnimationFrame(() => {') < at('playMvp(mvpList, mvpShips)'))
  assert.ok(at('playMvp(mvpList, mvpShips)') < at("if (!commitPaneHtml(pane, 'ru', html)) return"), '排在提交那一句前面，回调到下一帧才跑')
})

// ---- 窄框取舍（他选「减量加缩小」） ----
const peakPlanes = (plan, W) => {
  const at = (a, t) => {
    const k = (t - a.delay) / a.duration
    if (k < 0 || k > 1) return null
    const f = a.frames
    for (let i = 1; i < f.length; i++) {
      if (k <= f[i].offset) {
        const u = f[i].offset === f[i - 1].offset ? 1 : (k - f[i - 1].offset) / (f[i].offset - f[i - 1].offset)
        return { x: f[i - 1].x + (f[i].x - f[i - 1].x) * u, o: f[i - 1].opacity + (f[i].opacity - f[i - 1].opacity) * u }
      }
    }
    return null
  }
  const planes = plan.actors.filter((a) => ['ally', 'foe', 'ally-downed', 'foe-downed'].includes(a.kind))
  let peak = 0
  for (let t = 0; t <= plan.totalMs; t += 50) peak = Math.max(peak, planes.filter((a) => { const s = at(a, t); return s && s.o > 0.3 && s.x > 0 && s.x < W }).length)
  return peak
}

test('窄框的门槛：编队列表不到 600 宽', () => {
  assert.equal(air.isCompactStage({ width: 599, height: 280 }), true)
  assert.equal(air.isCompactStage({ width: 600, height: 280 }), false)
  assert.equal(air.COMPACT_STAGE_WIDTH, 600)
})

test('窄框：空确三队改两队；同一趟的上限降到我方六架、敌机三架（原先「陆航只演首尾两波、每波两个中队」由上限取代）；宽框不变', () => {
  const st = { width: 420, height: 290 }
  const heavy = (over = {}) => wave({ squadrons: ['b25', 'heavy', 'b25', 'fighter'], lost: 47, interceptors: 24, interceptorsLost: 4, ...over })
  const four = [heavy(), heavy({ squadrons: ['land', 'land', 'land', 'land'] }), heavy(), heavy({ squadrons: ['dart', 'jet', 'fighter', 'fighter'] })]
  const plan = air.airRaidPlan('supremacy', st, { waves: four, seed: 9 })
  assert.equal(plan.actors.filter((a) => a.kind === 'ally' || a.kind === 'ally-downed').length, 6)
  assert.ok(plan.actors.filter((a) => a.kind === 'foe' || a.kind === 'foe-downed').length <= 3)
  assert.ok(peakPlanes(plan, st.width) <= 9, `窄框最重那档同时不超过 9 架：${peakPlanes(plan, st.width)}`)
  assert.equal(air.airRaidPlan('supremacy', st).actors.filter((a) => a.kind === 'ally').length, 6, '只有舰队时空确两队六架')
  const wide = air.airRaidPlan('supremacy', { width: 760, height: 280 }, { waves: four, seed: 9 })
  assert.equal(wide.actors.filter((a) => a.kind === 'ally' || a.kind === 'ally-downed').length, 9)
  assert.equal(air.airRaidPlan('supremacy', { width: 760, height: 280 }).actors.filter((a) => a.kind === 'ally').length, 9)
})

test('窄框缩小：画法那一层给整层挂 .compact，样式表把飞机、影子、曳光弹的尺寸缩到八成（文本护栏）', () => {
  const renderer = fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'air-raid.ts'), 'utf8')
  assert.ok(renderer.includes("host.className = isCompactStage(stage) ? 'air-raid compact' : 'air-raid'"))
  const css = fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'index.html'), 'utf8')
  assert.ok(css.includes('.air-raid.compact :is(.air-plane, .air-shadow) { width: 21px; height: 14.4px;'), '26×18 的八成')
  assert.ok(css.includes('.air-raid.compact :is(.air-plane, .air-shadow).land { width: 28.8px; height: 19.2px;'), '36×24 的八成')
  assert.ok(css.includes('.air-raid.compact :is(.air-plane, .air-shadow).heavy { width: 32px; height: 22.4px;'), '40×28 的八成')
  assert.ok(css.includes('.air-raid.compact .air-tracer { width: 21px;'))
})

test('MVP 的各国奖励星（改定「MVP根据每个国家的设计不一样的“奖励星”，比如美国的是战斗之星」）：十二国各一款，判不出国籍是金色闪星', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(air.mvpEmblemOf), [
    'sakura', 'iron-cross', 'stella', 'battle-star', 'bath-star', 'legion', 'red-star', 'thai-star', 'war-cross', 'polar-star', 'william-cross', 'commonwealth-star',
  ])
  for (const id of [0, -1, 13]) assert.equal(air.mvpEmblemOf(id), 'sparkle')
  assert.equal(new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(air.mvpEmblemOf)).size, 12, '各国不重样')
  // 画法那一层每一款都有图形（文本护栏）
  const renderer = fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'air-raid.ts'), 'utf8')
  const svgTable = renderer.slice(renderer.indexOf('const EMBLEM_SVG'), renderer.indexOf('/** 小牌子上的图标怎么画'))
  for (const key of ['sakura', 'iron-cross', 'stella', 'battle-star', 'bath-star', 'legion', 'red-star', 'thai-star', 'war-cross', 'polar-star', 'william-cross', 'commonwealth-star', 'sparkle']) {
    assert.ok(new RegExp(`(^|\\s|')${key}'?: `, 'm').test(svgTable), `${key} 有图形`)
  }
})

test('样式：我方照明弹漏进来的泛光——圆心放在右边缘外的一大团光，颜色只取主题变量，窄框缩小', () => {
  const html = fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'index.html'), 'utf8')
  const rule = html.match(/\.air-raid \.air-flare-leak \{([^}]*)\}/)?.[1]
  assert.ok(rule, '有 .air-flare-leak 的样式（renderer/air-raid 按角色种类挂 air-<kind>）')
  assert.match(rule, /border-radius: 50%; background: radial-gradient\(circle, color-mix\(in srgb, var\(--air-flare\)/)
  assert.doesNotMatch(rule, /#[0-9a-f]{3,8}\b|rgba?\(/i)
  assert.match(html, /\.air-raid\.compact \.air-flare-leak \{ width: 420px;/)
})
