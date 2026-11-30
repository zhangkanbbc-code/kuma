// 增强视觉效果 · 图鉴全息卡（维护者 2026-11-29 定）：「给那些其他的UI也加上"增强视觉效果"」先试图鉴，
// 目录卡片三案（悬停扫光 / 全息卡 / 稀有度光晕）里选 B「全息卡」；统一挂在新开关「增强视觉效果」下，默认关
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

import { runtimeHost } from '../scripts/lib/player-view-runtime.mjs'

const require = createRequire(import.meta.url)
const ROOT = fileURLToPath(new URL('..', import.meta.url))
const holo = require(path.join(ROOT, 'dist', 'shared', 'holo-card.js'))
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

const RECT = { left: 100, top: 40, width: 64, height: 34 }

test('倾斜：指针在卡中间不倒；到边缘倒 7°（右边、上边往里倒）；跑出卡外按边缘算；全息条与反光点跟着指针', () => {
  assert.deepEqual(holo.holoTiltOf(132, 57, RECT), { rx: '0.0deg', ry: '0.0deg', x: '0.50', gx: '32px', gy: '17px' })
  assert.deepEqual(holo.holoTiltOf(164, 40, RECT), { rx: '7.0deg', ry: '7.0deg', x: '1.00', gx: '64px', gy: '0px' })
  assert.deepEqual(holo.holoTiltOf(100, 74, RECT), { rx: '-7.0deg', ry: '-7.0deg', x: '0.00', gx: '0px', gy: '34px' })
  assert.deepEqual(holo.holoTiltOf(400, -20, RECT), holo.holoTiltOf(164, 40, RECT), '跑出卡外按边缘')
  assert.deepEqual(holo.holoTiltOf(116, 57, RECT), { rx: '-3.5deg', ry: '0.0deg', x: '0.25', gx: '16px', gy: '17px' })
  assert.deepEqual(holo.holoTiltOf(5, 5, { left: 0, top: 0, width: 0, height: 0 }).rx, '0.0deg', '量不到尺寸时不倒')
  assert.equal(holo.HOLO_TILT_MAX_DEG, 7)
})

test('取整：倾斜按半度、全息条按 1%、反光点按整像素——指针挪不到一格时输出不变（接线那边就不写、不触发重排）', () => {
  assert.deepEqual(holo.holoTiltOf(132.2, 57.2, RECT), holo.holoTiltOf(132, 57, RECT))
  assert.equal(holo.holoTiltOf(134.5, 57, RECT).rx, '0.5deg')
  for (let x = 100; x <= 164; x += 0.37) assert.match(holo.holoTiltOf(x, 57, RECT).rx, /^-?\d\.[05]deg$/)
})

// 切 ji.ts 真代码跑接线：开关、减少动态效果、行、帧都换成可控的桩
const wiring = ({ enabled = true, reduced = false } = {}) => {
  const state = { enabled, reduced, frames: [] }
  const handlers = {}
  const pane = { addEventListener: (type, fn) => { handlers[type] = fn } }
  const { api } = runtimeHost().extract('src/renderer/modules/ji.ts', ['wireHoloCards'], {
    enhancedFxEnabled: () => state.enabled,
    window: { matchMedia: (q) => ({ matches: q.includes('reduced-motion') && state.reduced }) },
    requestAnimationFrame: (fn) => { state.frames.push(fn); return state.frames.length },
  })
  api.wireHoloCards(pane)
  const flush = () => { const fs = state.frames.splice(0); for (const fn of fs) fn() }
  return { state, handlers, flush }
}
const face = () => {
  const vars = new Map()
  const classes = new Set()
  const log = { writes: 0 }
  return {
    vars,
    classes,
    log,
    style: { setProperty: (k, v) => { log.writes++; vars.set(k, v) }, removeProperty: (k) => vars.delete(k) },
    classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c) },
    getBoundingClientRect: () => RECT,
  }
}
// 一行图鉴目录：带框档的有 data-holo，未持有 / 未解锁的没有（closest 认不出来）
const row = (owned = true) => {
  const f = face()
  const el = { face: f, querySelector: (sel) => (sel === '.face' ? f : null) }
  return { el, target: { closest: (sel) => (sel === '.row[data-holo]' && owned ? el : null) } }
}
const move = (h, r, x, y) => h.handlers.pointermove({ target: r.target, clientX: x, clientY: y })

