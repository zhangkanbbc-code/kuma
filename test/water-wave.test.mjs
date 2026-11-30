// 进水舱里挨打时的水（维护者 2026-11-29 定）：
//   「让波浪方向只往倾倒方向流，且仅在被击中时候产生往两边的波浪然后让波浪逐渐平缓（跟现实一样的感觉）」
//   「或者你能不能做出『进水涌入』的感觉并且可以在后续再被鱼雷击中时候的叠加动画」
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

import { runtimeHost } from '../scripts/lib/player-view-runtime.mjs'

const require = createRequire(import.meta.url)
const ROOT = fileURLToPath(new URL('..', import.meta.url))
const W = require(path.join(ROOT, 'dist/shared/water-wave.js'))

const WIDTH = 420
const torp = (extra = {}) => ({ width: WIDTH, x0: 0.82 * WIDTH, strength: 1, downhill: 1, rise: 10, ...extra })
const shell = (extra = {}) => ({ width: WIDTH, x0: 200, strength: 0.6, downhill: 1, ...extra })
const xs = Array.from({ length: WIDTH + 1 }, (_, x) => x)
const maxAbs = (impact, t, from = 0, to = WIDTH) => Math.max(...xs.filter((x) => x >= from && x <= to).map((x) => Math.abs(W.impactWaveHeight(impact, x, t))))

test('涌入：冲击之前整行是旧液面（比新液面低 rise），几秒后处处平到新液面——和平时那条水线接得上', () => {
  for (const x of [0, 100, 344, 419]) {
    assert.equal(W.impactWaveHeight(torp(), x, -50), -10)
    assert.equal(W.impactWaveHeight(torp(), x, 0), -10)
    assert.equal(W.impactWaveHeight(torp(), x, W.IMPACT_WAVE_MS), 0)
  }
  assert.ok(maxAbs(torp(), W.IMPACT_WAVE_MS - 30) < 0.05, '最后一刻已经平了')
  // 破口处头 120ms 才涌满，不是一下跳上去
  const atBreach = [0, 20, 40, 80, 120].map((t) => W.impactWaveHeight({ ...torp(), strength: 0 }, 0.82 * WIDTH + 40, t))
  assert.ok(atBreach[1] < atBreach[3], `破口附近水位是涨上来的：${atBreach.map((v) => v.toFixed(1))}`)
  assert.ok(W.impactWaveHeight({ ...torp(), strength: 0 }, 0.82 * WIDTH, 20) < -5, '破口本身也是涌上来的，不是冲击那一下就满')
})

test('涌入：前沿从破口往外推，过处水位抬到新液面、没到的地方还是旧液面；往高处那边推得慢', () => {
  const t = 400
  assert.ok(Math.abs(W.impactWaveHeight(torp(), 0.82 * WIDTH - 30, t)) < 4, '破口附近已经涨上来')
  assert.ok(W.impactWaveHeight(torp(), 10, t) < -9.5, '行的另一头还没到')
  const fronts = [100, 300, 600, 900].map((ms) => W.inrushFront(torp(), -1, ms))
  assert.deepEqual([...fronts].sort((a, b) => a - b), fronts, '前沿越推越远')
  assert.ok(W.inrushFront(torp(), 1, 400) > W.inrushFront(torp(), -1, 400), '往低处（右）比往高处（左）快')
  // 右沉、破口在 82%：往左那股在收尾之前就推到了头（水位是前沿涨上来的，不是最后硬抬平）
  assert.ok(W.inrushFront(torp(), -1, W.IMPACT_WAVE_MS - 1200) > 0.82 * WIDTH, '前沿 1.6s 内推过整行')
  // 前沿顶着一道浪头
  const front = W.inrushFront(torp(), -1, t)
  const crest = Math.max(...xs.filter((x) => Math.abs(0.82 * WIDTH - x - front) < 12).map((x) => W.impactWaveHeight(torp(), x, t)))
  assert.ok(crest > 1, `前沿浪头高出新液面：${crest.toFixed(2)}`)
})

