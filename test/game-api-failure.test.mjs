// 游戏 API 没拿到正常结果（玩家看到的「猫」）时，广播器要留一行能区分三种情形的记录：
// 没收到响应 / HTTP 状态不对、响应体解析不了、服务器回了 api_result≠1。
// 2026-12-09 他报「这几天战斗结算、进夜战猫得特别厉害」，账本只存成功报文，三种情形一样都看不见。
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import vm from 'node:vm'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { transformSync } from 'esbuild'

const require = createRequire(import.meta.url)
const { installXhrHack } = require('../assets/preload/xhr-hack.js')
const root = fileURLToPath(new URL('..', import.meta.url))

const loadBroadcaster = () => {
  const handlers = new Map()
  const module = { exports: {} }
  vm.runInNewContext(fs.readFileSync(path.join(root, 'dist', 'main', 'game-api-broadcaster.js'), 'utf8'), {
    module, exports: module.exports, URL, console,
    require: (id) => {
      if (id === 'electron') return { ipcMain: { on: (channel, handler) => handlers.set(channel, handler) } }
      if (id === './env') return { ROOT: root }
      if (id === './game-sender') return { isGameApiSender: async () => true }
      if (['fs', 'path', 'url', 'events', 'querystring'].includes(id)) return require(id)
      throw new Error(`unexpected require ${id}`)
    },
  })
  const broadcaster = module.exports
  const failures = [], responses = []
  broadcaster.on('network.failure', (detail) => failures.push(detail))
  broadcaster.on('network.on.response', (...args) => responses.push(args))
  const api = (pathname) => [undefined, pathname, `https://203.104.209.71${pathname}`]
  return { broadcaster, failures, responses, api }
}

test('没收到响应（状态 0）与 HTTP 错误各记一行，并写明距上一条成功 API 多久', () => {
  const { broadcaster, failures, responses, api } = loadBroadcaster()
  broadcaster.sendResponse('POST', api('/kcsapi/api_req_practice/midnight_battle'), 'api_token=secret', '', 'text', 0)
  assert.equal(failures.length, 1)
  assert.match(failures[0], /^\/kcsapi\/api_req_practice\/midnight_battle 没收到响应（断线、超时或请求被中止）/)
  assert.match(failures[0], /本次启动还没有成功的 API/)
  broadcaster.sendResponse('POST', api('/kcsapi/api_req_practice/battle'), 'api_token=secret', 'svdata={"api_result":1,"api_result_msg":"成功","api_data":{}}', 'text', 200)
  broadcaster.sendResponse('POST', api('/kcsapi/api_req_practice/battle_result'), 'api_token=secret', '<html>502</html>', 'text', 502)
  assert.equal(failures.length, 2)
  assert.match(failures[1], /^\/kcsapi\/api_req_practice\/battle_result HTTP 状态 502 · /)
  assert.match(failures[1], /距上一条成功 API \d+\.\ds（\/kcsapi\/api_req_practice\/battle）/)
  assert.equal(responses.length, 1, '失败的那两条不进记账')
  assert.ok(failures.every((line) => !line.includes('secret') && !line.includes('203.104')), '不记 post、不记地址')
})

test('服务器回 api_result≠1：记下代码与说明，报文照旧交给记账那一层自己挡', () => {
  const { broadcaster, failures, responses, api } = loadBroadcaster()
  broadcaster.sendResponse('POST', api('/kcsapi/api_port/port'), '', 'svdata={"api_result":1,"api_result_msg":"成功","api_data":{}}', 'text', 200)
  broadcaster.sendResponse('POST', api('/kcsapi/api_req_sortie/battleresult'), '',
    'svdata={"api_result":201,"api_result_msg":"申し訳ありませんがブラウザを再起動し再ログインしてください。"}', 'text', 200)
  assert.equal(failures.length, 1)
  assert.match(failures[0], /^\/kcsapi\/api_req_sortie\/battleresult 返回 api_result=201（申し訳ありませんがブラウザを再起動し再ログインしてください。）/)
  assert.match(failures[0], /（\/kcsapi\/api_port\/port）$/)
  assert.equal(responses.length, 2)
  // 失败的那条不算「上一条成功」
  broadcaster.sendResponse('POST', api('/kcsapi/api_req_map/next'), '', '', 'text', 0)
  assert.match(failures[1], /（\/kcsapi\/api_port\/port）$/)
})

test('状态 200 但响应体解析不了也记；游戏资源路径的失败不记', () => {
  const { broadcaster, failures, api } = loadBroadcaster()
  broadcaster.sendResponse('POST', api('/kcsapi/api_req_sortie/battleresult'), '', 'svdata={"api_result":1,', 'text', 200)
  assert.equal(failures.length, 1)
  assert.match(failures[0], /^\/kcsapi\/api_req_sortie\/battleresult 响应体解析不了/)
  broadcaster.sendResponse('GET', api('/kcs2/resources/ship/full/0001_1234.json'), '', '', 'text', 404)
  broadcaster.sendResponse('GET', api('/kcs2/resources/ship/full/0001_1234.json'), '', '', 'text', 0)
  assert.equal(failures.length, 1)
})

