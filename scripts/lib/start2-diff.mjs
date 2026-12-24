// 两份 api_start2 主数据的对比：官方一次更新到底改了什么。纯函数，读写与网络在 scripts/start2-archive.mjs。
//
// 只摆事实，不下判断，而且**主数据里每一张表都比**：没在下面登记叫法的表照样报，只是直接写表名。
// 三类东西单独拎出来，因为它们不会让任何代码报错：
//  · **字段整列出现 / 消失**：2026-12-18 那次更新撤掉了改造表的 api_boiler_count，代码按 0 读，
//    界面上大和改二的「缶×2」就没了，直到有人看见；
//  · **配曲**：季节换曲、活动图撤场后，旧值在主数据里再也查不到；
//  · **立绘 / 语音换版号**（shipgraph.api_version 的第 1、2 位）：官方换季只换文件不发公告，
//    名单可以拿来核对季节立绘、季节语音收没收全。第 3 位（母港语音）几乎每次全员一起变，不报。

const isRows = (value) => Array.isArray(value) && value.some((row) => row && typeof row === 'object' && 'api_id' in row)
const rowsOf = (data, key) => (Array.isArray(data?.[key]) ? data[key] : [])

/** 键的先后不算差别：存档那边落盘前把键排过序，本机快照保持游戏下发的原样 */
const canonical = (value) => {
  if (Array.isArray(value)) return value.map(canonical)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]))
}
const same = (a, b) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b))

const TITLES = {
  api_mst_ship: '舰船',
  api_mst_shipupgrade: '改造素材',
  api_mst_slotitem: '装备',
  api_mst_useitem: '道具',
  api_mst_stype: '舰种',
  api_mst_slotitem_equiptype: '装备类别',
  api_mst_equip_ship: '可装备（按舰）',
  api_mst_equip_exslot_ship: '补强增设可装备（按装备）',
  api_mst_equip_limit_exslot: '补强增设排除的类别（按舰）',
  api_mst_maparea: '海域区',
  api_mst_mapinfo: '海图',
  api_mst_mapbgm: '海图配曲',
  api_mst_mission: '远征',
  api_mst_bgm: '母港曲',
  api_mst_furniture: '家具',
  api_mst_payitem: '付费道具',
  api_mst_item_shop: '道具商店',
  api_mst_const: '常量',
}
const SHIPGRAPH = 'api_mst_shipgraph'

/** 逐行报会淹掉别的内容的字段：家具每次更新都轮换上架标志 */
const NOISY = { api_mst_furniture: ['api_version', 'api_saleflg'] }

/** 改造表同一个目标舰可以有两行（正向改造与往复改装），要连出发舰一起认 */
const keyOf = (table, row) =>
  table === 'api_mst_shipupgrade' ? `${row?.api_id}/${row?.api_current_ship_id}` : `${row?.api_id}`

const nameOf = (row) => `${row?.api_name ?? row?.api_title ?? ''}`.trim()

const diffRows = (table, prev, next, skip) => {
  const before = new Map(prev.map((row) => [keyOf(table, row), row]))
  const after = new Map(next.map((row) => [keyOf(table, row), row]))
  const item = (row) => ({ id: Number(row.api_id), name: nameOf(row), row })
  const added = []
  const removed = []
  const changed = []
  for (const [key, row] of after) {
    const old = before.get(key)
    if (!old) {
      added.push(item(row))
      continue
    }
    const fields = {}
    // 整列出现 / 消失的字段归「表与字段」，不在每一行上重复报；只有个别行多了少了的照样算改动
    for (const field of new Set([...Object.keys(old), ...Object.keys(row)])) {
      if (skip.has(field) || same(old[field], row[field])) continue
      fields[field] = [old[field] ?? null, row[field] ?? null]
    }
    if (Object.keys(fields).length) changed.push({ id: Number(row.api_id), name: nameOf(row), fields })
  }
  for (const [key, row] of before) if (!after.has(key)) removed.push(item(row))
  return { added, removed, changed }
}

const fieldsOf = (rows) => new Set(rows.flatMap((row) => Object.keys(row ?? {})))

/** 表与字段层面的出现 / 消失。有一边是空表就不比字段：空表没有字段可言 */
const diffShape = (prev, next) => {
  const out = []
  for (const table of new Set([...Object.keys(prev), ...Object.keys(next)])) {
    if (!(table in next)) out.push({ table, field: null, gone: true })
    else if (!(table in prev)) out.push({ table, field: null, gone: false })
    else if (isRows(prev[table]) && isRows(next[table])) {
      const before = fieldsOf(prev[table])
      const after = fieldsOf(next[table])
      for (const field of before) {
        if (after.has(field)) continue
        const nonzero = prev[table].filter((row) => row?.[field]).map((row) => Number(row.api_id))
        out.push({ table, field, gone: true, nonzero })
      }
      for (const field of after) if (!before.has(field)) out.push({ table, field, gone: false })
    }
  }
  return out
}

