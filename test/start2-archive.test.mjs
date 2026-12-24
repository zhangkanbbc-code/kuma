// 官方更新追踪（scripts/start2-archive.mjs）：两版主数据的对比，与从历代主数据里取往期活动配曲。
import assert from 'node:assert/strict'
import test from 'node:test'

import { diffStart2, eventBgmRows, formatStart2Diff } from '../scripts/lib/start2-diff.mjs'

const bgm = (id, moving, day, night, bossDay, bossNight) => ({
  api_id: id, api_moving_bgm: moving, api_map_bgm: [day, night], api_boss_bgm: [bossDay, bossNight],
})

// 2026-12-18 那次更新的真实形状，各取一两行
const PREV = {
  api_mst_ship: [
    { api_id: 322, api_name: '時津風改', api_afterlv: 0, api_luck: [15, 69] },
    { api_id: 911, api_name: '大和改二', api_afterlv: 88, api_luck: [40, 109] },
    { api_id: 132, api_name: '秋雲', api_afterlv: 25, api_luck: [16, 59] },
  ],
  api_mst_shipupgrade: [{ api_id: 911, api_drawing_count: 3, api_boiler_count: 2 }, { api_id: 546, api_drawing_count: 1, api_boiler_count: 0 }],
  api_mst_mapbgm: [bgm(11, 1, 76, 2, 76, 76), bgm(615, 269, 271, 271, 272, 272)],
  api_mst_shipgraph: [
    { api_id: 132, api_version: ['104', '19', '1218'] },
    { api_id: 322, api_version: ['7', '18', '1111'] },
  ],
  api_mst_equip_exslot_ship: { 33: { api_ship_ids: { 1: 1, 2: 1 }, api_req_level: 0 } },
  api_mst_equip_ship: { 739: { api_equip_type: { 1: null } } },
  api_mst_const: { api_boko_max_ships: { api_int_value: 4 } },
}
const NEXT = {
  ...PREV,
  api_mst_ship: [
    { api_id: 322, api_name: '時津風改', api_afterlv: 88, api_luck: [15, 69] },
    { api_id: 911, api_name: '大和改二', api_afterlv: 88, api_luck: [40, 109] },
    { api_id: 132, api_name: '秋雲', api_afterlv: 25, api_luck: [16, 59] },
    { api_id: 980, api_name: '時津風改二', api_afterlv: 0, api_luck: [30, 89] },
  ],
  api_mst_shipupgrade: [{ api_id: 911, api_drawing_count: 3 }, { api_id: 546, api_drawing_count: 1 }, { api_id: 980, api_drawing_count: 1 }],
  api_mst_mapbgm: [bgm(11, 83, 83, 2, 23, 23)],
  api_mst_shipgraph: [
    { api_id: 132, api_version: ['105', '19', '1300'] },
    { api_id: 322, api_version: ['7', '19', '1300'] },
    { api_id: 980, api_version: ['1', '1', '1'] },
  ],
  // 键的先后不同、内容一样：不算改动
  api_mst_equip_exslot_ship: { 33: { api_req_level: 0, api_ship_ids: { 2: 1, 1: 1 } } },
  api_mst_equip_ship: { 739: { api_equip_type: { 1: null, 2: null } }, 980: { api_equip_type: {} } },
}

test('字段整列消失单独报，并带上原先非零的行；不在每一行上重复报', () => {
  const diff = diffStart2(PREV, NEXT)
  assert.deepEqual(diff.shape, [{ table: 'api_mst_shipupgrade', field: 'api_boiler_count', gone: true, nonzero: [911] }])
  assert.deepEqual(diff.tables.api_mst_shipupgrade.changed, [])
  // 反过来就是新增
  assert.deepEqual(diffStart2(NEXT, PREV).shape, [{ table: 'api_mst_shipupgrade', field: 'api_boiler_count', gone: false }])
  // 整张表出现 / 消失
  const { api_mst_const: _const, ...withoutConst } = PREV
  assert.deepEqual(diffStart2(PREV, withoutConst).shape, [{ table: 'api_mst_const', field: null, gone: true }])
})

test('行的新增、撤下、逐字段改动；键序不同不算改', () => {
  const diff = diffStart2(PREV, NEXT)
  assert.deepEqual(diff.tables.api_mst_ship.added.map((item) => item.id), [980])
  assert.deepEqual(diff.tables.api_mst_ship.changed, [{ id: 322, name: '時津風改', fields: { api_afterlv: [0, 88] } }])
  assert.deepEqual(diff.tables.api_mst_mapbgm.removed.map((item) => item.id), [615])
  assert.deepEqual(diff.tables.api_mst_mapbgm.changed[0].fields.api_boss_bgm, [[76, 76], [23, 23]])
  assert.deepEqual(diff.keyed.api_mst_equip_exslot_ship, { added: [], removed: [], changed: [] })
  assert.deepEqual(diff.keyed.api_mst_equip_ship.added, ['980'])
  assert.deepEqual(diff.keyed.api_mst_equip_ship.changed.map((entry) => entry.key), ['739'])
})

