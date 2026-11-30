// 重开后回放回母港之后的入渠与用桶（维护者 2026-11-30 报「我刚刚退出前用桶修好了瑞凤，但是现在登录还没进游戏之前回到了瑞凤还是受伤状态」）：
// 舰娘耐久只随 port 快照恢复；在入渠页入渠、对在渠舰用桶后不回母港就退出，重开时这几下全丢。
// 这里把 ledger.ts 的 loadDockMutationsSince 原样切出来对着内存库跑真 SQL，再拿完整 store 照 rehydrate 的顺序回放
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createRequire } from 'node:module'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'

import { buildSync } from 'esbuild'

const require = createRequire(import.meta.url)
const root = fileURLToPath(new URL('..', import.meta.url))
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8').replace(/\r\n/g, '\n')
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kuma-dock-replay-'))
const compile = (name, contents, resolveDir) => {
  const outfile = path.join(dir, `${name}.cjs`)
  buildSync({ stdin: { contents, loader: 'ts', resolveDir }, outfile, bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent' })
  return require(outfile)
}

const ledgerSource = read('src/main/mg/ledger.ts')
const from = ledgerSource.indexOf('  loadDockMutationsSince = ')
const to = ledgerSource.indexOf('\n  /**', from)
assert.ok(from >= 0 && to > from, 'ledger.ts 里找不到 loadDockMutationsSince，这条测试的锚点要跟着改')
const { make } = compile('dock-ledger', `class Q {\n  constructor(public db: any) {}\n${ledgerSource.slice(from, to)}\n}\nexport const make = (db: any) => new Q(db)\n`, root)

// 完整 store；只隔离持久化、资源包和语音记录，测试不打开应用数据
const storeSource = read('src/main/mg/store.ts')
const isolated = storeSource
  .replace("import ledger from './ledger'", 'const ledger = {}')
  .replace("import { getLode } from '../lode'", 'const getLode = () => null')
  .replace("import { recordAbyssVoiceSightings } from '../abyss-voice-sightings'", 'const recordAbyssVoiceSightings = () => {}')
assert.notEqual(isolated, storeSource)
const loadStore = (name) => compile(name, isolated, path.join(root, 'src/main/mg'))
test.after(() => fs.rmSync(dir, { recursive: true, force: true }))

const wrap = (data) => JSON.stringify({ api_result: 1, api_data: data })
const ndockBody = (docks) => [1, 2, 3, 4].map((id) => ({ api_id: id, api_ship_id: docks[id]?.[0] ?? 0, api_complete_time: docks[id]?.[1] ?? 0, api_state: docks[id] ? 1 : 0 }))

const seed = () => {
  const db = new DatabaseSync(':memory:')
  db.exec(`CREATE TABLE events (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, method TEXT, path TEXT NOT NULL,
    body TEXT, post_body TEXT, secretary_mst INTEGER)`)
  const insert = db.prepare('INSERT INTO events (ts, method, path, body, post_body) VALUES (?, ?, ?, ?, ?)')
  insert.run(90, 'POST', '/kcsapi/api_req_nyukyo/start', wrap(null), JSON.stringify({ api_ship_id: '7', api_highspeed: '1', api_ndock_id: '2' }))
  insert.run(100, 'POST', '/kcsapi/api_port/port', null, '{}')
  insert.run(150, 'POST', '/kcsapi/api_req_nyukyo/start', wrap(null), JSON.stringify({ api_ship_id: '939', api_highspeed: '0', api_ndock_id: '1' }))
  insert.run(150, 'POST', '/kcsapi/api_get_member/ndock', wrap(ndockBody({ 1: [939, 999_999] })), '{}')
  insert.run(152, 'POST', '/kcsapi/api_req_kaisou/lock', wrap({ api_locked: 1 }), JSON.stringify({ api_slotitem_id: '3' }))
  insert.run(155, 'POST', '/kcsapi/api_req_nyukyo/start', null, JSON.stringify({ api_ship_id: '25', api_highspeed: '0', api_ndock_id: '2' }))
  insert.run(160, 'POST', '/kcsapi/api_req_nyukyo/speedchange', wrap(null), JSON.stringify({ api_ndock_id: '1' }))
  return db
}

test('只取 port 之后的入渠开始、用桶、入渠表三类，按时间（同刻按入账顺序）给出解开的报文与请求参数', () => {
  const rows = make(seed()).loadDockMutationsSince(100)
  assert.deepEqual(rows.map((r) => [r.ts, r.path.replace('/kcsapi/', '')]), [
    [150, 'api_req_nyukyo/start'],
    [150, 'api_get_member/ndock'],
    [160, 'api_req_nyukyo/speedchange'],
  ])
  assert.equal(rows[0].post.api_ship_id, '939')
  assert.equal(rows[1].body[0].api_ship_id, 939, 'api_data 解开了')
  assert.deepEqual(make(seed()).loadDockMutationsSince(0), [], '没有 port 快照就不回放')
})

const ship = (id, nowhp, maxhp) => ({
  api_id: id, api_ship_id: 555, api_lv: 99, api_exp: [0, 0], api_nowhp: nowhp, api_maxhp: maxhp, api_cond: 30,
  api_fuel: 10, api_bull: 10, api_ndock_time: nowhp < maxhp ? 600_000 : 0, api_ndock_item: [12, 30], api_slot: [], api_onslot: [],
})
const portBody = () => ({
  api_material: [1000, 1000, 1000, 1000, 5, 20, 30, 40],
  api_ship: [ship(939, 20, 40), ship(25, 30, 50), ship(7, 10, 30)],
  api_deck_port: [{ api_id: 1, api_name: '第1艦隊', api_mission: [0, 0, 0, 0], api_ship: [939, 25, 7, -1, -1, -1] }],
  api_ndock: ndockBody({}),
})

test('照 rehydrate 的顺序回放：port 之后入渠、再对在渠舰用桶，重开时是修好的样子；只入渠没用桶的照旧在渠', () => {
  const store = loadStore('store-a')
  store.handle('/kcsapi/api_port/port', portBody(), {}, 100)
  assert.equal(store.getState().player.ships[939].nowhp, 20, '只回放 port 时是受伤的（就是他看到的样子）')
  const db = seed()
  db.prepare('INSERT INTO events (ts, method, path, body, post_body) VALUES (?, ?, ?, ?, ?)')
    .run(156, 'POST', '/kcsapi/api_get_member/ndock', wrap(ndockBody({ 1: [939, 999_999], 2: [25, 888_888] })), '{}')
  db.prepare('INSERT INTO events (ts, method, path, body, post_body) VALUES (?, ?, ?, ?, ?)')
    .run(155, 'POST', '/kcsapi/api_req_nyukyo/start', wrap(null), JSON.stringify({ api_ship_id: '25', api_highspeed: '0', api_ndock_id: '2' }))
  for (const e of make(db).loadDockMutationsSince(100)) store.handle(e.path, e.body, e.post, e.ts)
  const p = store.getState().player
  assert.equal(p.ships[939].nowhp, 40, '用桶修好了')
  assert.ok(p.ships[939].cond >= 40)
  assert.equal(p.ndocks.find((d) => d.id === 1).shipId, 0, '1 号渠空出来了')
  assert.equal(p.ships[25].nowhp, 30, '只入渠没用桶：还是受伤')
  assert.equal(p.ndocks.find((d) => d.id === 2).shipId, 25, '在 2 号渠里')
  assert.equal(p.materials[5], 19, '桶扣了一个')
  assert.equal(p.ships[7].nowhp, 10, 'port 之前那一下不回放（port 本身已经是那之后的样子）')
})

test('开桶入渠（api_highspeed 1）：当场满血', () => {
  const store = loadStore('store-b')
  store.handle('/kcsapi/api_port/port', portBody(), {}, 100)
  store.handle('/kcsapi/api_req_nyukyo/start', null, { api_ship_id: '7', api_highspeed: '1', api_ndock_id: '3' }, 120)
  assert.equal(store.getState().player.ships[7].nowhp, 30)
})

test('rehydrate 接上了：以 port 快照的时刻为界取入渠与用桶，排进同一条按时间的回放，照游戏报文交给 store', () => {
  const main = read('src/main/mg/index.ts')
  const body = main.slice(main.indexOf('export const rehydrate = () =>'))
  assert.match(body, /if \(apiPath === '\/kcsapi\/api_port\/port'\) portTs = snapshot\.ts/)
  assert.match(body, /const dockMutations = ledger\.loadDockMutationsSince\(portTs\)/)
  assert.match(body, /run: \(\) => store\.handle\(event\.path, event\.body, event\.post, event\.ts\)/)
  assert.ok(body.indexOf('loadDockMutationsSince(portTs)') < body.indexOf('replay.sort('), '在排序回放之前排进去')
})
