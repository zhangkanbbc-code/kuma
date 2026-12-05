// 编队被弹的空袭动画（维护者 2026-12-01 定）：
// 航空攻击与空母的昼间炮击按「俯冲投弹 / 反跳爆击 / 舰攻投雷」演；不画来袭的飞机，俯冲与反跳的弹孔落在行宽 50%–80%，
// 当作从对面打过来；高处来的炸弹从本行右上角外一点切进来，尽量画在本行里。
// 一次掉血仍只演一下（他裁「不接逐发排开、保持合成一下」）：只在这一下以空袭为主时才按空袭演。
// 暴击、擦伤、护卫替身、陆上型曲射、潜艇雷击这一轮做过审片、他定不接，这里也钉着没有混进来。
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { runtimeHost } from '../scripts/lib/player-view-runtime.mjs'
import { renderRow, reset, setHitCrack, setHitFracture, setHitShake } from './fixtures/render-ru-row.mjs'

const require = createRequire(import.meta.url)
const ROOT = fileURLToPath(new URL('..', import.meta.url))
const load = (name) => {
  const file = path.join(ROOT, 'dist', 'shared', `${name}.js`)
  assert.ok(fs.existsSync(file), `缺少 dist/shared/${name}.js（先 npm run build）`)
  return require(file)
}
const read = (...rel) => fs.readFileSync(path.join(ROOT, ...rel), 'utf8').replace(/\r\n/g, '\n')

// ---- 归因：这一下里空袭各占多少 ----

// 敌方 mstId → 舰种：1501 驱逐（2）、1510 正规空母（11）
const STYPE = { 1501: 2, 1510: 11 }
const opts = (drop, targetStype = 2) => ({ stypeOf: (id) => STYPE[id] ?? null, slotTypeOf: () => null, targetStype, drop })
let stageSeq = 0
const atk = (phase, hits, extra = {}) => ({ phase, side: 1, attacker: -1, stage: ++stageSeq, action: 0, ciKind: null, ciType: null, hits, ...extra })
const hit = (target, damage, extra = {}) => ({ target, damage, ...extra })
const battle = (attacks, stages = []) => ({
  fShips: [{ index: 0, rosterId: 501 }, { index: 1, rosterId: 502 }],
  eShips: [{ index: 0, mstId: 1501 }, { index: 1, mstId: 1510 }],
  attacks,
  stages,
})

test('归因：航空攻击的雷击算舰攻、爆击算俯冲、旧快照没记爆雷的也算俯冲、雷爆同中各一半；空母昼间炮击算俯冲', () => {
  const { analyzeShipHitReport } = load('hit-report')
  const b = battle([
    atk('air', [hit(0, 6, { airKind: 'torpedo' })]),
    atk('air2', [hit(0, 4, { airKind: 'bomb' })]),
    atk('lbas', [hit(0, 3)]),
    atk('air', [hit(0, 10, { airKind: 'both' })]),
    atk('gun1', [hit(0, 7)], { attacker: 1 }),
    atk('gun2', [hit(0, 5)], { attacker: 0 }),
  ])
  const r = analyzeShipHitReport(b, 501, opts({ before: 80, after: 45 }))
  assert.deepEqual(r.airDmg, { dive: 4 + 3 + 5 + 7, skip: 0, 'aerial-torp': 6 + 5 })
  assert.deepEqual(r.shellHits, [4, 3, 5, 7, 5], '炮击、雷击的分法不变：空袭只是另记一份占比')
})

test('归因：stage3 的 sp_list 记着这一格挨了反跳爆击，那一阶段的爆击算反跳；别的舰位、别的阶段照旧算俯冲', () => {
  const { analyzeShipHitReport } = load('hit-report')
  const a1 = atk('air', [hit(0, 9, { airKind: 'bomb' }), hit(1, 8, { airKind: 'bomb' })])
  const a2 = atk('air2', [hit(0, 4, { airKind: 'bomb' })])
  const b = battle([a1, a2], [{ order: a1.stage, phase: 'air', air: { spAttackF: [{ pos: 0, kinds: [1] }] } }, { order: a2.stage, phase: 'air2', air: {} }])
  assert.deepEqual(analyzeShipHitReport(b, 501, opts({ before: 40, after: 27 })).airDmg, { dive: 4, skip: 9, 'aerial-torp': 0 })
  assert.deepEqual(analyzeShipHitReport(b, 502, opts({ before: 40, after: 32 })).airDmg, { dive: 8, skip: 0, 'aerial-torp': 0 })
})