test('每一张表都比，没登记叫法的也不漏；一处不同就不许说「没有差别」', () => {
  const base = {
    ...PREV,
    api_mst_equip_exslot: [16, 21, 27],
    api_mst_item_shop: { api_cabinet_1: [16, 17], api_cabinet_2: [2] },
    api_mst_brand_new: [{ api_id: 1, api_name: '新表' }],
    // 同一个目标舰两行：正向改造与往复改装
    api_mst_shipupgrade: [
      { api_id: 461, api_current_ship_id: 288, api_drawing_count: 1 },
      { api_id: 461, api_current_ship_id: 466, api_drawing_count: 0 },
    ],
  }
  const variants = {
    常量: (data) => { data.api_mst_const.api_boko_max_ships.api_int_value = 5 },
    补强增设类别: (data) => { data.api_mst_equip_exslot.push(44) },
    道具商店: (data) => { data.api_mst_item_shop.api_cabinet_1.reverse() },
    没登记的表: (data) => { data.api_mst_brand_new[0].api_name = '改了' },
    重复编号的前一行: (data) => { data.api_mst_shipupgrade[0].api_drawing_count = 9 },
    只有一行多出的字段: (data) => { data.api_mst_ship[0].api_new_flag = 1 },
    只有一行少掉的字段: (data) => { delete data.api_mst_ship[0].api_luck },
    新立绘行: (data) => { data.api_mst_shipgraph.push({ api_id: 6389, api_version: ['1', '1', '1'] }) },
    立绘换文件名: (data) => { data.api_mst_shipgraph[0].api_filename = 'abc' },
  }
  for (const [what, change] of Object.entries(variants)) {
    const next = structuredClone(base)
    change(next)
    assert.notEqual(formatStart2Diff(diffStart2(base, next), next), '两版主数据没有差别', what)
  }
  const next = structuredClone(base)
  variants.重复编号的前一行(next)
  assert.deepEqual(diffStart2(base, next).tables.api_mst_shipupgrade.changed[0].fields, { api_drawing_count: [1, 9] })
  variants.常量(next)
  assert.match(formatStart2Diff(diffStart2(base, next), next), /api_boko_max_ships \{"api_int_value":4\} → \{"api_int_value":5\}/)
})

test('立绘与语音换版各看各的位，新形态不算换版，全员一起变的母港语音不报', () => {
  const diff = diffStart2(PREV, NEXT)
  assert.deepEqual(diff.graph.art, [132])
  assert.deepEqual(diff.graph.voice, [322])
  assert.deepEqual(diff.graph.added, [980])
  assert.deepEqual(diff.graph.moved, [])
})

test('文字版：撤下的配曲带着旧值，一样的两版如实说没有差别', () => {
  const text = formatStart2Diff(diffStart2(PREV, NEXT), NEXT)
  assert.match(text, /消失 api_mst_shipupgrade\.api_boiler_count · 原先非零的行 911/)
  assert.match(text, /新增 1：980 時津風改二/)
  assert.match(text, /撤下 1：61-5 269\/271\/271\/272\/272/)
  assert.match(text, /立绘换版 1 个形态：132 秋雲/)
  assert.equal(formatStart2Diff(diffStart2(PREV, structuredClone(PREV)), PREV), '两版主数据没有差别')
})

test('往期配曲：每张图取最后一版，记下期中换过的，没有新曲号的行标出来', () => {
  // 2020 秋冬活动的真实经过：49-4 开放前全是 1，12-10 才换成真的
  const versions = [
    { date: '2020-08-07', mapbgm: [bgm(11, 1, 1, 2, 2, 2), bgm(487, 158, 159, 159, 160, 160)] },
    { date: '2020-11-27', mapbgm: [bgm(11, 1, 1, 2, 2, 2), bgm(491, 163, 164, 164, 165, 165), bgm(494, 1, 1, 1, 1, 1)] },
    { date: '2020-12-10', mapbgm: [bgm(11, 1, 1, 2, 2, 2), bgm(491, 163, 164, 164, 165, 165), bgm(494, 167, 168, 168, 169, 169)] },
    { date: '2021-01-20', mapbgm: [bgm(11, 1, 1, 2, 2, 2)] },
  ]
  const result = eventBgmRows(versions, 49)
  assert.equal(result.capturedAt, '2020-12-10')
  assert.deepEqual(result.maps.map((map) => [map.id, map.cells, map.fresh]), [
    [491, [163, 164, 164, 165, 165], [163, 164, 165]],
    [494, [167, 168, 168, 169, 169], [167, 168, 169]],
  ])
  assert.deepEqual(result.maps[1].history, [{ date: '2020-12-10', from: [1, 1, 1, 1, 1] }])
  // 存档只留到后段开放前的话，占位行要认得出来
  assert.deepEqual(eventBgmRows(versions.slice(0, 2), 49).maps[1].fresh, [])
  assert.equal(eventBgmRows(versions, 50), null)
})
