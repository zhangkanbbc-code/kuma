import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import vm from 'node:vm'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { transformSync } from 'esbuild'

import dmmCookie from '../dist/shared/dmm-region-cookie.js'
import diagnostic from '../dist/shared/game-load-diagnostic.js'
import gameUrl from '../dist/shared/game-url.js'
import sections from '../dist/shared/settings-sections.js'
import { cardHtml, mountYu } from './fixtures/render-yu.mjs'

const require = createRequire(import.meta.url)
const root = fileURLToPath(new URL('..', import.meta.url))
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8')

const {
  dmmRegionCookieSeeds,
  isDmmCookieDomain,
  isDmmRegionCookieName,
  planDmmRegionCookieChange,
  planDmmRegionCookieSync,
} = dmmCookie
const {
  formatGameLoadOverlay,
  isCriticalGameBootstrapRequest,
  isCriticalGameCertificateUrl,
  isCriticalGameStatusFailure,
  isCriticalGameSubframeUrl,
  isDmmForeignUrl,
  isIgnoredLoadError,
  isUnsignedLoginRejection,
} = diagnostic
const { SETTINGS_SECTION_UI_KEY } = sections

const loadMainModule = (name, modules) => {
  const module = { exports: {} }
  vm.runInNewContext(fs.readFileSync(path.join(root, 'dist', 'main', `${name}.js`), 'utf8'), {
    module,
    exports: module.exports,
    URL,
    Date,
    Math,
    Promise,
    Set,
    Map,
    Object,
    String,
    Number,
    Boolean,
    Error,
    console,
    require: (id) => {
      if (Object.hasOwn(modules, id)) return modules[id]
      if (id.startsWith('../shared/')) return require(path.join(root, 'dist', 'main', id))
      throw new Error(`unexpected require ${id}`)
    },
  })
  return module.exports
}

// ---- ① 系统代理与代理设置 ----

test('代理默认直连，系统代理与固定代理按各自模式传给 Electron session', async () => {
  assert.match(read('src/main/config.ts'), /use:\s*'none'/)
  let currentUse = 'system'
  const applied = []
  const proxyApi = loadMainModule('proxy', {
    electron: {
      app: { on: () => {} },
      BrowserWindow: { getAllWindows: () => [] },
      ipcMain: { handle: () => {} },
      session: {
        defaultSession: {
          setProxy: async (opts) => {
            applied.push(opts)
          },
        },
      },
    },
    './config': {
      get: (key, fallback) => {
        if (key === 'proxy.use') return currentUse
        if (key === 'proxy.pacAddr') return 'http://127.0.0.1:8099/pac'
        return fallback
      },
      on: () => {},
    },
  })

  await proxyApi.setProxyConfig()
  assert.deepEqual({ ...applied.at(-1) }, { mode: 'system' })

  currentUse = 'none'
  await proxyApi.setProxyConfig()
  assert.deepEqual({ ...applied.at(-1) }, { proxyRules: 'direct://', proxyBypassRules: '<local>' })

  currentUse = 'socks5'
  await proxyApi.setProxyConfig()
  assert.deepEqual({ ...applied.at(-1) }, { proxyRules: 'socks://127.0.0.1:1080,direct://', proxyBypassRules: '<local>' })

  currentUse = 'http'
  await proxyApi.setProxyConfig()
  assert.deepEqual({ ...applied.at(-1) }, { proxyRules: 'http://127.0.0.1:8118,direct://', proxyBypassRules: '<local>' })

  currentUse = 'pac'
  await proxyApi.setProxyConfig()
  assert.deepEqual({ ...applied.at(-1) }, { pacScript: 'http://127.0.0.1:8099/pac', proxyBypassRules: '<local>' })

  currentUse = undefined
  await proxyApi.setProxyConfig()
  assert.deepEqual({ ...applied.at(-1) }, { proxyRules: 'direct://', proxyBypassRules: '<local>' })
})

test('设置面板代理卡默认选中「直连」，五档切换写入配置并按档显示输入栏', () => {
  const yu = mountYu({ ui: { [SETTINGS_SECTION_UI_KEY]: 'network' } })
  const initial = cardHtml(yu.pane.innerHTML, 'proxy')
  assert.match(initial, /class="ychip on" data-proxy-use="none">直连<\/span>/)
  assert.match(initial, /class="ychip" data-proxy-use="system">系统代理<\/span>/)
  assert.doesNotMatch(initial, /data-proxy-field=/)

  yu.click({ 'proxy-use': 'http' })
  assert.equal(yu.configOf('proxy.use'), 'http')
  assert.match(cardHtml(yu.pane.innerHTML, 'proxy'), /data-proxy-field="port"/)

  yu.click({ 'proxy-use': 'none' })
  assert.equal(yu.configOf('proxy.use'), 'none')
  assert.doesNotMatch(cardHtml(yu.pane.innerHTML, 'proxy'), /data-proxy-field=/)

  yu.click({ 'proxy-use': 'system' })
  assert.equal(yu.configOf('proxy.use'), 'system')
  assert.match(cardHtml(yu.pane.innerHTML, 'proxy'), /class="ychip on" data-proxy-use="system">系统代理<\/span>/)
})

