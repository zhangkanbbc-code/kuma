import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildSync } from 'esbuild'

const built = buildSync({
  entryPoints: ['src/shared/equipability.ts'],
  bundle: true,
  write: false,
  format: 'cjs',
  platform: 'node',
  logLevel: 'silent',
})
const module = { exports: {} }
new Function('module', 'exports', built.outputFiles[0].text)(module, module.exports)
const {
  equipableFriendlyShipIds,
  equipableTypeRulesForShip,
  exslotEquipsForShip,
  exslotRulesForShip,
  shipCanEquipItem,
} = module.exports

const master = {
  api_mst_ship: [
    { api_id: 1, api_sortno: 1, api_stype: 2 },
    { api_id: 2, api_sortno: 2, api_stype: 2 },
    { api_id: 3, api_sortno: 3, api_stype: 3 },
    { api_id: 1500, api_sortno: 0, api_stype: 2 },
  ],
  api_mst_stype: [
    { api_id: 2, api_equip_type: { 24: 0, 30: 1 } },
    { api_id: 3, api_equip_type: { 24: 0, 30: 1 } },
  ],
  api_mst_slotitem: [
    { api_id: 68, api_type: [8, 14, 24, 20, 0] },
    { api_id: 75, api_type: [9, 19, 30, 25, 0] },
    { api_id: 355, api_type: [8, 45, 24, 20, 0] },
  ],
  api_mst_equip_ship: {
    2: { api_equip_type: { 24: [68], 30: null } },
    3: { api_equip_type: { 24: null } },
  },
}

test('ship-specific equipability overrides the ship-type defaults', () => {
  assert.deepEqual(equipableTypeRulesForShip(master, 1), [{ id: 30, only: null }])
  assert.deepEqual(equipableTypeRulesForShip(master, 2), [
    { id: 24, only: [68] },
    { id: 30, only: null },
  ])
  assert.deepEqual(equipableTypeRulesForShip(master, 3), [{ id: 24, only: null }])
})

test('specific equipment limits are applied to reverse ship lookups', () => {
  assert.equal(shipCanEquipItem(master, 2, 68), true)
  assert.equal(shipCanEquipItem(master, 2, 355), false)
  assert.equal(shipCanEquipItem(master, 3, 68), true)
  // 舰 3 的单舰矩阵没有运输桶类别；不能再回退舰种默认把它放进来。
  assert.equal(shipCanEquipItem(master, 3, 75), false)
  assert.deepEqual(equipableFriendlyShipIds(master, 75), [1, 2])
  assert.deepEqual(equipableFriendlyShipIds(master, 68), [2, 3])
})

test('补强增设：通用类别扣掉该舰例外，单件特许按舰、舰种、舰级认，改修下限一并带出', () => {
  const ex = {
    api_mst_ship: [
      { api_id: 1, api_sortno: 1, api_stype: 2, api_ctype: 38 },
      { api_id: 2, api_sortno: 2, api_stype: 1, api_ctype: 9 },
    ],
    api_mst_stype: [
      { api_id: 2, api_equip_type: { 1: 1, 17: 1, 21: 1, 44: 1 } },
      { api_id: 1, api_equip_type: { 21: 1, 1: 1 } }, // 海防舰：装不了机関部強化
    ],
    api_mst_slotitem: [
      { api_id: 10, api_type: [0, 0, 1, 0, 0] },
      { api_id: 33, api_type: [0, 0, 17, 0, 0] },
      { api_id: 39, api_type: [0, 0, 21, 0, 0] },
      { api_id: 146, api_type: [0, 0, 44, 0, 0] },
      { api_id: 500, api_type: [0, 0, 1, 0, 0] },
    ],
    api_mst_equip_ship: {},
    api_mst_equip_exslot: [21, 44],
    api_mst_equip_limit_exslot: { 1: [44] },
    api_mst_equip_exslot_ship: {
      10: { api_ship_ids: null, api_stypes: null, api_ctypes: { 38: 1 }, api_req_level: 7 },
      33: { api_ship_ids: null, api_stypes: { 99: 1 }, api_ctypes: null, api_req_level: 0 },
      500: { api_ship_ids: { 2: 1 }, api_stypes: null, api_ctypes: null, api_req_level: 0 },
    },
  }
  assert.deepEqual(exslotRulesForShip(ex, 1), {
    types: [21], excludedTypes: [44], extras: [{ id: 10, reqLv: 7 }, { id: 33, reqLv: 0 }],
  })
  assert.deepEqual([...exslotEquipsForShip(ex, 1)], [[39, 0], [10, 7], [33, 0]])
  // 「全舰种」那条不能让本来就装不了涡轮的海防舰装上涡轮
  assert.deepEqual([...exslotEquipsForShip(ex, 2)], [[39, 0], [500, 0]])
  assert.deepEqual([...exslotEquipsForShip(null, 1)], [])
})