test('接线：持有的卡跟着指针挂变量、挂 holo-live；一帧最多算一次；换到别的卡上一张回正；移出面板回正', () => {
  const h = wiring()
  const a = row()
  const b = row()
  move(h, a, 164, 40)
  move(h, a, 132, 57)
  assert.equal(h.state.frames.length, 1, '一帧里动了两次只排一次')
  h.flush()
  assert.deepEqual(Object.fromEntries(a.el.face.vars), { '--holo-rx': '0.0deg', '--holo-ry': '0.0deg', '--holo-x': '0.50', '--holo-gx': '32px', '--holo-gy': '17px' }, '按这一帧最后的指针位置算')
  assert.ok(a.el.face.classes.has('holo-live'), '倾斜中：跟手不走过渡、临时独立图层')
  move(h, b, 164, 40)
  h.flush()
  assert.equal(a.el.face.vars.size, 0, '换到别的卡：上一张回正')
  assert.equal(a.el.face.classes.has('holo-live'), false)
  assert.equal(b.el.face.vars.get('--holo-rx'), '7.0deg')
  h.handlers.pointerleave()
  assert.equal(b.el.face.vars.size, 0, '移出面板回正')
  assert.equal(b.el.face.classes.has('holo-live'), false, '回正时才走过渡')
  const ghost = row(false)
  move(h, ghost, 164, 40)
  h.flush()
  assert.equal(ghost.el.face.vars.size, 0, '未持有的卡不倾斜')
})

test('接线：开关关着或减少动态效果时一概不动，并把正倒着的那张回正', () => {
  const h = wiring()
  const a = row()
  move(h, a, 164, 40)
  h.flush()
  assert.equal(a.el.face.vars.size, 5)
  h.state.enabled = false
  move(h, a, 100, 74)
  h.flush()
  assert.equal(a.el.face.vars.size, 0, '关掉开关：回正、不再挂')
  const r = wiring({ reduced: true })
  const c = row()
  move(r, c, 164, 40)
  r.flush()
  assert.equal(c.el.face.vars.size, 0, '减少动态效果：不倾斜')
})

test('接线：指针挪不到一格（取整后的值没变）这一帧不写；换了卡再回来照常写', () => {
  const h = wiring()
  const a = row()
  const b = row()
  move(h, a, 132, 57)
  h.flush()
  const first = a.el.face.log.writes
  move(h, a, 132.2, 57.3)
  h.flush()
  assert.equal(a.el.face.log.writes, first, '值没变：不写')
  move(h, a, 140, 57)
  h.flush()
  assert.ok(a.el.face.log.writes > first, '挪过一格：写')
  move(h, b, 140, 57)
  h.flush()
  move(h, a, 140, 57)
  h.flush()
  assert.equal(a.el.face.vars.get('--holo-gx'), '40px', '回到同一个位置：上一张回正过，照常重写')
})

test('框分四档：舰娘 SS稀有金框、S虹 / 虹彩虹框、SS虹掺金；装备按图鉴显示的星数 ★3 金框、★4 彩虹框、★5 掺金；其余只有玻璃', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8].map(holo.holoTierOfShip), ['glass', 'glass', 'glass', 'glass', 'gold', 'rainbow', 'rainbow', 'prism'])
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map(holo.holoTierOfEquip), ['glass', 'glass', 'glass', 'gold', 'rainbow', 'prism', 'prism', 'prism'])
})