/** 按键存放的对象表（谁能装什么、常量、商店） */
const diffKeyed = (prev, next) => ({
  added: Object.keys(next).filter((key) => !(key in prev)),
  removed: Object.keys(prev).filter((key) => !(key in next)),
  changed: Object.keys(next)
    .filter((key) => key in prev && !same(prev[key], next[key]))
    .map((key) => ({ key, from: prev[key], to: next[key] })),
})

/** 立绘表：换版、换文件名、换坐标分开列名单，不逐字段铺开 */
const diffShipgraph = ({ added, removed, changed }) => {
  const having = (test) => changed.filter(({ fields }) => test(fields)).map(({ id }) => id)
  const versionChanged = (index) => having(({ api_version: pair }) => pair && pair[0]?.[index] !== pair[1]?.[index])
  return {
    added: added.map(({ id }) => id),
    removed: removed.map(({ id }) => id),
    art: versionChanged(0),
    voice: versionChanged(1),
    renamed: having((fields) => 'api_filename' in fields),
    moved: having((fields) => Object.keys(fields).some((field) => field !== 'api_version' && field !== 'api_filename')),
  }
}

export const diffStart2 = (prev, next) => {
  const shape = diffShape(prev, next)
  const tables = {}
  const keyed = {}
  const lists = {}
  let graph = { added: [], removed: [], art: [], voice: [], renamed: [], moved: [] }
  for (const table of new Set([...Object.keys(TITLES), ...Object.keys(prev), ...Object.keys(next)])) {
    // 整张表出现 / 消失已经在 shape 里
    if (!(table in prev) || !(table in next)) continue
    const [before, after] = [prev[table], next[table]]
    if (isRows(before) || isRows(after)) {
      const skip = new Set([...(NOISY[table] ?? []), ...shape.filter((entry) => entry.table === table).map((entry) => entry.field)])
      const rows = diffRows(table, rowsOf(prev, table), rowsOf(next, table), skip)
      if (table === SHIPGRAPH) graph = diffShipgraph(rows)
      else tables[table] = rows
    } else if (Array.isArray(before) && Array.isArray(after)) {
      lists[table] = {
        added: after.filter((value) => !before.some((old) => same(old, value))),
        removed: before.filter((value) => !after.some((now) => same(now, value))),
      }
    } else keyed[table] = diffKeyed(before ?? {}, after ?? {})
  }
  return { shape, tables, keyed, lists, graph }
}

const LIST_LIMIT = 40
const mapCode = (id) => `${Math.floor(id / 10)}-${id % 10}`
const bgmRow = (row) => [row.api_moving_bgm ?? 0, ...(row.api_map_bgm ?? []), ...(row.api_boss_bgm ?? [])].join('/')
const brief = (value) => {
  const text = JSON.stringify(value) ?? 'null'
  return text.length > 400 ? `${text.slice(0, 400)}…` : text
}

