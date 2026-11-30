// 整块换 DOM 时动画接着跑（维护者 2026-11-30 报「游戏内出现加载的时候编队页面的动画也会重新刷新一次」）：
// ① shared/anim-phase 的配对判断（哪条接、接到时间轴哪一刻）；② renderer/anim-phase 编出来跑，
//    拿假 getAnimations 数它到底改了谁的 startTime；③ kernel 两个提交口与编队登记的接线
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

import { buildSync } from 'esbuild'

import shared from '../dist/shared/anim-phase.js'

const { animPhaseCarries } = shared
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const rec = (over = {}) => ({
  scope: '11',
  name: 'ru-mid-breath',
  pseudo: '::after',
  duration: 3400,
  delay: 0,
  iterations: Infinity,
  direction: 'normal',
  start: 1000,
  ...over,
})
const NONE = new Set()

test('常驻循环：同一行同名同伪元素、节奏一样就照旧起点接上', () => {
  assert.deepEqual(animPhaseCarries([rec()], [rec({ start: 9000 })], NONE), [{ index: 0, start: 1000 }])
  // 交给新的不看新记录自己的起点（刚挂上还没定、或已经从现在起算）
  assert.deepEqual(animPhaseCarries([rec()], [rec({ start: null })], NONE), [{ index: 0, start: 1000 }])
})

test('常驻循环：换了一行、换了动画、换了伪元素、节奏变了都从头起', () => {
  assert.deepEqual(animPhaseCarries([rec()], [rec({ scope: '12' })], NONE), [], '别的舰那一行')
  assert.deepEqual(animPhaseCarries([rec()], [rec({ name: 'ru-heavy-heartbeat' })], NONE), [], '中破→大破换了一条')
  assert.deepEqual(animPhaseCarries([rec()], [rec({ pseudo: '' })], NONE), [])
  assert.deepEqual(animPhaseCarries([rec()], [rec({ duration: 1850 })], NONE), [])
  assert.deepEqual(animPhaseCarries([rec()], [rec({ iterations: 1 })], NONE), [])
  assert.deepEqual(animPhaseCarries([rec()], [rec({ direction: 'alternate' })], NONE), [])
})

test('常驻循环：两边都是负延迟（错相）或 0 就换算成同一相位；新的是正延迟（挨打那一拍后才起）不接', () => {
  // 进水层挨打后把那道浪的 --rd 拨回 0、重新起步；再整块换 DOM，新的还是 HTML 里那个负的错相
  const old = rec({ name: 'ru-water-slosh', pseudo: '', duration: 16000, delay: 0, start: 5000 })
  const fresh = rec({ name: 'ru-water-slosh', pseudo: '', duration: 16000, delay: -3200 })
  // 旧的此刻已走 now - 5000；新的要 now - S + 3200 一样 → S = 8200
  assert.deepEqual(animPhaseCarries([old], [fresh], NONE), [{ index: 0, start: 8200 }])
  assert.deepEqual(
    animPhaseCarries([rec({ delay: -500 })], [rec({ delay: -1500 })], NONE),
    [{ index: 0, start: 2000 }],
  )
  // 平时的故障闪（延迟 0）→ 挨打时那一套（盖章后 360ms 才起）：照编排等那一拍
  const steady = rec({ name: 'ru-glitch-slice', pseudo: '', duration: 3900, delay: 0 })
  const burst = rec({ name: 'ru-glitch-slice', pseudo: '', duration: 3900, delay: 680 })
  assert.deepEqual(animPhaseCarries([steady], [burst], NONE), [])
  // 挨打那一套本身重画（延迟一样）就接着走
  assert.deepEqual(animPhaseCarries([burst], [burst], NONE), [{ index: 0, start: 1000 }])
})

test('一行好几颗同名的（入渠气泡）按出现顺序第 n 颗对第 n 颗', () => {
  const bubbles = (start) => [0, 1, 2].map((i) => rec({ name: 'ru-dock-bubble', pseudo: '', duration: 2600 + i * 650, delay: -i * 550, start: start + i }))
  assert.deepEqual(animPhaseCarries(bubbles(100), bubbles(9000), NONE), [
    { index: 0, start: 100 },
    { index: 1, start: 101 },
    { index: 2, start: 102 },
  ])
  // 夹着别的行、别的动画也不串号
  const mixed = [rec({ scope: '12' }), ...bubbles(100), rec()]
  const carries = animPhaseCarries(mixed, [...bubbles(9000), rec({ scope: '12', start: 7 })], NONE)
  assert.deepEqual(carries, [
    { index: 0, start: 100 },
    { index: 1, start: 101 },
    { index: 2, start: 102 },
    { index: 3, start: 1000 },
  ])
})