// ---- ② DMM 地区 Cookie 守护、login-keeper 边界与 /foreign/ 防死循环 ----

test('DMM 域边界判定覆盖 dmm.com / dmm.co.jp 新旧子域，拒绝伪造域与游戏服务器', () => {
  for (const ok of ['dmm.com', '.dmm.com', 'osapi.games.dmm.com', '.games.dmm.com', 'play.games.dmm.com', 'dmm.co.jp', '.dmm.co.jp']) {
    assert.equal(isDmmCookieDomain(ok), true, ok)
  }
  for (const bad of ['', 'evildmm.com', 'dmm.com.example.test', 'osapi.gamesdmm.com', 'w09s.kancolle-server.com', '203.104.209.7']) {
    assert.equal(isDmmCookieDomain(bad), false, bad)
  }
})

test('启动同步清理子域遮蔽的异值 ckcy，保留正常登录态与游戏域 Cookie，二次同步零重复写入', () => {
  const exp = 1900000000
  const existing = [
    // 旧版被固化在子域 / host-only 上的错误地区 Cookie（遮蔽根域 ckcy=1）
    { name: 'ckcy', value: '2', domain: 'osapi.games.dmm.com', path: '/', secure: true, hostOnly: true, session: false },
    { name: 'ckcy', value: '2', domain: '.games.dmm.com', path: '/', secure: true, hostOnly: false, session: false },
    { name: 'cklg', value: 'ja', domain: '.dmm.com', path: '/', secure: false, hostOnly: false, session: false },
    // 真实登录会话与游戏服务器 Cookie：绝不能误删
    { name: 'INT_SESID', value: 'secret-token', domain: '.dmm.com', path: '/', secure: true, hostOnly: false, session: false },
    { name: 'keep', value: '1', domain: 'w09s.kancolle-server.com', path: '/', secure: true, hostOnly: true, session: false },
  ]
  const first = planDmmRegionCookieSync(existing, exp)
  assert.deepEqual(first.removals, [
    { url: 'https://osapi.games.dmm.com/', name: 'ckcy' },
    { url: 'https://games.dmm.com/', name: 'ckcy' },
    { url: 'http://dmm.com/', name: 'cklg' },
  ])
  assert.equal(first.seeds.length, 15)
  assert.ok(first.seeds.some((s) => s.domain === '.dmm.com' && s.path === '/game/' && s.name === 'ckcy' && s.value === '1'))
  assert.ok(first.seeds.some((s) => s.domain === '.dmm.co.jp' && s.path === '/' && s.name === 'ckcy' && s.value === '1'))

  // 已就位的持久标准槽位在下次检查时零删除、零重设
  const hydrated = dmmRegionCookieSeeds(exp).map((s) => ({
    name: s.name,
    value: s.value,
    domain: s.domain,
    path: s.path,
    secure: true,
    hostOnly: false,
    session: false,
  }))
  const second = planDmmRegionCookieSync(hydrated, exp)
  assert.deepEqual(second, { removals: [], seeds: [] })
})

test('只有一条子域异值、根域全部在位时，同步仍整套重种根域', () => {
  const exp = 1900000000
  const existing = dmmRegionCookieSeeds(exp).map((s) => ({ ...s, secure: true, hostOnly: false, session: false }))
  existing.push({ name: 'ckcy', value: '2', domain: 'osapi.games.dmm.com', path: '/', secure: true, hostOnly: true, session: false })
  const plan = planDmmRegionCookieSync(existing, exp)
  assert.deepEqual(plan.removals, [{ url: 'https://osapi.games.dmm.com/', name: 'ckcy' }])
  assert.equal(plan.seeds.length, 15)
})