test('归因：潜水舰挨的航空反潜不算空袭；没对上战报的兜底也没有空袭', () => {
  const { analyzeShipHitReport } = load('hit-report')
  const sub = analyzeShipHitReport(battle([atk('air', [hit(1, 3, { airKind: 'bomb' })])]), 502, opts({ before: 20, after: 17 }, 13))
  assert.deepEqual(sub.airDmg, { dive: 0, skip: 0, 'aerial-torp': 0 })
  assert.deepEqual(analyzeShipHitReport(null, 501, opts({ before: 20, after: 15 })).airDmg, { dive: 0, skip: 0, 'aerial-torp': 0 })
})

// ---- 演法、落点、来路时长 ----

const ZONES = () =>
  load('hit-glass').rowZonesOf({
    width: 1036,
    height: 48,
    whoRight: 190,
    hpc: { x0: 656, x1: 760, y0: 12, y1: 36 },
    fa2: { x0: 766, x1: 820, y0: 16, y1: 32 },
    cond: { x0: 826, x1: 858, y0: 8, y1: 40 },
    eq: { x0: 926, x1: 1030, y0: 12, y1: 36 },
    eqContentRight: 1030,
  })
const report = (parts) => {
  const shellHits = parts.shell ?? []
  const torpHits = parts.torp ?? []
  const sum = (xs) => xs.reduce((t, v) => t + v, 0)
  const shellDmg = sum(shellHits)
  const torpDmg = sum(torpHits)
  const surface = shellDmg + torpDmg
  return {
    shellHits,
    torpHits,
    aswHits: parts.asw ?? [],
    shellDmg,
    torpDmg,
    aswDmg: sum(parts.asw ?? []),
    totalDmg: surface + sum(parts.asw ?? []),
    shellRatio: surface ? shellDmg / surface : 0,
    torpRatio: surface ? torpDmg / surface : 0,
    dominant: parts.asw?.length && !surface ? 'asw' : torpDmg / surface >= 0.7 ? 'torp' : shellDmg / surface >= 0.7 ? 'shell' : 'mixed',
    fallback: false,
    airDmg: { dive: 0, skip: 0, 'aerial-torp': 0, ...parts.air },
  }
}
const apply = (r, seed = 7, shipId = 901) => {
  const { applyHitReport, emptyDamageState } = load('hit-damage')
  const lost = Math.round(r.totalDmg)
  return applyHitReport({ shipId, state: emptyDamageState(seed), report: r, before: 82, after: 82 - lost, max: 82, zones: ZONES() })
}

test('俯冲为主：整行往下砸（slam）、来路 300ms、弹孔落在行宽 50%–80%（抽 200 次）', () => {
  const { HIT_REPORT_FX } = load('fleet-fx-timing')
  const { CENTER_RIGHT_BAND } = load('hit-glass')
  const xs = []
  for (let seed = 1; seed <= 200; seed++) {
    const { motion, newHoles } = apply(report({ shell: [14], air: { dive: 14 } }), seed, 900 + (seed % 9))
    assert.equal(motion.kind, 'slam')
    assert.equal(motion.air, 'dive')
    assert.equal(motion.leadMs, HIT_REPORT_FX.airLead.dive)
    for (const hole of newHoles) xs.push(hole.x / 1036)
  }
  assert.ok(xs.length >= 190, `弹孔都落得下：${xs.length}`)
  assert.ok(Math.min(...xs) >= CENTER_RIGHT_BAND.from - 1e-9 && Math.max(...xs) <= CENTER_RIGHT_BAND.to + 1e-9, `落点 ${Math.min(...xs).toFixed(2)}–${Math.max(...xs).toFixed(2)}`)
  assert.deepEqual([CENTER_RIGHT_BAND.from, CENTER_RIGHT_BAND.to], [0.5, 0.8])
})