test('其余几卷：装备持有的按星数分档，深海全部、海域已解锁、道具持有的只有玻璃；都带一枚平时 hidden 的反光点', () => {
  const ji = read('src/renderer/modules/ji.ts')
  const glint = '<i class="holo-glint" hidden></i>'
  assert.match(ji, /data-equip="\$\{e\.api_id\}"\$\{count \? ` data-holo="\$\{holoTierOfEquip\(e\.api_rare \?\? 0\)\}"` : ''\}/)
  assert.ok(ji.includes(`{ className: 'lg', title: entityNamePlain('equip', e.api_id, e.api_name) })}\${count ? '${glint}' : ''}</div>`), '装备：持有的才有反光点')
  assert.ok(ji.includes('data-abequip="${e.api_id}" data-holo="glass"'), '深海装备')
  assert.ok(ji.includes(`{ className: 'lg abyss', title: entityNamePlain('abyssEquip', e.api_id, e.api_name) })}${glint}</div>`))
  assert.ok(ji.includes('data-abyss="${s.api_id}" data-holo="glass"'), '深海舰')
  assert.ok(ji.includes(`{ className: 'catalog', abyss: true })}${glint}</div>`))
  assert.ok(ji.includes(`data-map="\${info.api_id}"\${unlocked ? ' data-holo="glass"' : ''}`), '海域：已解锁的')
  assert.ok(ji.includes(`\${mapThumbOverlayHtml(info)}\${unlocked ? '${glint}' : ''}</div>`))
  assert.ok(ji.includes(`data-item="\${u.api_id}"\${count ? ' data-holo="glass"' : ''}`), '道具：持有的')
  assert.ok(ji.includes(`{ className: 'catalog' })}\${count ? '${glint}' : ''}</div>`))
  // 列表、仓库是表格，不是卡片：不接
  assert.equal((ji.match(/data-holo=/g) ?? []).length, 6, '舰娘、装备、深海装备、深海舰、海域、道具六处')
})

test('目录行：持有的写上框的档（金框、彩虹框按它挑）与反光点，未持有的都不写', () => {
  const { api } = runtimeHost().extract('src/renderer/modules/ji.ts', ['shipCatalogRowHtml'], {
    chainInstances: (id) => (id === 1 ? [{ id: 9 }] : []),
    isFavoriteShipRoot: () => false,
    shipState: { selectedRoot: 0, open: false },
    entityNamePlain: (_t, _id, name) => name,
    entityNameHtml: (_t, _id, name) => name,
    shipThumbHtml: () => '<i></i>',
    canDeferCatalogRow: () => false,
    esc: (v) => String(v ?? ''),
  })
  const owned = api.shipCatalogRowHtml({ api_id: 1, api_backs: 7, api_sortno: 171, api_yomi: 'ビスマルク', api_name: 'Bismarck' })
  assert.match(owned, /data-root="1" data-holo="rainbow"/)
  assert.match(owned, /<i class="holo-glint" hidden><\/i><\/div>/, '反光点平时 hidden：开关关着不占位、不显示')
  const ghost = api.shipCatalogRowHtml({ api_id: 2, api_backs: 7, api_sortno: 172, api_yomi: '', api_name: 'X' })
  assert.doesNotMatch(ghost, /data-holo|holo-glint/)
})

test('开关：默认关；开着时页面根挂 data-enhanced-fx，切换当场改，不重画；主窗口入口在装配前装上', () => {
  let value = false
  const attrs = []
  const { api } = runtimeHost().extract('src/renderer/kernel.ts', ['enhancedFxEnabled', 'installEnhancedFx', 'onEnhancedFxChange'], {
    kernelConfig: { get: (key, dflt) => (key === 'kuma.enhancedFx' ? value : dflt) },
    document: { documentElement: { toggleAttribute: (name, on) => attrs.push([name, on]) } },
  })
  const notify = api.onEnhancedFxChange
  assert.match(read('src/renderer/kernel.ts'), /\nsubscribeUiPreference\('kuma\.enhancedFx', onEnhancedFxChange\)\n/, '跨窗口改了开关当场跟上')
  assert.equal(api.enhancedFxEnabled(), false)
  assert.deepEqual(attrs, [], '模块加载时不碰 DOM')
  api.installEnhancedFx()
  assert.deepEqual(attrs, [['data-enhanced-fx', false]])
  value = true
  notify()
  assert.equal(api.enhancedFxEnabled(), true)
  assert.deepEqual(attrs.at(-1), ['data-enhanced-fx', true])

  assert.match(read('src/main/config.ts'), /\n\s*enhancedFx: false,/, '配置默认关')
  assert.match(read('src/main/config.ts'), /configPath === 'kuma\.enhancedFx' \|\|/, '改了要广播到各个窗口')
  const index = read('src/renderer/index.ts')
  assert.ok(index.indexOf('installEnhancedFx()') > 0 && index.indexOf('installEnhancedFx()') < index.indexOf('const snapshotReady = initKernel()'))
  const sections = read('src/shared/settings-sections.ts')
  assert.match(sections, /'fleet-tone',\n\s*'enhanced-fx',/, '设置 · 界面，紧跟编队状态着色')
  assert.match(read('src/renderer/modules/yu.ts'), /toggleHtml\(\n\s*'kuma\.enhancedFx',[^)]*config\.get\('kuma\.enhancedFx', false\)/)
})