test('运行期监听：子域被种下 ckcy=2 时先删子域遮蔽再保根域；删除事件与标准值不触发递归', () => {
  const exp = 1900000000
  // 删除事件忽略（退出登录或自清理触发的 removed=true）
  assert.equal(
    planDmmRegionCookieChange({ name: 'ckcy', value: '1', domain: '.dmm.com', path: '/' }, true, exp),
    null,
  )
  // 标准根域目标值忽略（自写入触发的 removed=false）
  assert.equal(
    planDmmRegionCookieChange({ name: 'ckcy', value: '1', domain: '.dmm.com', path: '/', hostOnly: false }, false, exp),
    null,
  )
  // 非地区 Cookie 与非 DMM 域忽略
  assert.equal(
    planDmmRegionCookieChange({ name: 'INT_SESID', value: 'abc', domain: '.dmm.com', path: '/' }, false, exp),
    null,
  )
  assert.equal(
    planDmmRegionCookieChange({ name: 'ckcy', value: '2', domain: 'evildmm.com', path: '/' }, false, exp),
    null,
  )
  // 子域 host-only 下发 ckcy=2：移除子域，并把 .dmm.com 四条路径的 ckcy=1 整组重种
  const sub = planDmmRegionCookieChange(
    { name: 'ckcy', value: '2', domain: 'osapi.games.dmm.com', path: '/', secure: true, hostOnly: true },
    false,
    exp,
  )
  assert.deepEqual(sub, {
    remove: { url: 'https://osapi.games.dmm.com/', name: 'ckcy' },
    sets: ['/', '/game/', '/netgame/', '/netgame_s/'].map((p) => (
      { url: `https://dmm.com${p}`, domain: '.dmm.com', path: p, name: 'ckcy', value: '1', expirationDate: exp }
    )),
  })
  // 根域被改为 ckcy=2：原地改回 1
  const rootOverwrite = planDmmRegionCookieChange(
    { name: 'ckcy', value: '2', domain: '.dmm.com', path: '/game/', secure: true, hostOnly: false },
    false,
    exp,
  )
  assert.deepEqual(rootOverwrite, {
    remove: null,
    sets: [{ url: 'https://dmm.com/game/', domain: '.dmm.com', path: '/game/', name: 'ckcy', value: '1', expirationDate: exp }],
  })
})

test('dmm-cookie-guard 清掉子域异值后根域整套仍在，关闭开关即停，且不碰会话 UA', async () => {
  let dmmCookieOn = true
  const appHandlers = new Map()
  const configHandlers = new Map()
  const jar = [
    { name: 'ckcy', value: '2', domain: 'osapi.games.dmm.com', path: '/', secure: true, hostOnly: true, session: true },
  ]
  const removed = []
  const setCalls = []
  let cookieChanged
  const ses = {
    setUserAgent: () => assert.fail('会话 UA 与语言会进到发往游戏服务器的请求头，守护不得改动'),
    cookies: {
      get: async () => [...jar],
      remove: async (url, name) => {
        removed.push({ url, name })
        const { hostname, pathname } = new URL(url)
        // 按 Electron 43 实测的语义：这条 URL 会带上的同名项一起删，父域那几条也在内
        for (let i = jar.length - 1; i >= 0; i--) {
          const bare = jar[i].domain.replace(/^\./, '')
          const domainHit = jar[i].hostOnly ? hostname === bare : hostname === bare || hostname.endsWith(`.${bare}`)
          if (jar[i].name === name && domainHit && pathname.startsWith(jar[i].path)) jar.splice(i, 1)
        }
      },
      set: async (seed) => {
        setCalls.push(seed)
        const idx = jar.findIndex((c) => c.domain === seed.domain && c.path === seed.path && c.name === seed.name)
        const entry = {
          name: seed.name,
          value: seed.value,
          domain: seed.domain,
          path: seed.path,
          secure: true,
          hostOnly: false,
          session: false,
        }
        if (idx >= 0) jar[idx] = entry
        else jar.push(entry)
      },
      on: (_event, fn) => { cookieChanged = fn },
    },
  }
  const guard = loadMainModule('dmm-cookie-guard', {
    electron: {
      app: { on: (event, fn) => appHandlers.set(event, fn) },
      session: { defaultSession: ses },
    },
    './config': {
      get: (key, fallback) => (key === 'kuma.dmmcookie' ? dmmCookieOn : fallback),
      on: (event, fn) => configHandlers.set(event, fn),
    },
  })

  appHandlers.get('ready')()
  await guard.syncDmmRegionCookies(ses)
  assert.deepEqual(removed, [{ url: 'https://osapi.games.dmm.com/', name: 'ckcy' }])
  assert.equal(setCalls.length, 15)

  const rootCkcy = () => jar.filter((c) => c.name === 'ckcy' && c.domain === '.dmm.com').map((c) => `${c.path}=${c.value}`).sort()
  const allRoot = ['/=1', '/game/=1', '/netgame/=1', '/netgame_s/=1']
  assert.deepEqual(rootCkcy(), allRoot)
  for (const cookiePath of ['/', '/game/']) {
    const bad = { name: 'ckcy', value: '2', domain: 'osapi.games.dmm.com', path: cookiePath, secure: true, hostOnly: true }
    jar.push(bad)
    await cookieChanged({}, bad, 'explicit', false)
    assert.ok(!jar.some((c) => c.value === '2'), cookiePath)
    assert.deepEqual(rootCkcy(), allRoot, cookiePath)
  }
  assert.equal(removed.length, 3)

  // 根域全部在位、只多一条子域异值时重启：同步完根域不能缺
  jar.push({ name: 'ckcy', value: '2', domain: 'osapi.games.dmm.com', path: '/game/', secure: true, hostOnly: true, session: false })
  await guard.syncDmmRegionCookies(ses)
  assert.ok(!jar.some((c) => c.value === '2'))
  assert.deepEqual(rootCkcy(), allRoot)

  // 关闭开关：不再拦截 Cookie 变更
  dmmCookieOn = false
  configHandlers.get('config.set')('kuma.dmmcookie')
  const beforeCount = setCalls.length
  await cookieChanged({}, { name: 'ckcy', value: '2', domain: '.dmm.com', path: '/' }, 'explicit', false)
  assert.equal(setCalls.length, beforeCount)
})