test('叠加：再挨一雷就在当时的水面上再涌一次；几次冲击的水位与浪直接相加', () => {
  const first = { impact: torp({ rise: 6 }), at: 0 }
  const second = { impact: torp({ rise: 4 }), at: 2000 }
  const sum = (x, now) => W.impactWaveSum([first, second], x, now)
  assert.equal(sum(100, -1), -10, '两股都还没进来：比最终液面低 6＋4')
  assert.ok(Math.abs(sum(100, 1900) - -4) < 0.6, `第一股已经平了、第二股还没来：比最终液面低 4（${sum(100, 1900).toFixed(2)}）`)
  assert.equal(sum(100, 2000 + W.IMPACT_WAVE_MS), 0, '都平了')
  assert.equal(W.impactsActive([first, second], 2000 + W.IMPACT_WAVE_MS - 1), true)
  assert.equal(W.impactsActive([first, second], 2000 + W.IMPACT_WAVE_MS), false)
})

test('炮击、深弹（不进水）：冲击前后都是平的；从命中点往左右各推出一串浪，越来越矮，往低处那串走得远', () => {
  assert.equal(maxAbs(shell(), 0), 0)
  assert.equal(maxAbs(shell(), W.IMPACT_WAVE_MS), 0)
  assert.ok(maxAbs(shell(), 500, 0, 170) > 0.3 && maxAbs(shell(), 500, 230, WIDTH) > 0.3, '两边都有浪')
  const early = maxAbs(shell(), 250)
  const late = maxAbs(shell(), 1600)
  assert.ok(early > 2, `命中那一下看得出来：${early.toFixed(2)}px`)
  assert.ok(late < early / 2, `越来越平：${early.toFixed(2)} → ${late.toFixed(2)}`)
  const reach = (impact, dir, t) => {
    const hit = xs.filter((x) => dir * (x - impact.x0) > 0 && Math.abs(W.impactWaveHeight(impact, x, t)) > 0.15)
    return hit.length ? Math.max(...hit.map((x) => dir * (x - impact.x0))) : 0
  }
  assert.ok(reach(shell(), 1, 900) > reach(shell(), -1, 900), '右边低：往右那串走得远')
  assert.ok(reach(shell({ downhill: -1 }), -1, 900) > reach(shell({ downhill: -1 }), 1, 900), '左边低就反过来')
})

test('路径：整条水线从行左端到右端，水身闭合到底；浪峰、浪谷都夹在贴图里', () => {
  const { line, body } = W.impactWavePaths(10, (x) => (x === 4 ? 100 : x === 7 ? -100 : 0), 17, 40, 3)
  assert.equal(line, 'M0 17.00L3 17.00L6 17.00L9 17.00L10 17.00')
  const spiky = W.impactWavePaths(8, (x) => (x === 2 ? 100 : x === 4 ? -100 : 0), 17, 40, 2)
  assert.match(spiky.line, /^M0 17\.00L2 1\.00L4 40\.00L6 17\.00L8 17\.00$/, '顶到贴图顶、沉到水身底')
  assert.equal(body, `${line}L10 40L0 40Z`)
})