/** 拼成给人看的几段；`all` 时名单不截断 */
export const formatStart2Diff = (diff, next, { all = false } = {}) => {
  const limit = all ? Infinity : LIST_LIMIT
  const listOf = (items) => `${items.slice(0, limit).join('、')}${items.length > limit ? ` … 共 ${items.length}` : ''}`
  const ships = new Map(rowsOf(next, 'api_mst_ship').map((row) => [Number(row.api_id), row]))
  const shipLabel = (id) => `${id} ${nameOf(ships.get(Number(id)))}`.trim()
  const lines = []
  const push = (title, body) => {
    const kept = body.filter(Boolean)
    if (kept.length) lines.push(`【${title}】`, ...kept.map((line) => `  ${line}`), '')
  }
  const titleOf = (table) => TITLES[table] ?? table
  const byShip = new Set(['api_mst_equip_ship', 'api_mst_equip_limit_exslot'])

  push('表与字段', diff.shape.map(({ table, field, gone, nonzero }) =>
    `${gone ? '消失' : '新增'} ${table}${field ? `.${field}` : '（整张表）'}${
      nonzero?.length ? ` · 原先非零的行 ${listOf(nonzero)}` : ''}`))

  for (const [table, { added, removed, changed }] of Object.entries(diff.tables)) {
    const isMap = table === 'api_mst_mapinfo' || table === 'api_mst_mapbgm'
    // 改造表的行没有名字，借改后那艘的
    const label = ({ id, name }) =>
      `${isMap ? mapCode(id) : id} ${name || (table === 'api_mst_shipupgrade' ? nameOf(ships.get(id)) : '')}`.trim()
    const labels = (items) =>
      items.map((entry) => (table === 'api_mst_mapbgm' ? `${label(entry)} ${bgmRow(entry.row)}` : label(entry)))
    push(titleOf(table), [
      added.length ? `新增 ${added.length}：${listOf(labels(added))}` : '',
      removed.length ? `撤下 ${removed.length}：${listOf(labels(removed))}` : '',
      ...changed.slice(0, limit).map((entry) => `${label(entry)}：${Object.entries(entry.fields)
        .map(([field, [from, to]]) => `${field.replace(/^api_/, '')} ${brief(from)} → ${brief(to)}`)
        .join('；')}`),
      changed.length > limit ? `… 共改了 ${changed.length} 行` : '',
    ])
  }
  for (const [table, { added, removed, changed }] of Object.entries(diff.keyed)) {
    const label = byShip.has(table) ? shipLabel : (key) => key
    // 可装备表一条就很长，只列是谁；常量与商店直接写前后的值
    const values = table === 'api_mst_const' || table === 'api_mst_item_shop' || !(table in TITLES)
    push(titleOf(table), [
      added.length ? `新增 ${listOf(added.map(label))}` : '',
      removed.length ? `撤下 ${listOf(removed.map(label))}` : '',
      ...(values
        ? changed.map(({ key, from, to }) => `${key} ${brief(from)} → ${brief(to)}`)
        : [changed.length ? `改动 ${listOf(changed.map(({ key }) => label(key)))}` : '']),
    ])
  }
  for (const [table, { added, removed }] of Object.entries(diff.lists)) {
    push(titleOf(table), [
      added.length ? `新增 ${listOf(added.map(brief))}` : '',
      removed.length ? `撤下 ${listOf(removed.map(brief))}` : '',
    ])
  }
  const graphLine = (title, ids) => (ids.length ? `${title} ${ids.length} 个形态：${listOf(ids.map(shipLabel))}` : '')
  push('立绘与语音', [
    graphLine('新增', diff.graph.added),
    graphLine('撤下', diff.graph.removed),
    graphLine('立绘换版', diff.graph.art),
    graphLine('语音换版', diff.graph.voice),
    graphLine('换了文件名', diff.graph.renamed),
    graphLine('换了坐标', diff.graph.moved),
  ])
  return lines.length ? lines.join('\n').trimEnd() : '两版主数据没有差别'
}

/**
 * 从活动期间的历代主数据里取一期的配曲：每张图取最后一版，并标出哪些行没有「此前没用过的号」。
 *
 * 后段海域开放前，那几张图填的是占位行（照抄上一期，或全是 1、2 这类老曲），不会用新曲；
 * 所以 `fresh` 为空的行要另找来源核过才能收。
 *
 * @param versions 按日期从早到晚的 `{ date, mapbgm }`，要从这期活动之前一直给到撤场
 */
export const eventBgmRows = (versions, area) => {
  const rowsIn = (version) => version.mapbgm.filter((row) => Math.floor(Number(row?.api_id) / 10) === area)
  const start = versions.findIndex((version) => rowsIn(version).length)
  if (start < 0) return null
  const known = new Set(versions.slice(0, start).flatMap((version) =>
    version.mapbgm.flatMap((row) => [row.api_moving_bgm ?? 0, ...row.api_map_bgm, ...row.api_boss_bgm])))
  const maps = new Map()
  let capturedAt = ''
  for (const version of versions.slice(start)) {
    for (const row of rowsIn(version)) {
      const cells = [row.api_moving_bgm ?? 0, ...row.api_map_bgm, ...row.api_boss_bgm].map(Number)
      const id = Number(row.api_id)
      const prev = maps.get(id)
      const history = prev && !same(prev.cells, cells) ? [...prev.history, { date: version.date, from: prev.cells }] : prev?.history ?? []
      maps.set(id, { id, cells, history })
      capturedAt = version.date
    }
  }
  return {
    area,
    capturedAt,
    maps: [...maps.values()]
      .sort((a, b) => a.id - b.id)
      .map((map) => ({ ...map, fresh: [...new Set(map.cells)].filter((id) => id > 0 && !known.has(id)) })),
  }
}