test('login-keeper 在地区兼容开启时不把异值 ckcy 会话 Cookie 固化成 180 天持久项', async () => {
  const source = read('src/main/login-keeper.ts')
  let changed
  const writes = []
  const ses = { cookies: { on: (_event, fn) => { changed = fn }, set: async (cookie) => writes.push(cookie) } }
  new Function(
    'PERSIST_DOMAINS', 'PERSIST_DAYS', 'FLUSH_INTERVAL_MS', 'app', 'session', 'config',
    'setInterval', 'flushCookies', 'loginHealth', 'publishLoginHealth', 'recordLoginError', 'isDmmRegionCookieName',
    transformSync(source.slice(source.indexOf('const shouldPersist ='), source.indexOf("app.on('before-quit'")), { loader: 'ts' }).code,
  )(
    ['dmm.com', 'dmm.co.jp'], 180, 1,
    { on: (_event, fn) => fn() }, { defaultSession: ses }, { get: () => true },
    () => {}, () => {}, {}, () => {}, (err) => { throw err }, isDmmRegionCookieName,
  )

  await changed({}, { name: 'ckcy', value: '2', domain: 'osapi.games.dmm.com', session: true, secure: true }, 'explicit', false)
  await changed({}, { name: 'cklg', value: 'ja', domain: '.dmm.com', session: true, secure: true }, 'explicit', false)
  assert.equal(writes.length, 0)

  await changed({}, { name: 'INT_SESID', value: 'ok', domain: '.dmm.com', session: true, secure: true }, 'explicit', false)
  assert.equal(writes.length, 1)
})

test('preload cookie-hack：15 秒内重复落入 /foreign/ 时停下无限重定向环，写的 Cookie 与守护同一份清单', () => {
  const source = read('assets/preload/cookie-hack.js')
  let loaded
  const uaCalls = []
  const written = []
  const storage = new Map()
  let nowMs = 100000
  const location = { hostname: 'www.dmm.com', href: 'https://www.dmm.com/netgame/foreign/' }
  const remote = {
    require: () => ({ get: (_k, fb) => fb ?? 'https://play.games.dmm.com/game/kancolle' }),
    getCurrentWebContents: () => ({ session: { getUserAgent: () => 'raw-ua', setUserAgent: (ua, lang) => uaCalls.push([ua, lang]) } }),
  }
  vm.runInNewContext(source.slice(0, source.indexOf('// MAIN WORLD')), {
    require: (id) => (id === '@electron/remote' ? remote : id.endsWith('/dmm-region-cookie') ? dmmCookie : gameUrl),
    document: { addEventListener: (_n, fn) => { loaded = fn }, set cookie(v) { written.push(v.replace(/expires=[^;]*;/, '')) } },
    location,
    Date: Object.assign(function (...args) { return new Date(...args) }, { now: () => nowMs }),
    sessionStorage: {
      getItem: (k) => storage.get(k) ?? null,
      setItem: (k, v) => storage.set(k, v),
    },
  })

  // 首次落入 /foreign/：拉回游戏首页
  loaded()
  assert.deepEqual(uaCalls, [['raw-ua', 'ja-JP']])
  assert.deepEqual(written, dmmRegionCookieSeeds(0).map((s) => `${s.name}=${s.value};domain=${s.domain};path=${s.path}`))
  assert.equal(location.href, 'https://play.games.dmm.com/game/kancolle')

  // 2 秒后因出口非日本再次被甩回 /foreign/：停在原地供浮层报出，不再无限循环刷白屏
  location.href = 'https://www.dmm.com/netgame/foreign/'
  nowMs += 2000
  loaded()
  assert.equal(location.href, 'https://www.dmm.com/netgame/foreign/')

  // 超过 15 秒窗口后玩家修好代理再试：恢复单次拉回
  nowMs += 16000
  loaded()
  assert.equal(location.href, 'https://play.games.dmm.com/game/kancolle')
})

// ---- ③ 关键子帧、引导脚本、证书与区域限制诊断 ----