test('反跳为主：水平后坐、来路 480ms、弹孔同样偏中间靠右；炮击为主的照旧散在整行', () => {
  const { HIT_REPORT_FX } = load('fleet-fx-timing')
  const skip = apply(report({ shell: [12], air: { skip: 12 } }))
  assert.deepEqual([skip.motion.kind, skip.motion.air, skip.motion.leadMs], ['shell', 'skip', HIT_REPORT_FX.airLead.skip])
  const gunXs = []
  for (let seed = 1; seed <= 200; seed++) {
    const { motion, newHoles } = apply(report({ shell: [14] }), seed, 900 + (seed % 9))
    assert.deepEqual([motion.kind, motion.air, motion.leadMs], ['shell', null, 0])
    for (const hole of newHoles) gunXs.push(hole.x / 1036)
  }
  assert.ok(Math.min(...gunXs) < 0.4 && Math.max(...gunXs) > 0.85, '炮击不受空袭的落点限制')
})

test('舰攻为主：照鱼雷倾侧进水、来路 300ms（换成从行外钻进来的那一道）、不留弹孔', () => {
  const { HIT_REPORT_FX } = load('fleet-fx-timing')
  const { motion, newHoles, state } = apply(report({ torp: [20], air: { 'aerial-torp': 20 } }))
  assert.deepEqual([motion.kind, motion.air, motion.leadMs], ['torp', 'aerial-torp', HIT_REPORT_FX.airLead['aerial-torp']])
  assert.equal(newHoles.length, 0)
  assert.ok(state.water > 0 && state.listDeg > 0, '进水与倾侧照旧')
})

test('只在以空袭为主时按空袭演：混进来的空袭不到一半就照原样演', () => {
  const { airDeliveryOf } = load('hit-damage')
  assert.equal(airDeliveryOf(report({ shell: [20, 5], air: { dive: 5 } })), null, '炮击 20 + 俯冲 5：按炮击')
  assert.equal(airDeliveryOf(report({ shell: [10, 10], air: { dive: 10 } })), 'dive', '一半算为主')
  assert.equal(airDeliveryOf(report({ shell: [6, 9], air: { dive: 6, skip: 9 } })), 'skip', '俯冲与反跳都有：按多的那个')
  assert.equal(airDeliveryOf(report({ torp: [20, 6], air: { 'aerial-torp': 6 } })), null, '水面舰雷击为主：照原样的航迹')
  assert.equal(airDeliveryOf(report({ shell: [30], torp: [10], air: { 'aerial-torp': 10 } })), null, '炮击为主时舰攻那一点不算')
  assert.equal(airDeliveryOf(report({ asw: [5], air: { dive: 5 } })), null, '潜水舰不演空袭')
  const { motion } = apply(report({ shell: [20, 5], air: { dive: 5 } }))
  assert.deepEqual([motion.kind, motion.air, motion.leadMs], ['shell', null, 0])
})

test('冲击参数：空袭的种类与第一个新弹孔的横坐标照传；来路把残影、盖章整体往后挪', () => {
  const { hitShakeParams } = load('hit-shake')
  const base = { kind: 'slam', air: 'dive', leadMs: 300, listFrom: 0, listRest: 0, listPeak: 0, heaveAmp: 0 }
  const p = hitShakeParams({ before: 82, after: 64, max: 82 }, base, 1, 612.4)
  assert.deepEqual([p.kind, p.air, p.focusX, p.leadMs], ['slam', 'dive', 612, 300])
  const flat = hitShakeParams({ before: 82, after: 64, max: 82 }, { ...base, kind: 'shell', air: null, leadMs: 0 }, 1, 612)
  assert.equal(p.ghostAtMs - flat.ghostAtMs, 300)
  assert.equal(p.totalMs - flat.totalMs, 300, '往下砸与后坐同档同长，只多出来路那一段')
  assert.equal(hitShakeParams({ before: 82, after: 64, max: 82 }).air, null, '不给动作参数：按普通炮击')
  assert.equal(hitShakeParams({ before: 82, after: 64, max: 82 }, base, 0).focusX, null)
})

// ---- 画法与接线 ----