test('接线：鱼雷命中走涌入（两条鱼雷分两股），炮击、深弹在进了水的舰上推浪；不再整片液面平移上来', () => {
  const ru = fs.readFileSync(path.join(ROOT, 'src/renderer/modules/ru.ts'), 'utf8')
  const torpFn = ru.slice(ru.indexOf('const playTorpRuns = ('), ru.indexOf('/** 量每一行内各列的真实像素位置'))
  assert.match(torpFn, /if \(risePx > 0\.4 && motion\.torpRuns >= 2\) \{\s*playWaterImpact\(row, 0\.82, strength, motion\.leadMs, risePx \* 0\.6, cavity\)/, '两条鱼雷才分两股')
  assert.match(torpFn, /playWaterImpact\(row, 0\.82, strength \* 0\.8, motion\.leadMs \+ 280, risePx \* 0\.4, cavity\)/)
  // 已经进了水（挨打前舱里有积水）才冲空气洞：两股、一股都带上挨打前的水深
  assert.match(torpFn, /const depthPx = Math\.max\(0, \(motion\.waterFrom \/ 100\) \* zones\.height\)\s*const cavity = depthPx > 0\.4 \? depthPx : 0/)
  assert.match(torpFn, /\} else playWaterImpact\(row, 0\.82, strength, motion\.leadMs, risePx > 0\.4 \? risePx : 0, cavity\)/)
  assert.match(fs.readFileSync(path.join(ROOT, 'src/renderer/water-impact.ts'), 'utf8'), /downhill: tilt <= 0 \? 1 : -1, rise, cavity \}/)
  assert.doesNotMatch(torpFn, /wh\.animate\(\[\{ transform: `translateY/, '整片液面平移上来那版退役')
  // 深弹：没积水时照旧从第一颗落点推一串浪（有积水冲空气洞，见下面「编队：深弹命中」那条）
  assert.match(ru, /if \(motion\.kind === 'asw'\) playAswWater\(row, motion, zones\)/)
  assert.match(ru, /if \(depthPx <= 0\.4\) \{[^}]*?else playWaterImpact\(row, 0\.42, 0\.55, motion\.leadMs\)\s*return\s*\}/)
  // 减少动态效果时整段被弹演出提前 return，不画浪
  const post = ru.slice(ru.indexOf('const runPostRenderHitFx = ('), ru.indexOf('// 返港转化：弹孔收口'))
  assert.ok(post.indexOf('if (reduced) return') < post.indexOf('playWaterImpact('), '减少动态效果时不画')
})

// 维护者 2026-11-30：「如果一个舰娘进水了之后再被鱼雷命中可以改成命中地方被冲压形成一个空气洞，然后水被挤到两边，然后再进水，再平复」
const cav = (extra = {}) => torp({ rise: 6, cavity: 12, ...extra })
const X0 = 0.82 * WIDTH

test('空气洞：冲击之前是旧液面；冲开时命中处打到舱底（比旧液面再深出原有的水），两侧各推起一道水墙', () => {
  assert.equal(W.impactWaveHeight(cav(), X0, -10), -6)
  const t = W.CAVITY_OPEN_MS
  assert.ok(W.impactWaveHeight(cav(), X0, t) <= -6 - 12, `洞底贴着舱底：${W.impactWaveHeight(cav(), X0, t).toFixed(1)}`)
  assert.ok(W.impactWaveHeight(cav(), X0, 60) > W.impactWaveHeight(cav(), X0, t) + 3, '洞是冲开的，不是一下就到底')
  const ridge = (dir) => Math.max(...xs.filter((x) => dir * (x - X0) > 20).map((x) => W.impactWaveHeight(cav(), x, t)))
  assert.ok(ridge(1) > -6 + 2 && ridge(-1) > -6 + 2, `两边都有挤出来的水墙：${ridge(-1).toFixed(1)} / ${ridge(1).toFixed(1)}`)
  assert.ok(W.impactWaveHeight(cav({ cavity: 24 }), X0, 140) < W.impactWaveHeight(cav(), X0, 140), '水越深，洞冲得越深（都打到底）')
})

test('空气洞：合上之前液面不涨（还是旧液面）；合上后水才灌回来，从破口往外抬', () => {
  const at = W.CAVITY_REFILL_MS
  assert.ok(Math.abs(W.impactWaveHeight(cav(), X0, at) - -6) < 1, '洞已合上、回到旧液面')
  assert.ok(W.impactWaveHeight(cav(), 10, at) < -5.5, '远处还没涨')
  const later = at + 400
  assert.ok(Math.abs(W.impactWaveHeight(cav(), X0 - 30, later)) < 4, '回灌：破口附近抬到新液面')
  assert.ok(W.impactWaveHeight(cav(), 10, later) < -5.5, '行的另一头还没到')
})

test('空气洞：总时长多出回灌前那一段，最后处处平到新液面；没给水深的冲击（炮击、没进过水的鱼雷）照旧', () => {
  const end = W.impactDurationMs(cav())
  assert.equal(end, W.IMPACT_WAVE_MS + W.CAVITY_REFILL_MS)
  for (const x of [0, 100, Math.round(X0), 419]) assert.equal(W.impactWaveHeight(cav(), x, end), 0)
  assert.ok(Math.max(...xs.map((x) => Math.abs(W.impactWaveHeight(cav(), x, end - 30)))) < 0.05)
  assert.equal(W.impactsActive([{ impact: cav(), at: 0 }], end - 1), true)
  assert.equal(W.impactsActive([{ impact: cav(), at: 0 }], end), false)
  assert.equal(W.impactDurationMs(torp()), W.IMPACT_WAVE_MS, '没进过水：照旧')
  // 三个接缝前后水面不跳：回灌开始（洞合上、涌入起势）、挤到两边的水墙收尾（要自己收完，不能到点一刀切掉）、整段收尾
  // （冲开那一下本来就快，洞边沿每 10ms 能挪 3px，那是「冲」不是断档，不在这里查）
  const seam = (a, b) => Math.max(...xs.filter((x) => x % 3 === 0).map((x) => Math.abs(W.impactWaveHeight(cav(), x, b) - W.impactWaveHeight(cav(), x, a))))
  assert.ok(seam(W.CAVITY_REFILL_MS - 5, W.CAVITY_REFILL_MS + 5) < 1, `回灌开始那一刻：${seam(W.CAVITY_REFILL_MS - 5, W.CAVITY_REFILL_MS + 5).toFixed(2)}px`)
  // 跨过收尾那一刻的变化不比前一个 10ms 大（余浪本来就在走，比的是有没有多出来的跳变）
  assert.ok(seam(1595, 1605) <= 1.5 * seam(1585, 1595) + 0.05, `水墙收尾那一刻：${seam(1595, 1605).toFixed(3)} vs ${seam(1585, 1595).toFixed(3)}px`)
  assert.ok(seam(end - 5, end) < 0.05, '整段收尾那一刻')
  for (const t of [100, 400, 1500]) {
    for (const x of [50, 200, 344]) {
      assert.equal(W.impactWaveHeight(shell({ cavity: 0 }), x, t), W.impactWaveHeight(shell(), x, t), '没给水深：没有空气洞')
      assert.equal(W.impactWaveHeight(torp({ cavity: 0 }), x, t), W.impactWaveHeight(torp(), x, t))
    }
  }
  // 炮击照旧不冲洞：编队那边只给鱼雷、深弹传水深
  const ru = fs.readFileSync(path.join(ROOT, 'src/renderer/modules/ru.ts'), 'utf8')
  assert.match(ru, /else if \(motion\.torpRuns <= 0\) playWaterImpact\(row, newHoles\.length \? newHoles\[0\]\.x \/ Math\.max\(1, zones\.width\) : 0\.5, 0\.6, motion\.leadMs\)\n/)
})

// 维护者 2026-11-30：「然后深弹命中也做成"深弹命中的地方如果有水也形成空气洞"」
const charge = (extra = {}) => ({ width: WIDTH, x0: 0.42 * WIDTH, strength: 0.55, downhill: 1, cavity: 12, ...extra })
const C0 = 0.42 * WIDTH

test('深弹打在水已到上限的舱里（这一下不进水）：也冲出空气洞、水挤向两边；合上时在原液面上回弹一包，最后液面不变', () => {
  for (const x of [0, 200, 419]) assert.equal(W.impactWaveHeight(charge(), x, -10), 0, '不进水：冲击前就是现在的液面')
  assert.ok(W.impactWaveHeight(charge(), C0, W.CAVITY_OPEN_MS) <= -12, '洞打到舱底')
  const ridge = (dir) => Math.max(...xs.filter((x) => dir * (x - C0) > 20).map((x) => W.impactWaveHeight(charge(), x, W.CAVITY_OPEN_MS)))
  assert.ok(ridge(1) > 2 && ridge(-1) > 2, `两边都有挤出来的水墙：${ridge(-1).toFixed(1)} / ${ridge(1).toFixed(1)}`)
  // 合拢前后那一段、落点附近的最高点（正中间那一点会碰上同时起步的浪谷，单看一点不准）
  const peak = (impact, from, to) => Math.max(...Array.from({ length: (to - from) / 20 + 1 }, (_, i) => from + i * 20).flatMap((t) => xs.filter((x) => Math.abs(x - C0) <= 15).map((x) => W.impactWaveHeight(impact, x, t))))
  assert.ok(peak(charge(), W.CAVITY_REFILL_MS - 20, W.CAVITY_REFILL_MS + 140) > 2.5, `合上那一刻两边的水撞在一起，回弹一包：${peak(charge(), W.CAVITY_REFILL_MS - 20, W.CAVITY_REFILL_MS + 140).toFixed(2)}px`)
  const end = W.impactDurationMs(charge())
  assert.equal(end, W.IMPACT_WAVE_MS + W.CAVITY_REFILL_MS)
  for (const x of [0, Math.round(C0), 419]) assert.equal(W.impactWaveHeight(charge(), x, end), 0, '平到原液面')
  const seam = (a, b) => Math.max(...xs.filter((x) => x % 3 === 0).map((x) => Math.abs(W.impactWaveHeight(charge(), x, b) - W.impactWaveHeight(charge(), x, a))))
  assert.ok(seam(1595, 1605) <= 1.5 * seam(1585, 1595) + 0.05, `水墙与回弹收尾那一刻不跳：${seam(1595, 1605).toFixed(3)} vs ${seam(1585, 1595).toFixed(3)}px`)
  assert.ok(seam(end - 5, end) < 0.05)
  assert.ok(Math.abs(W.impactWaveHeight(charge({ rise: 4 }), C0, W.CAVITY_REFILL_MS + 40) - W.impactWaveHeight(charge(), C0, W.CAVITY_REFILL_MS + 40)) > 0.5, '带进水的那一包走涌入，不叠两包回弹')
})

test('编队：深弹命中、舱里有积水，每颗深弹在自己的落点、自己起爆那一刻冲洞，带进来的水平分到各颗；没积水的第一次进水从各颗落点涌入', () => {
  const calls = []
  const { api } = runtimeHost().extract('src/renderer/modules/ru.ts', ['playAswWater'], {
    playWaterImpact: (...args) => calls.push(args.slice(1)),
  })
  const zones = { height: 48 }
  api.playAswWater({}, { waterFrom: 25, waterTo: 31, dropCount: 3, leadMs: 580 }, zones)
  assert.deepEqual(calls.map(([x, s, at]) => [x, s, at]), [[0.37, 0.55, 390], [0.45, 0.55, 485], [0.71, 0.55, 580]], '三颗：落点与深弹投下动画同一组，起爆依次 95ms')
  for (const [, , , rise, depth] of calls) {
    assert.ok(Math.abs(rise - (6 / 100) * 48 / 3) < 1e-9, '带进来的水平分')
    assert.equal(depth, (25 / 100) * 48, '挨打前的水深')
  }
  calls.length = 0
  api.playAswWater({}, { waterFrom: 30, waterTo: 30, dropCount: 2, leadMs: 485 }, zones)
  assert.deepEqual(calls.map((c) => [c[0], c[2], c[3]]), [[0.39, 390, 0], [0.7, 485, 0]], '水到上限：只冲洞不进水')
  calls.length = 0
  // 2026-11-30 他问「深弹命中没有涨水吗」：没积水的第一次挨深弹也进水，水要从各颗落点、起爆那一刻涌进来
  //（原先新液面在重画那一下就整片出现、比起爆还早）。没积水就没有洞可冲
  api.playAswWater({}, { waterFrom: 0, waterTo: 4, dropCount: 2, leadMs: 485 }, zones)
  assert.deepEqual(calls, [[0.39, 0.55, 390, (4 / 100) * 48 / 2], [0.7, 0.55, 485, (4 / 100) * 48 / 2]], '没积水：各颗落点涌入、不冲洞')
  calls.length = 0
  api.playAswWater({}, { waterFrom: 0, waterTo: 0, dropCount: 2, leadMs: 485 }, zones)
  assert.deepEqual(calls, [[0.42, 0.55, 485]], '没积水也没进水：照旧只从第一颗落点推一串浪')
  const ru = fs.readFileSync(path.join(ROOT, 'src/renderer/modules/ru.ts'), 'utf8')
  assert.match(ru, /if \(motion\.kind === 'asw'\) playAswWater\(row, motion, zones\)/)
  assert.match(ru, /const playAswDrop = \(row: HTMLElement, motion: HitMotion\) => \{\s*const A = HIT_REPORT_FX\.aswDrop\s*const xs = aswDropXs\(motion\.dropCount\)/, '落点与投下动画同一组')
})