test('关键子帧与关键引导请求分类：命中 osapi.games.dmm.com / artemis / gadget / kcs2，排除广告与边缘挂件', () => {
  for (const url of [
    'https://osapi.games.dmm.com/gadgets/ifr?aid=854854',
    'https://osapi.dmm.com/gadgets/ifr?aid=854854',
    'https://w09s.kancolle-server.com/kcs2/index.php?api_token=secret',
    'https://w00g.kancolle-server.com/kcs2/world.html?osapi_root=osapi.games.dmm.com',
    'https://w00g.kancolle-server.com/gadget_html5/index.html',
  ]) {
    assert.equal(isCriticalGameSubframeUrl(url), true, url)
  }
  for (const url of [
    'https://platform.twitter.com/widgets/widget_iframe.html',
    'https://www.googletagmanager.com/ns.html?id=GTM-PLC9LTZ',
    'https://cdj.dap.dmm.com/ad/frame',
    'https://w00g.kancolle-server.com/kcscontents/news/index.html',
    'https://evildmm.com/gadgets/ifr',
    'about:blank',
  ]) {
    assert.equal(isCriticalGameSubframeUrl(url), false, url)
  }

  assert.equal(isCriticalGameBootstrapRequest('https://osapi.games.dmm.com/gadgets/js/rpc.js?c=1', 'script'), true)
  assert.equal(isCriticalGameBootstrapRequest('https://artemis.games.dmm.com/osapi-endpoint/kancolle', 'xhr'), true)
  assert.equal(isCriticalGameBootstrapRequest('https://artemis.games.dmm.com/member/pc/init-game-frame/kancolle', 'xhr'), true)
  assert.equal(isCriticalGameBootstrapRequest('https://w00g.kancolle-server.com/gadget_html5/js/kcs_const.js', 'script'), true)
  assert.equal(isCriticalGameBootstrapRequest('https://www.googletagmanager.com/gtm.js?id=GTM-PLC9LTZ', 'script'), false)
  assert.equal(isCriticalGameBootstrapRequest('https://w09s.kancolle-server.com/kcs2/resources/ship/full/0001.png', 'image'), false)

  assert.equal(isDmmForeignUrl('https://www.dmm.com/netgame/foreign/'), true)
  assert.equal(isDmmForeignUrl('https://games.dmm.com/en/foreign'), true)
  assert.equal(isDmmForeignUrl('https://play.games.dmm.com/game/kancolle'), false)

  assert.equal(isCriticalGameCertificateUrl('https://custom.example:8443/login', true), true)
  assert.equal(isCriticalGameCertificateUrl('https://osapi.games.dmm.com/gadgets/ifr', false), true)
  assert.equal(isCriticalGameCertificateUrl('https://w00g.kancolle-server.com/gadget_html5/js/kcs_const.js', false), true)
  // 登录页上一张图的证书不受信，不能拿浮层把登录框盖住
  assert.equal(isCriticalGameCertificateUrl('https://p.dmm.com/p/login/banner.png', false), false)
  assert.equal(isCriticalGameCertificateUrl('https://ad.example/banner.js', false), false)

  assert.equal(isUnsignedLoginRejection('https://osapi.games.dmm.com/gadgets/makeRequest', 401), true)
  assert.equal(isUnsignedLoginRejection('https://osapi.games.dmm.com/gadgets/makeRequest', 500), false)
  assert.equal(isUnsignedLoginRejection('https://evildmm.com/gadgets/makeRequest', 401), false)
  assert.equal(isCriticalGameStatusFailure('https://w00g.kancolle-server.com/gadget_html5/js/kcs_login.js', 'script'), true)
  assert.equal(isCriticalGameStatusFailure('https://w09s.kancolle-server.com/kcs2/index.php', 'subFrame'), true)
  assert.equal(isCriticalGameStatusFailure('https://artemis.games.dmm.com/decide-behavior/kancolle', 'xhr'), false)

  assert.equal(isIgnoredLoadError(-3), true)
  assert.equal(isIgnoredLoadError('net::ERR_ABORTED'), true)
  assert.equal(isIgnoredLoadError('net::ERR_CACHE_MISS'), true)
  assert.equal(isIgnoredLoadError(-118), false)
  assert.equal(isIgnoredLoadError('net::ERR_CONNECTION_TIMED_OUT'), false)
})

test('三种加载诊断浮层均剥离 URL 凭据与查询串', () => {
  const dirty = 'https://user:pass@w09s.kancolle-server.com/kcs2/index.php?api_token=top-secret#token=hash-secret'
  const loadView = formatGameLoadOverlay({ kind: 'load', description: 'net::ERR_CONNECTION_TIMED_OUT', url: dirty })
  assert.equal(loadView.title, '游戏页面加载失败')
  assert.ok(!loadView.body.includes('top-secret') && !loadView.body.includes('user:pass'))
  assert.ok(loadView.body.includes('https://w09s.kancolle-server.com/kcs2/index.php'))

  const certView = formatGameLoadOverlay({ kind: 'certificate', description: 'net::ERR_CERT_AUTHORITY_INVALID', url: dirty })
  assert.equal(certView.title, '游戏页面证书校验失败')
  assert.ok(!certView.body.includes('top-secret'))
  assert.ok(certView.body.includes('代理自签证书未受信任'))

  const foreignView = formatGameLoadOverlay({ kind: 'foreign', url: 'https://www.dmm.com/netgame/foreign/?back=secret' })
  assert.equal(foreignView.title, 'DMM 区域限制')
  assert.ok(!foreignView.body.includes('secret'))
  assert.ok(foreignView.body.includes('https://www.dmm.com/netgame/foreign/'))
})