test('主进程把广播器的失败行写进 perf.log（game-api-failure）', () => {
  const source = fs.readFileSync(path.join(root, 'src', 'main', 'mg', 'index.ts'), 'utf8').replace(/\r\n/g, '\n')
  const start = source.indexOf("broadcaster.addListener('network.failure'")
  assert.ok(start >= 0)
  const end = source.indexOf('\n})', start) + 3
  let listener
  const written = []
  vm.runInNewContext(transformSync(source.slice(start, end), { loader: 'ts' }).code, {
    broadcaster: { addListener: (channel, fn) => { assert.equal(channel, 'network.failure'); listener = fn } },
    appendPerf: (...args) => written.push(args),
  })
  listener('/kcsapi/api_req_practice/midnight_battle 没收到响应（断线、超时或请求被中止） · 本次启动还没有成功的 API')
  listener(undefined)
  assert.deepEqual(written, [['main', 'game-api-failure', '/kcsapi/api_req_practice/midnight_battle 没收到响应（断线、超时或请求被中止） · 本次启动还没有成功的 API']])
})

test('说明文字压成一行、按整字截断；状态不是整数写「未知」', () => {
  const { broadcaster, failures, api } = loadBroadcaster()
  // 报文里是 JSON 转义的 \n（两个字符），解码后才是真换行
  const long = JSON.stringify('第一行\n第二行' + '猫'.repeat(100)).slice(1, -1)
  broadcaster.sendResponse('POST', api('/kcsapi/api_port/port'), '', `{"api_result":100,"api_result_msg":"${long}"}`, 'text', 200)
  assert.equal(failures.length, 1)
  const msg = /api_result=100（(.*)）/.exec(failures[0])[1]
  assert.ok(!/\s{2}|\n/.test(msg))
  assert.equal(Array.from(msg).length, 80)
  assert.ok(msg.startsWith('第一行 第二行猫'))
  broadcaster.sendResponse('POST', api('/kcsapi/api_port/port'), '', '', 'text', 'x'.repeat(5000))
  assert.match(failures[1], /^\/kcsapi\/api_port\/port HTTP 状态未知 · /)
})

// 真实的桥：断线 / 超时时浏览器把 responseURL 清成空串、status 0。走一遍游戏页的 XHR 钩子，
// 确认失败的这一次带着请求路径交给了桥，再交给广播器记下来
const mountHook = () => {
  const toBridge = []
  class NativeXHR {
    constructor() { this.listeners = {}; this.readyState = 0; this.responseType = ''; this.status = 0; this.responseURL = '' }
    addEventListener(type, callback) { (this.listeners[type] ??= []).push(callback) }
    dispatch(type) { for (const callback of this.listeners[type] ?? []) callback.call(this) }
    open() { this.readyState = 1 }
    send() {}
    get response() { return '' }
    get responseText() { return '' }
    get responseXML() { return null }
    fail(events) { this.readyState = 4; this.status = 0; this.responseURL = ''; for (const type of events) this.dispatch(type) }
    succeed(url) { this.readyState = 4; this.status = 200; this.responseURL = url; for (const type of ['readystatechange', 'load', 'loadend']) this.dispatch(type) }
  }
  const window = { XMLHttpRequest: NativeXHR, location: { href: 'https://203.104.209.71/kcs2/index.php' },
    kumaPreloadBridge: {
      sendRequest: (...args) => toBridge.push(['request', ...args]),
      sendResponse: (...args) => toBridge.push(['response', ...args]),
      sendError: (...args) => toBridge.push(['error', ...args]),
    } }
  vm.runInNewContext(`(${installXhrHack.toString()})()`, { window, URL, console })
  return { window, toBridge }
}

for (const [label, events] of [['断线（error + loadend）', ['readystatechange', 'error', 'loadend']], ['超时（只有 timeout + loadend）', ['readystatechange', 'timeout', 'loadend']]]) {
  test(`游戏页钩子：${label}的那一次带着请求路径交给桥，广播器记成「没收到响应」`, () => {
    const { window, toBridge } = mountHook()
    const xhr = new window.XMLHttpRequest()
    xhr.open('POST', '/kcsapi/api_req_practice/midnight_battle', true)
    xhr.send('api_token=secret&api_verno=1')
    xhr.fail(events)
    const responses = toBridge.filter(([kind]) => kind === 'response')
    assert.equal(responses.length, 1)
    const [, method, pathname, responseURL, request, response, responseType, status] = responses[0]
    assert.equal(pathname, '/kcsapi/api_req_practice/midnight_battle')
    assert.equal(responseURL, 'https://203.104.209.71/kcsapi/api_req_practice/midnight_battle')
    assert.equal(status, 0)
    const { broadcaster, failures } = loadBroadcaster()
    broadcaster.sendResponse(method, [undefined, pathname, responseURL], request, response, responseType, status)
    assert.equal(failures.length, 1)
    assert.match(failures[0], /^\/kcsapi\/api_req_practice\/midnight_battle 没收到响应/)
    assert.ok(!failures[0].includes('secret'))
  })
}

test('游戏页钩子：成功的那一次照旧上报浏览器给的 responseURL，不换成请求地址', () => {
  const { window, toBridge } = mountHook()
  const xhr = new window.XMLHttpRequest()
  xhr.open('POST', '/kcsapi/api_port/port', true)
  xhr.send('api_token=secret')
  xhr.succeed('https://203.104.209.72/kcsapi/api_port/port')
  const response = toBridge.find(([kind]) => kind === 'response')
  assert.deepEqual(response.slice(1, 4), ['POST', '/kcsapi/api_port/port', 'https://203.104.209.72/kcsapi/api_port/port'])
})