test('一次性的只接点名的、延迟也得一样；挨打那些不接（下一战又挨打得重新播）', () => {
  const shatter = rec({ name: 'ru-shatter-in', pseudo: '', duration: 620, iterations: 1 })
  const once = new Set(['ru-shatter-in'])
  assert.deepEqual(animPhaseCarries([shatter], [shatter], once), [{ index: 0, start: 1000 }], '击沉入场不重播')
  assert.deepEqual(animPhaseCarries([shatter], [shatter], NONE), [], '没点名的一次性动画照旧')
  assert.deepEqual(animPhaseCarries([shatter], [rec({ ...shatter, delay: 120 })], once), [])
  const hit = rec({ name: 'ru-hit-flash', pseudo: '', duration: 320, iterations: 1 })
  assert.deepEqual(animPhaseCarries([hit], [hit], once), [])
})

test('旧的还没定下起点（时间轴上不知道哪一刻起的）就不接', () => {
  assert.deepEqual(animPhaseCarries([rec({ start: null })], [rec()], NONE), [])
  assert.deepEqual(animPhaseCarries([rec({ start: Number.NaN })], [rec()], NONE), [])
  assert.deepEqual(animPhaseCarries([], [rec()], NONE), [])
})

// ---- 渲染层那一层：编出来跑，假 DOM 只给 getAnimations ----
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kuma-anim-phase-'))
const outfile = path.join(tempDir, 'anim-phase.cjs')
buildSync({
  entryPoints: [path.join(ROOT, 'src', 'renderer', 'anim-phase.ts')],
  outfile,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  logLevel: 'silent',
})
const { holdAnimationPhases } = createRequire(import.meta.url)(outfile)

const fakeAnim = ({ name, ship, pseudo = null, duration = 3400, delay = 0, iterations = Infinity, startTime = null, currentTime = 0, playState = 'running', kind = 'css' }) => {
  const target = { closest: () => (ship == null ? null : { dataset: { ship: String(ship) } }) }
  const anim = {
    playState,
    startTime,
    currentTime,
    effect: { target, pseudoElement: pseudo, getTiming: () => ({ duration, delay, iterations, direction: 'normal' }) },
  }
  if (kind === 'css') anim.animationName = name
  if (kind === 'transition') anim.transitionProperty = 'opacity'
  return anim
}
const fakeRoot = () => {
  const root = { list: [], getAnimations: (opts) => (assert.deepEqual(opts, { subtree: true }), root.list) }
  return root
}
const keep = {
  scopeOf: (target) => target.closest('.ship[data-ship]')?.dataset.ship ?? '',
  oneShots: new Set(['ru-shatter-in']),
}

test('渲染层：换之前记旧起点、换完给配上的新动画拨回去；暂停的、非 CSS 动画、配不上的都不碰', () => {
  globalThis.document = { timeline: { currentTime: 50_000 } }
  try {
    const root = fakeRoot()
    root.list = [
      fakeAnim({ name: 'ru-mid-breath', ship: 11, pseudo: '::after', startTime: 1000 }),
      fakeAnim({ name: 'ru-heavy-heartbeat', ship: 12, pseudo: '::after', duration: 1850, startTime: null, currentTime: 700 }),
      fakeAnim({ name: 'ru-dock-scan', ship: 13, playState: 'paused', startTime: null, currentTime: 900 }),
      fakeAnim({ name: 'ru-shatter-in', ship: 14, duration: 620, iterations: 1, startTime: 3000 }),
      fakeAnim({ kind: 'waapi', ship: 11, startTime: 10 }),
      fakeAnim({ name: 'ru-tether-pulse', ship: 11, duration: 2200, startTime: 4000 }),
    ]
    const apply = holdAnimationPhases(root, keep)
    // 整块换了：一批新动画，都还没定起点
    const fresh = [
      fakeAnim({ name: 'ru-mid-breath', ship: 11, pseudo: '::after' }),
      fakeAnim({ name: 'ru-heavy-heartbeat', ship: 12, pseudo: '::after', duration: 1850 }),
      fakeAnim({ name: 'ru-dock-scan', ship: 13 }),
      fakeAnim({ name: 'ru-shatter-in', ship: 14, duration: 620, iterations: 1 }),
      fakeAnim({ name: 'ru-mid-breath', ship: 15, pseudo: '::after' }),
      fakeAnim({ kind: 'transition', ship: 11 }),
      fakeAnim({ name: 'ru-tether-pulse', ship: 11, duration: 2200, playState: 'paused' }),
    ]
    root.list = fresh
    apply()
    assert.equal(fresh[0].startTime, 1000, '中破呼吸接着跑')
    assert.equal(fresh[1].startTime, 50_000 - 700, '旧的还没定起点：按现在减已走的时间')
    assert.equal(fresh[2].startTime, null, '旧的暂停着：不拨')
    assert.equal(fresh[3].startTime, 3000, '击沉入场不重播')
    assert.equal(fresh[4].startTime, null, '新挂上的（别的舰）从头起')
    assert.equal(fresh[5].startTime, null, '过渡不归这里管')
    assert.equal(fresh[6].startTime, null, '新的暂停着（样式里停住）：不拨，拨了等于让它跑起来')
  } finally {
    delete globalThis.document
  }
})