const mountGameOverlay = () => {
  const source = read('src/renderer/index.ts')
  const cut = (from, to) => {
    const start = source.indexOf(from)
    const end = source.indexOf(to, start)
    assert.ok(start >= 0 && end > start, from)
    return source.slice(start, end)
  }
  const overlayClasses = new Set()
  const clicks = []
  const nodes = {
    '#btn-retry': { addEventListener: (_name, fn) => clicks.push(fn) },
    '#game-overlay': { classList: { add: (c) => overlayClasses.add(c), remove: (c) => overlayClasses.delete(c) } },
    '#overlay-title': {},
    '#overlay-detail': { style: {}, append: () => {} },
  }
  const handlers = new Map()
  const view = {
    setAttribute: () => {},
    addEventListener: (name, fn) => handlers.set(name, [...(handlers.get(name) ?? []), fn]),
    getURL: () => liveUrl,
    reload: () => { reloads++ },
  }
  let reloads = 0
  let liveUrl = 'https://play.games.dmm.com/game/kancolle'
  const timers = []
  const invoked = []
  const ipc = new Map()
  const traffic = new Map()
  const scope = {
    $: (id) => nodes[id], POP_MODULE: null, document: { createElement: (tag) => (tag === 'webview' ? view : { append: () => {} }) },
    glow: null, welcome: null, recordCrash: () => {},
    webview: null, webviewReady: false, PRELOAD_URL: '', USER_AGENT: '', GAME_URL_CONFIG_KEY: 'kuma.gameUrl',
    config: { get: () => undefined }, normalizeGameUrl: gameUrl.normalizeGameUrl, applyZoom: () => {},
    gameWrapper: { appendChild: () => {} }, diagnosticUrl: (url) => url, ...diagnostic,
    broadcaster: { addListener: (name, fn) => traffic.set(name, fn) },
    ipcRenderer: { on: (name, fn) => ipc.set(name, fn), invoke: async (channel) => { invoked.push(channel) } },
    setTimeout: (fn) => timers.push(fn), clearTimeout: () => {}, console,
  }
  const code = [
    cut("const overlay = $('#game-overlay')", '\nif (!POP_MODULE) webview = createGameView()'),
    cut('const markGameBooted =', '// 游戏刚下过某张舰船美术'),
    cut('const startupFailed =', 'void (async () => {'),
    'webview = createGameView(); globalThis.fail = startupFailed',
  ].join('\n')
  vm.runInNewContext(transformSync(code, { loader: 'ts' }).code, scope)
  return {
    visible: () => overlayClasses.has('visible'),
    title: () => nodes['#overlay-title'].textContent,
    reloads: () => reloads,
    invoked,
    settleOn: (url) => { liveUrl = url; handlers.get('did-stop-loading').forEach((fn) => fn()); timers.splice(0).forEach((fn) => fn()) },
    retry: () => clicks.forEach((fn) => fn()),
    showStartupFailure: () => scope.fail('装配', new Error('夹具')),
    fire: (name, event) => handlers.get(name).forEach((fn) => fn(event)),
    bootstrapFailed: () => ipc.get('kuma:game-load-error')({}, { kind: 'load', description: 'net::ERR_CONNECTION_REFUSED', url: 'https://osapi.games.dmm.com/gadgets/js/rpc.js' }),
    gameTraffic: () => traffic.get('network.on.request')(),
  }
}

test('加载故障浮层不被随后的 dom-ready 收掉，新页面落定或游戏通信到来才收', () => {
  const ui = mountGameOverlay()
  // Electron 43 实测：整页连不上时 did-fail-load 在前、错误页的 dom-ready 在后，且没有 did-navigate
  ui.fire('did-fail-load', { errorCode: -102, errorDescription: 'ERR_CONNECTION_REFUSED', validatedURL: 'https://play.games.dmm.com/game/kancolle', isMainFrame: true })
  ui.fire('dom-ready')
  assert.equal(ui.visible(), true)
  ui.fire('did-navigate')
  assert.equal(ui.visible(), false)

  // 外框脚本很快失败：故障报在 dom-ready 之前
  ui.bootstrapFailed()
  ui.fire('dom-ready')
  assert.equal(ui.visible(), true)
  ui.gameTraffic()
  assert.equal(ui.visible(), false)

  // 已经进游戏后，零星失败不再盖住画面
  ui.bootstrapFailed()
  ui.fire('did-fail-load', { errorCode: -118, errorDescription: 'ERR_CONNECTION_TIMED_OUT', validatedURL: 'https://osapi.games.dmm.com/gadgets/ifr', isMainFrame: false })
  assert.equal(ui.visible(), false)
})

test('「启动失败」说明不被页面落定、游戏通信收掉，也不被加载故障顶掉，只由「重试」收', () => {
  const ui = mountGameOverlay()
  ui.showStartupFailure()
  ui.fire('did-navigate')
  ui.bootstrapFailed()
  ui.fire('did-fail-load', { errorCode: -106, errorDescription: 'ERR_INTERNET_DISCONNECTED', validatedURL: 'https://play.games.dmm.com/game/kancolle', isMainFrame: true })
  ui.gameTraffic()
  assert.equal(ui.visible(), true)
  assert.equal(ui.title(), '启动失败：装配')
  ui.retry()
  assert.equal(ui.visible(), false)
  assert.equal(ui.reloads(), 1)
  ui.fire('did-navigate')
  ui.bootstrapFailed()
  assert.equal(ui.title(), '游戏页面加载失败')
})