test('样式：全息卡的规则一条不落地写在 :root[data-enhanced-fx] 下（关着零变化）；深浅两套色；四档稀有度；减少动态效果不倾斜', () => {
  const html = read('src/renderer/index.html')
  const css = html.slice(html.indexOf('<style>'), html.indexOf('</style>'))
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim().replace(/\/\*[^]*?\*\//g, '').trim(), body: m[2] }))
  const touching = rules.filter((r) => /data-holo|holo-glint|holo-live|--holo-(rx|ry|x|gx|gy|inner)\b/.test(r.sel + r.body) && !/^:root(\[data-theme="light"\])?(\[data-cvd="[a-z]+"\])?$/.test(r.sel))
  assert.ok(touching.length >= 8)
  for (const r of touching) {
    for (const sel of r.sel.split(/,(?![^(]*\))/)) assert.match(sel.trim(), /^:root\[data-enhanced-fx\] \.mod-ji /, `没挂在开关下：${sel.trim()}`)
  }
  const token = (name) => [...html.matchAll(new RegExp(`--${name}: ([^;]+);`, 'g'))].map((m) => m[1])
  for (const name of ['holo-rim', 'holo-sheen', 'holo-glint', 'holo-foil-alpha']) assert.equal(token(name).length, 2, `${name}：深浅各一`)
  for (const name of ['holo-gold-hi', 'holo-gold-lo', 'holo-1', 'holo-2', 'holo-3', 'holo-4', 'holo-5']) assert.ok(token(name).length >= 2, `${name}：深浅各一（色觉配色由生成器另出）`)
  for (const tier of ['gold', 'rainbow', 'prism']) {
    assert.match(css, new RegExp(`:root\\[data-enhanced-fx\\] \\.mod-ji \\.row\\[data-holo="${tier}"\\] \\.face \\{[^}]*var\\(--holo-inner\\) padding-box,[^}]*border-box`), tier)
  }
  assert.doesNotMatch(css, /\.row\[data-holo="glass"\] \.face \{/, '玻璃档不换框')
  assert.match(css, /transform: perspective\(220px\) rotateX\(var\(--holo-ry\)\) rotateY\(var\(--holo-rx\)\);\s*transition: transform 180ms var\(--motion-ease\);/, '回正时缓 180ms')
  // 开销（2026-11-29 真实界面实测）：跟手时不走过渡（过渡每动一下都被重启，每次多 2.8ms）、只动 transform（改背景位置每次多 0.8ms）
  assert.match(css, /\.row\[data-holo\] \.face\.holo-live \{ transition: none; will-change: transform; \}/)
  for (const r of touching) assert.doesNotMatch(r.body, /background[^;]*var\(--holo-(x|gx|gy|rx|ry)\)/, '跟手的变量只进 transform，不进背景（会每帧重画）')
  assert.match(css, /transform: translateX\(calc\(var\(--holo-x\) \* -66\.667%\)\);/, '全息条平移')
  assert.match(css, /\.face > \.holo-glint \{[^}]*display: block;[^}]*transform: translate\(calc\(var\(--holo-gx\) - 50%\), calc\(var\(--holo-gy\) - 50%\)\);/, '反光点：开关开着才显示，跟着指针平移')
  for (const r of touching.filter((x) => /will-change/.test(x.body))) assert.match(r.sel, /\.holo-live/, 'will-change 只给正在倾斜的那张，不给几百张卡全升图层')
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*:root\[data-enhanced-fx\] \.mod-ji \.row\[data-holo\] \.face \{ transform: none; transition: none; \}/)
})