test('渲染层：旧 DOM 上没有动画就不再去取新 DOM 的（换 DOM 的大多数时候省一次 getAnimations）', () => {
  globalThis.document = { timeline: { currentTime: 0 } }
  try {
    const root = fakeRoot()
    let calls = 0
    root.getAnimations = () => (calls++, [])
    const apply = holdAnimationPhases(root, keep)
    root.getAnimations = () => {
      calls++
      return [fakeAnim({ name: 'ru-mid-breath', ship: 11 })]
    }
    apply()
    assert.equal(calls, 1)
  } finally {
    delete globalThis.document
  }
})

test('接线：kernel 两个提交口换 DOM 前记、换完接；编队装配时登记，一次性名单只放状态入场与淡出', () => {
  const kernel = fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'kernel.ts'), 'utf8')
  const commit = kernel.slice(kernel.indexOf('export const commitPaneHtml = ('), kernel.indexOf('export const applyPaneHtml = ('))
  const apply = kernel.slice(kernel.indexOf('export const applyPaneHtml = ('), kernel.indexOf('export const paneHtmlDiffers'))
  for (const [label, body] of [['commitPaneHtml', commit], ['applyPaneHtml', apply]]) {
    const at = (s) => {
      const i = body.indexOf(s)
      assert.ok(i >= 0, `${label} 里没有 ${s}`)
      return i
    }
    assert.ok(at('if (!paneHtmlDiffers(root, key, html)) return false') < at('const phases = holdPhasesOf(root)'), `${label}：输出没变就不去取动画`)
    assert.ok(at('const phases = holdPhasesOf(root)') < at('root.innerHTML = html'), `${label}：换之前记`)
    assert.ok(at('root.innerHTML = html') < at('phases?.()'), `${label}：换完接`)
  }
  const ru = fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'modules', 'ru.ts'), 'utf8')
  const mount = ru.slice(ru.indexOf("  id: 'ru',"), ru.indexOf('bindFleetPanelDelegates(pane'))
  assert.match(mount, /keepAnimationPhases\(pane, \(target\) => target\.closest<HTMLElement>\('\.ship\[data-ship\]'\)\?\.dataset\.ship \?\? '', FLEET_ONE_SHOT_ANIMATIONS\)/)
  const list = ru.match(/const FLEET_ONE_SHOT_ANIMATIONS = \[([^\]]*)\]/)
  assert.ok(list, '一次性名单')
  const names = [...list[1].matchAll(/'([^']+)'/g)].map((m) => m[1])
  assert.deepEqual(names.sort(), ['ru-fx-fade-fc', 'ru-fx-fade-out', 'ru-fx-fade-shadow', 'ru-shatter-in', 'ru-shatter-in-fx'])
  // 名单里每一条都真有这个 @keyframes，且不是挨打那一族
  const css = fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'index.html'), 'utf8')
  for (const name of names) {
    assert.match(css, new RegExp(`@keyframes ${name} \\{`), `${name} 有关键帧`)
    assert.doesNotMatch(name, /hit|glitch-burst|dmg-pop|hp-ghost/)
  }
})