test('停在 DMM 区域限制页时报出来，「重试」回到配置的游戏页而不是重载限制页', () => {
  const ui = mountGameOverlay()
  ui.settleOn('https://play.games.dmm.com/game/kancolle')
  assert.equal(ui.visible(), false)
  ui.settleOn('https://www.dmm.com/netgame/foreign/')
  assert.equal(ui.title(), 'DMM 区域限制')
  ui.retry()
  assert.deepEqual(ui.invoked, ['yu:reload-game-url'])
  assert.equal(ui.reloads(), 0)
})

test('证书失败随后又报的那次加载失败，仍按证书说明', () => {
  const ui = mountGameOverlay()
  ui.fire('did-fail-load', { errorCode: -202, errorDescription: 'ERR_CERT_AUTHORITY_INVALID', validatedURL: 'https://play.games.dmm.com/game/kancolle', isMainFrame: true })
  assert.equal(ui.title(), '游戏页面证书校验失败')
})

// ---- ④ 旧登录脚本与缓存修复 ----

const mountLoadWatch = ({ version = '1.0.0-beta.49', clearFails = false } = {}) => {
  const store = new Map()
  const cleared = []
  const sent = []
  const listeners = {}
  const filters = {}
  const dropped = []
  const frames = [{ send: (channel) => dropped.push(channel) }, { send: () => { throw new Error('帧已销毁') } }, { send: (channel) => dropped.push(channel) }]
  const watch = loadMainModule('game-load-watch', {
    electron: {
      app: { getVersion: () => version },
      webContents: { fromId: (id) => (id === 7 ? { isDestroyed: () => false, mainFrame: { framesInSubtree: frames } } : undefined) },
      session: {
        defaultSession: {
          clearData: async (options) => { cleared.push(options); if (clearFails) throw new Error('夹具') },
          webRequest: {
            onErrorOccurred: (filter, fn) => { listeners.error = fn; filters.error = [...filter.urls] },
            onCompleted: (filter, fn) => { listeners.completed = fn; filters.completed = [...filter.urls] },
          },
        },
      },
    },
    './config': { get: (key) => store.get(key), set: (key, value) => store.set(key, value) },
  })
  const win = { isDestroyed: () => false, webContents: { isDestroyed: () => false, send: (_channel, issue) => sent.push({ ...issue }) } }
  watch.installGameLoadWatch(win, () => 7)
  return { watch, cleared, sent, listeners, filters, dropped }
}
const settled = () => new Promise((resolve) => setImmediate(resolve))
const relay = { webContentsId: 7, resourceType: 'xhr', statusCode: 401, url: 'https://osapi.games.dmm.com/gadgets/makeRequest?st=secret' }

test('登录请求因未签名被拒：只清登录脚本那一个源的缓存，再报登录脚本过期', async () => {
  const { cleared, sent, listeners, filters, dropped } = mountLoadWatch()
  listeners.completed(relay)
  await settled()
  // 内存里那份也要清，否则点「重试」仍是旧脚本；某一帧已销毁不影响其余帧
  assert.deepEqual(dropped, ['kuma:drop-memory-cache', 'kuma:drop-memory-cache'])
  assert.match(read('assets/preload/webview-preload.js'), /ipcRenderer\.on\('kuma:drop-memory-cache', \(\) => webFrame\.clearCache\(\)\)/)
  // 过滤串写错时监听器根本收不到，判据再对也没用
  const covered = (kind, url) => filters[kind].some((pattern) => new RegExp(`^${pattern.split('*').map((s) => s.replace(/[.?/]/g, '\\$&')).join('.*')}$`).test(url))
  for (const url of [relay.url, 'https://osapi.games.dmm.com/gadgets/js/rpc.js?c=1', 'https://w00g.kancolle-server.com/gadget_html5/js/kcs_login.js']) {
    assert.ok(covered('completed', url) && covered('error', url), url)
  }
  assert.ok(covered('completed', 'https://w09s.kancolle-server.com/kcs2/index.php?api_root=/kcsapi'))
  assert.deepEqual(JSON.parse(JSON.stringify(cleared)), [{ dataTypes: ['cache'], origins: ['https://w00g.kancolle-server.com'] }])
  assert.deepEqual(sent, [{ kind: 'login-script', description: 'HTTP 401', url: 'https://osapi.games.dmm.com/gadgets/makeRequest' }])
  assert.equal(formatGameLoadOverlay(sent[0]).title, '登录脚本已过期')

  // 浏览窗里的同名请求、成功响应都不算
  listeners.completed({ ...relay, webContentsId: 8 })
  listeners.completed({ ...relay, statusCode: 200 })
  await settled()
  assert.equal(cleared.length, 1)
  assert.equal(sent.length, 1)
})

