// 编队玻璃层（维护者 2026-11-29 定）：「给编队加一层"科技感"玻璃感让角的破裂更容易发现和区分（也是要开启被弹动画才会有）」，
// 审片页三案（角标 / 切角框 / 全息镀膜）里选全息镀膜，「但是特效不要这么明显」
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
const scar = load('hit-scar')
const glass = load('hit-glass')
const damage = load('hit-damage')

const W = 540
const H = 48
const zones = glass.rowZonesOf({ width: W, height: H, whoRight: 200 })
const frostCorners = (html) => [...html.matchAll(/class="gc-frost" data-c="(lt|lb|rt|rb)"/g)].map((m) => m[1]).sort()
const scarCorners = (svg) => [...new Set([...svg.matchAll(/data-scar="(lt|lb|rt|rb):/g)].map((m) => m[1]))].sort()
const holesOf = (html) => Object.fromEntries([...html.matchAll(/--gc-(lt|lb|rt|rb):([\d.]+)/g)].map((m) => [m[1], Number(m[2])]))

test('满血只有一层镀膜、哪里都不碎；碎掉的角与四角碎裂亮起的角逐个对得上，伤越重碎的角越多、碎得越开，碎了不复原', () => {
  assert.equal(
    scar.glassCoatHtml({ shipId: 7, seedKey: 3, zones, loss: 0, height: H }),
    '<span class="gc-host" aria-hidden="true" style="height:48px"><i class="gc-coat"></i></span>',
  )
  let prev = []
  let prevHoles = {}
  const counts = []
  for (const loss of [0.04, 0.26, 0.52, 0.62, 0.8]) {
    const html = scar.glassCoatHtml({ shipId: 7, seedKey: 3, zones, loss, height: H })
    const svg = scar.hitScarSvg({ id: 7, shipId: 7, seedKey: 3, zones, loss })
    const corners = frostCorners(html)
    assert.deepEqual(corners, scarCorners(svg), `缺 ${loss}：碎掉的角就是裂开的角`)
    assert.deepEqual(Object.keys(holesOf(html)).sort(), corners, '每个碎角都挂了碎开的范围')
    for (const c of prev) assert.ok(corners.includes(c), `缺 ${loss}：已经碎了的 ${c} 不复原`)
    for (const [c, v] of Object.entries(prevHoles)) assert.ok(holesOf(html)[c] >= v, `缺 ${loss}：${c} 只会碎得更开`)
    counts.push(corners.length)
    prev = corners
    prevHoles = holesOf(html)
  }
  assert.deepEqual(counts, [1, 2, 3, 4, 4], '擦伤一角、小破两角、中破三角、再深四角（与四角碎裂同一套伤势档）')
  assert.equal(scar.glassCoatHtml({ shipId: 7, seedKey: 3, zones, loss: 0.003, height: H }).includes('gc-frost'), false, '取整误差不算伤')
})

// 切 ru.ts 真代码：编队行的挂件（shipGlassFx）里每行都有玻璃层，排在积水之上、裂纹之下
const fxHarness = ({ states = new Map(), docked = false, progress = null } = {}) =>
  runtimeHost().extract('src/renderer/modules/ru.ts', ['shipGlassFx'], {
    Date: { now: () => 1000 },
    hitShakeEnabled: () => true,
    shipHitCrack: () => 'medium',
    dockOf: () => (docked ? { completeTime: 0 } : null),
    dockProgressOf: () => progress,
    isSubShip: () => false,
    weldedShips: new Set(),
    pendingRepairFx: new Map(),
    repairWashUntil: new Map(),
    damageStates: states,
    berthFxFlagIds: new Set(),
    berthFxRepairIds: new Set(),
    berthFadeFlag: new Map(),
    berthFadeRepair: new Map(),
    activeTransientAura: () => null,
    glassZonesOf: () => zones,
    cachedRowWidth: W,
    cachedRowHeight: H,
  }).api

test('编队行：满血也有玻璃层（不碎），带伤的角碎开；在积水之上、裂纹之下；击沉的行不挂；入渠时碎角随进度缩回', () => {
  const full = fxHarness().shipGlassFx({ id: 5, nowhp: 40, maxhp: 40 }, false)
  assert.match(full.layers, /<span class="gc-host"[^>]*><i class="gc-coat"><\/i><\/span>/)
  assert.doesNotMatch(full.layers, /gc-frost/)

  const hurt = damage.returnToPort(damage.emptyDamageState(3), 18, 40)
  const fx = fxHarness({ states: new Map([[5, hurt]]) }).shipGlassFx({ id: 5, nowhp: 18, maxhp: 40 }, false)
  const water = fx.layers.indexOf('class="water-host"')
  const coat = fx.layers.indexOf('class="gc-host"')
  const cracks = fx.layers.indexOf('class="glass-host"')
  assert.ok(water < coat && coat < cracks, '积水 → 玻璃层 → 裂纹')
  const lit = frostCorners(fx.layers)
  assert.equal(lit.length, 3, '缺 55%：三个角碎开')
  assert.deepEqual(lit, scarCorners(fx.layers), '与这一行画出来的四角碎裂同一组角')

  assert.doesNotMatch(fxHarness({ states: new Map([[5, hurt]]) }).shipGlassFx({ id: 5, nowhp: 0, maxhp: 40 }, true).layers, /gc-host/, '击沉交给击沉演出')

  const half = fxHarness({ states: new Map([[5, hurt]]), docked: true, progress: 0.5 }).shipGlassFx({ id: 5, nowhp: 18, maxhp: 40 }, false)
  const e = (html) => [...html.matchAll(/data-c="\w+" style="--e:([\d.]+)"/g)].map((m) => Number(m[1]))
  assert.ok(Math.max(...e(half.layers)) < Math.max(...e(fx.layers)), '修到一半：碎角跟着四角碎裂一起缩')
})

test('返港时只有新裂开的角播「碎开」（磨砂淡入、镀膜从角上碎开），原来就碎着的角不重播', () => {
  const seed = 3
  const ext = (loss) => scar.scarExtents(scar.scarGeometry(5, seed, W, H), loss)
  const before = ext(0.1)
  const after = ext(0.3)
  const old = Object.keys(before).filter((c) => before[c] > 0)
  const fresh = Object.keys(after).filter((c) => after[c] > 0 && !(before[c] > 0))
  assert.equal(old.length, 1)
  assert.equal(fresh.length, 1)
  const { api } = runtimeHost().extract('src/renderer/modules/ru.ts', ['animateCoatBreak'], { glassZonesOf: () => zones })
  const played = []
  const frost = (c) => ({ dataset: { c }, animate: (kf) => played.push([c, kf]) })
  const host = {
    style: { getPropertyValue: (k) => (k === `--gc-${fresh[0]}` ? '0.84' : k === `--gc-${old[0]}` ? '0.8' : '') },
    querySelectorAll: () => [frost(old[0]), frost(fresh[0])],
    animate: (kf) => played.push(['host', kf]),
  }
  api.animateCoatBreak(host, 5, { ...damage.emptyDamageState(seed), scar: 0.1 }, { ...damage.emptyDamageState(seed), scar: 0.3 })
  assert.deepEqual(played.map(([who]) => who), [fresh[0], 'host'])
  assert.deepEqual(played[0][1], [{ opacity: 0 }, { opacity: 1 }])
  assert.deepEqual(played[1][1], [{ [`--gc-${fresh[0]}`]: '0' }, { [`--gc-${fresh[0]}`]: '0.84' }])
})

test('样式：深浅两套都有色；碎开的范围注册成数字（返港能动画）、默认哪个角都没碎；裂纹色散只在开关开着时；入渠就地刷新与返港都接上', () => {
  const html = fs.readFileSync(path.join(ROOT, 'src/renderer/index.html'), 'utf8')
  const ru = fs.readFileSync(path.join(ROOT, 'src/renderer/modules/ru.ts'), 'utf8')
  const token = (name) => [...html.matchAll(new RegExp(`--${name}: ([^;]+);`, 'g'))].map((m) => m[1])
  for (const name of ['gc-rim', 'gc-rim-low', 'gc-sheen', 'gc-scan', 'gc-frost', 'gc-chroma-a', 'gc-chroma-b']) assert.equal(token(name).length, 2, `${name}：深浅各一`)
  assert.match(html, /.gc-host {[^}]*--gc-lt: 0; --gc-lb: 0; --gc-rt: 0; --gc-rb: 0;/, '默认哪个角都没碎')
  for (const c of ['lt', 'lb', 'rt', 'rb']) {
    assert.match(html, new RegExp(`@property --gc-${c} \\{ syntax: '<number>'; inherits: true; initial-value: 0; \\}`))
    assert.match(html, new RegExp(`\\.gc-coat \\{[^}]*var\\(--gc-${c}\\)`), `镀膜在 ${c} 碎开`)
    assert.match(html, new RegExp(`\\.gc-frost\\[data-c="${c}"\\] \\{ background: radial-gradient\\([^}]*var\\(--gc-frost\\)`))
  }
  assert.match(html, /\.fleet-skin \.ships\[data-hit-fx\] \.glass-host \.scar-svg \{\s*filter: drop-shadow\(\.5px 0 0 var\(--gc-chroma-a\)\) drop-shadow\(-\.5px 0 0 var\(--gc-chroma-b\)\);/)
  assert.match(ru, /const coat = row\.querySelector<HTMLElement>\('\.gc-host'\)\s*if \(coat\) coat\.outerHTML = glassCoatOf\(id, state, progress\)/, '入渠就地刷新')
  assert.match(ru, /if \(coat\) animateCoatBreak\(coat, shipId, prev, next\)/, '返港')
})

test('「特效不要这么明显」：深色主题的镀膜、扫描纹、磨砂与色散都比审片页上一版（他嫌明显的那版）淡', () => {
  const html = fs.readFileSync(path.join(ROOT, 'src/renderer/index.html'), 'utf8')
  const dark = (name) => Number(html.match(new RegExp(`--${name}: rgba\\([^)]*, ([\\d.]+)\\);`))[1])
  const rejected = { 'gc-rim': 0.15, 'gc-sheen': 0.06, 'gc-scan': 0.04, 'gc-frost': 0.17, 'gc-chroma-a': 0.5, 'gc-chroma-b': 0.55 }
  for (const [name, was] of Object.entries(rejected)) assert.ok(dark(name) < was, `${name}：${dark(name)} 要比 ${was} 淡`)
  assert.match(html, /drop-shadow\(\.5px 0 0 var\(--gc-chroma-a\)\)/, '色散错开 0.5px（上一版 0.7px）')
})