test('落弹路线：从本行右上角外一点切进来（只越出上沿几像素），横着匀速、竖着越落越快，落到弹孔', () => {
  const { fallArc, HIGH_ENTRY } = runtimeHost().load('src/renderer/hit-variants.ts')
  const arc = fallArc(1036, 620, 30)
  assert.deepEqual(arc[0].p, [1036 - HIGH_ENTRY.inset, HIGH_ENTRY.y])
  assert.ok(HIGH_ENTRY.y < 0 && HIGH_ENTRY.y >= -8, '只越出上沿一点')
  assert.deepEqual(arc.at(-1).p, [620, 30])
  for (let i = 1; i < arc.length; i++) {
    assert.ok(arc[i].p[0] < arc[i - 1].p[0] && arc[i].p[1] > arc[i - 1].p[1], '一路往左下')
    assert.ok(arc[i].p[1] - arc[i - 1].p[1] > (i > 1 ? arc[i - 1].p[1] - arc[i - 2].p[1] : 0), '越落越快')
  }
  assert.ok(Math.abs(arc[0].angle - 180) < 0.5, '切进来时是横着的')
  assert.ok(arc.at(-1).angle < 180 && arc.at(-1).angle > 90, '落地时弹头朝左下')
})

test('接线：每个新弹孔各落一颗炸弹，跟着弹孔延展的节拍一前一后；反跳走反跳，封顶没添孔的落在行宽 65%', () => {
  const calls = []
  const { api } = runtimeHost().extract('src/renderer/modules/ru.ts', ['playAirBombs'], {
    playDiveBomb: (...args) => calls.push(['dive', ...args.slice(1)]),
    playSkipBomb: (...args) => calls.push(['skip', ...args.slice(1)]),
  })
  const zones = { width: 1000, height: 48 }
  api.playAirBombs({}, { air: 'dive', leadMs: 300 }, [{ x: 600, y: 20 }, { x: 720, y: 40 }], zones)
  assert.deepEqual(calls, [['dive', 600, 20, 1000, 0, 300], ['dive', 720, 40, 1000, 75, 375]])
  calls.length = 0
  api.playAirBombs({}, { air: 'skip', leadMs: 480 }, [{ x: 640, y: 30 }], zones)
  assert.deepEqual(calls, [['skip', 640, 30, 1000, 48, 0, 480]])
  calls.length = 0
  api.playAirBombs({}, { air: 'dive', leadMs: 300 }, [], zones)
  assert.deepEqual(calls, [['dive', 650, 24, 1000, 0, 300]])
  const ru = read('src', 'renderer', 'modules', 'ru.ts')
  const post = ru.slice(ru.indexOf('const runPostRenderHitFx = ('), ru.indexOf('// 返港转化：弹孔收口'))
  assert.match(post, /else if \(motion\.air === 'aerial-torp'\) \{\s*\/\/[^\n]*\n\s*playAerialTorp\(row, zones\.width, zones\.height, 0, motion\.leadMs\)\s*playTorpRuns\(row, \{ \.\.\.motion, torpRuns: 0 \}, torpRatio, zones\)/, '舰攻：换掉水面航迹，命中照旧')
  assert.match(post, /else if \(motion\.air === 'dive' \|\| motion\.air === 'skip'\) playAirBombs\(row, motion, newHoles, zones\)/)
  assert.ok(post.indexOf('if (reduced) return') < post.indexOf('playAirBombs('), '减少动态效果时不演')
  assert.match(ru, /hitShakeParams\(drop, motion, result\.newHoles\.length, result\.newHoles\[0\]\?\.x \?\? null\)/)
})

test('编队行：俯冲挂 data-hit-kind="slam"、空袭挂 data-hit-air 与落点 --fx-x；普通炮击什么都不多挂', () => {
  const { hitShakeParams } = load('hit-shake')
  const row = (params) => {
    reset({ names: { 1: '瑞鶴改二甲' } })
    setHitCrack({})
    setHitFracture({})
    setHitShake({ 5: params })
    return renderRow({ id: 5, shipId: 1, nowhp: 64, maxhp: 82 })
  }
  const dive = row(hitShakeParams({ before: 82, after: 64, max: 82 }, { kind: 'slam', air: 'dive', leadMs: 300, listFrom: 0, listRest: 0, listPeak: 0, heaveAmp: 0 }, 1, 612))
  assert.match(dive, /data-hit-kind="slam"/)
  assert.match(dive, /data-hit-air="dive"/)
  assert.match(dive, /--fx-x:612px/)
  assert.match(dive, /--hit-lead:300ms/)
  const skip = row(hitShakeParams({ before: 82, after: 64, max: 82 }, { kind: 'shell', air: 'skip', leadMs: 480, listFrom: 0, listRest: 0, listPeak: 0, heaveAmp: 0 }, 1, 640))
  assert.doesNotMatch(skip, /data-hit-kind/, '反跳照普通后坐')
  assert.match(skip, /data-hit-air="skip"/)
  const gun = row(hitShakeParams({ before: 82, after: 64, max: 82 }, undefined, 1, 500))
  assert.doesNotMatch(gun, /data-hit-kind|data-hit-air|--fx-x/)
  setHitShake({})
})

// index.html 有两段 <style>（减少动态效果那一大段在第二段），拼在一起看
const css = () => [...read('src', 'renderer', 'index.html').matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n')

test('样式：往下砸四档时长同后坐、等来路落到再砸；关键帧叠在常驻倾角上；减少动态效果时一并停', () => {
  const { HIT_FX } = load('fleet-fx-timing')
  const s = css()
  for (const sev of [1, 2, 3, 4]) {
    assert.match(
      s,
      new RegExp(`\\.fleet-skin \\.ship\\[data-hit\\]\\[data-hit-kind="slam"\\]\\[data-hit-sev="${sev}"\\] \\{ animation: ru-hit-slam-${sev} ${HIT_FX.impact[sev]}ms [^;]* var\\(--hit-lead, 0ms\\) 1 backwards; \\}`),
      `第 ${sev} 档`,
    )
    const kf = s.slice(s.indexOf(`@keyframes ru-hit-slam-${sev} {`), s.indexOf('}\n    }', s.indexOf(`@keyframes ru-hit-slam-${sev} {`)))
    assert.match(kf, /0%, 100% \{ transform: translate3d\(0, var\(--list-y, 0px\), 0\) rotate\(var\(--list-deg, 0deg\)\); \}/, '倾着的行挨炸，砸完落回原倾角')
  }
  const reduced = s.slice(s.indexOf('@media (prefers-reduced-motion: reduce)'))
  assert.match(reduced, /\.fleet-skin \.ship\[data-hit\]\[data-hit-kind="slam"\]\[data-hit-sev\],/)
})

test('样式：空袭的闪光以落点为心；炸弹、炸点、烟、水花、短航迹默认不可见、颜色只取主题变量；最后一行只裁下边', () => {
  const s = css()
  assert.match(s, /\.ship\[data-hit\]\[data-hit-air="dive"\] \.hit-flash \{\s*background: radial-gradient\(ellipse [^;]*at var\(--fx-x, 65%\)/)
  assert.match(s, /\.ship\[data-hit\]\[data-hit-air="skip"\] \.hit-flash \{\s*background: radial-gradient\(ellipse [^;]*at var\(--fx-x, 65%\)/)
  assert.match(s, /\.air-fx :is\(\.hv-bomb, \.hv-burst, \.hv-smoke, \.hv-splash, \.hv-wake\) \{ position: absolute; opacity: 0;/)
  for (const cls of ['hv-bomb', 'hv-burst', 'hv-smoke', 'hv-splash', 'hv-wake']) {
    const at = s.indexOf(`.fleet-skin .ship .${cls} {`)
    assert.ok(at >= 0, cls)
    const rule = s.slice(at, s.indexOf('}', at))
    assert.doesNotMatch(rule, /#[0-9a-f]{3,8}\b|rgba?\(/i, `${cls} 的颜色只取主题变量`)
  }
  assert.match(s, /\.ships\[data-hit-fx\] \.ship:last-child > \.air-fx \{ clip-path: inset\(-\d+px -\d+px 0 -\d+px\); \}/)
  assert.doesNotMatch(s, /\.ship:last-child > \.air-fx \{ overflow: hidden; \}/)
})

test('这一轮定不接的变体没有混进来：不画来袭的飞机，也没有暴击 / 擦伤 / 护卫 / 曲射 / 潜艇雷击的画法', () => {
  const variants = read('src', 'renderer', 'hit-variants.ts')
  assert.doesNotMatch(variants, /spriteSvg|hv-plane|flyPlane/)
  assert.doesNotMatch(variants + css(), /hv-crit|hv-ember|hv-guard|hv-spark|hv-trail-bubble|ru-hit-guard|playPlungeShell|playRicochet|playSubTorpTrail/)
  assert.doesNotMatch(read('src', 'shared', 'hit-glass.ts'), /'graze'/)
})