test('缓存没清成时不谎称已清除，按普通加载故障报', async (t) => {
  t.mock.method(console, 'warn', () => {})
  const { sent, listeners } = mountLoadWatch({ clearFails: true })
  listeners.completed(relay)
  await settled()
  assert.deepEqual(sent.map((issue) => issue.kind), ['load'])
})

test('外框脚本回 403 也报出来，不再静默白屏', () => {
  const { cleared, sent, listeners } = mountLoadWatch()
  listeners.completed({ webContentsId: 7, resourceType: 'script', statusCode: 403, url: 'https://w00g.kancolle-server.com/gadget_html5/js/kcs_login.js' })
  assert.deepEqual(sent, [{ kind: 'load', description: 'HTTP 403', url: 'https://w00g.kancolle-server.com/gadget_html5/js/kcs_login.js' }])
  // 登录请求断线或回 5xx 同样会停在白屏
  listeners.completed({ ...relay, statusCode: 503 })
  listeners.error({ webContentsId: 7, resourceType: 'xhr', error: 'net::ERR_TIMED_OUT', url: relay.url })
  assert.deepEqual(sent.slice(1).map((issue) => issue.description), ['HTTP 503', 'net::ERR_TIMED_OUT'])
  assert.equal(cleared.length, 0)
})

test('每个版本首次启动清一次旧登录脚本，清成才记账', async (t) => {
  t.mock.method(console, 'warn', () => {})
  const ok = mountLoadWatch()
  await ok.watch.refreshLoginScriptsOnUpgrade()
  await ok.watch.refreshLoginScriptsOnUpgrade()
  assert.equal(ok.cleared.length, 1)

  const failing = mountLoadWatch({ clearFails: true })
  await failing.watch.refreshLoginScriptsOnUpgrade()
  await failing.watch.refreshLoginScriptsOnUpgrade()
  assert.equal(failing.cleared.length, 2)
})

test('缓存修复：下次启动凭标记删缓存目录，玩家的东西一件不动，没标记不动手', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kuma-cache-clear-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  for (const name of ['Cache/Cache_Data', 'Code Cache', 'GPUCache', 'Network', 'voice-archive']) {
    fs.mkdirSync(path.join(dir, name), { recursive: true })
    fs.writeFileSync(path.join(dir, name, 'x'), 'x')
  }
  const source = read('src/main/yu.ts')
  const dirs = /export const CACHE_DIRS = (\[[^\]]*\])/.exec(source)[1]
  const start = source.indexOf('export const clearPendingCaches =')
  const body = source.slice(start, source.indexOf("app.on('will-quit'", start)).replace('export ', '')
  const handlerAt = source.indexOf("ipcMain.handle('yu:clear-cache-restart'")
  const handler = source.slice(handlerAt, source.indexOf("ipcMain.handle('yu:relaunch'", handlerAt))
  const markerAt = source.indexOf('const CACHE_CLEAR_MARKER =')
  const markerLine = source.slice(markerAt, source.indexOf('\n', markerAt))
  const steps = []
  const crashes = []
  let disk = fs
  const { run, press } = new Function('fs', 'path', 'APPDATA_PATH', 'CACHE_DIRS', 'console', 'appendCrash', 'app', 'ipcMain',
    `${transformSync(`${markerLine}\n${body}\n${handler}`, { loader: 'ts' }).code}; return { run: clearPendingCaches, press: ipcMain.press }`,
  )(new Proxy({}, { get: (_t, key) => disk[key] }), path, dir, vm.runInNewContext(dirs), { log: () => {} }, (entry) => crashes.push(entry.message),
    { relaunch: () => steps.push('relaunch'), quit: () => steps.push('quit') },
    { handle(_channel, fn) { this.press = fn } })

  run()
  assert.ok(fs.existsSync(path.join(dir, 'Cache', 'Cache_Data', 'x')))
  press()
  assert.deepEqual(steps, ['relaunch', 'quit'])
  run()
  assert.deepEqual(fs.readdirSync(dir).sort(), ['Network', 'voice-archive'])
  assert.deepEqual(crashes, [])

  // 标记被别的程序占住：记一条就走，绝不能抛出去让 kuma 起不来
  press()
  disk = { ...fs, existsSync: fs.existsSync, rmSync: () => { throw new Error('EPERM') } }
  assert.doesNotThrow(run)
  assert.equal(crashes.length, 1)

  // 必须在拿到单实例锁之后、app ready 之前：早了会删到正在用的实例，晚了文件已被 Chromium 占住
  const main = read('src/main/index.ts')
  const at = (needle) => { const i = main.indexOf(needle); assert.ok(i > 0, needle); return i }
  assert.ok(at('app.requestSingleInstanceLock()') < at('  clearPendingCaches()'))
  assert.ok(at('  clearPendingCaches()') < at("app.on('ready'"))
})
