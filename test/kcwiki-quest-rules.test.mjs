import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

import { buildSync } from 'esbuild'

import { syntheticKcwikiRequirements } from './fixtures/quest-lodes.mjs'
import { questEntityMaster } from './fixtures/quest-entity-master.mjs'
import qpTypes from '../dist/shared/qp-types.js'
const { classifyFleetDiff, expandFleetGoal } = qpTypes

test('expandFleetGoal 把公共组并入每个完整备选，备选限制覆盖公共限制', () => {
  const common = { label: '公共', ships: [1], stypes: [], amount: 1 }
  const left = { label: '左', ships: [2], stypes: [], amount: 1 }
  const right = { label: '右', ships: [3], stypes: [], amount: 1 }
  const expanded = expandFleetGoal({
    groups: [common],
    fleetId: 1,
    maxShips: 6,
    disallowedStypes: [13],
    anyOf: [
      { groups: [left] },
      { groups: [right], fleetId: 2, maxShips: 5, disallowedStypes: [14] },
    ],
  })
  assert.deepEqual(expanded.map((goal) => ({
    groups: goal.groups.map((group) => group.label),
    fleetId: goal.fleetId,
    maxShips: goal.maxShips,
    disallowedStypes: goal.disallowedStypes,
  })), [
    { groups: ['公共', '左'], fleetId: 1, maxShips: 6, disallowedStypes: [13] },
    { groups: ['公共', '右'], fleetId: 2, maxShips: 5, disallowedStypes: [14] },
  ])
})

test('编成差异 kind 穷举原有失败分支，位置提示不能掩盖数量或能力不足', () => {
  const ship = (stype = 2, extra = {}) => ({ mstId: 1, stype, ctype: 0, lv: 50, soku: 10, ...extra })
  const group = (extra = {}) => ({ label: '驱逐', ships: [], stypes: [2], amount: 1, ...extra })
  const cases = [
    ['数量不足', { groups: [group({ amount: 2 })] }, [ship()], 'count', 'no'],
    ['数量上限', { groups: [group({ maxAmount: 1 })] }, [ship(), ship()], 'max', 'no'],
    ['旗舰', { groups: [group({ flagship: true })] }, [ship(3), ship()], 'flagship', 'nearMiss'],
    ['旗舰同时缺数量', { groups: [group({ flagship: true, amount: 2 })] }, [ship(3), ship()], 'count', 'no'],
    ['旗舰同时超上限', { groups: [group({ flagship: true, maxAmount: 1 })] }, [ship(3), ship(), ship()], 'max', 'no'],
    ['位置', { groups: [group({ position: 2 })] }, [ship(), ship(3)], 'position', 'nearMiss'],
    ['位置但全队没有目标', { groups: [group({ position: 2 })] }, [ship(3), ship(3)], 'count', 'no'],
    ['舰队号', { fleetId: 2, groups: [group()] }, [ship()], 'fleet', 'nearMiss'],
    ['等级', { groups: [group({ lv: 60 })] }, [ship()], 'lv', 'no'],
    ['旗舰等级', { groups: [group({ flagship: true, lv: 60 })] }, [ship(3), ship()], 'lv', 'no'],
    ['最低速力', { groups: [group({ speedMin: 15 })] }, [ship()], 'speed', 'no'],
    ['最高速力', { groups: [group({ speedMax: 5 })] }, [ship()], 'speed', 'no'],
    ['总数上限', { maxShips: 1, groups: [] }, [ship(), ship()], 'max', 'no'],
    ['禁止舰种', { disallowedStypes: [2], groups: [] }, [ship()], 'disallowed', 'no'],
    ['要求之外的舰', { allowOnlyGoalShips: true, groups: [group()] }, [ship(), ship(3)], 'disallowed', 'no'],
    ['重复占名额', { groups: [group(), group()] }, [ship()], 'total', 'no'],
    ['错位同时重复占名额', { groups: [group({ flagship: true }), group()] }, [ship(3), ship()], 'total', 'no'],
  ]
  for (const [label, goal, fleet, kind, status] of cases) {
    const diff = rules.evaluateFleetGoal(goal, fleet, 1)
    assert.equal(diff.ok, false, label)
    assert.equal(diff.lines.find((line) => !line.ok).kind, kind, label)
    assert.equal(classifyFleetDiff(diff), status, label)
    assert.ok(diff.lines.every((line) => line.kind), label)
  }
  const ok = rules.evaluateFleetGoal({ groups: [group()] }, [ship()], 1)
  assert.equal(classifyFleetDiff(ok), 'ok')
  assert.equal(classifyFleetDiff({ ...ok, ok: false, lines: [] }), 'no')
  const mixed = rules.evaluateFleetGoal({ fleetId: 2, groups: [group({ amount: 2 })] }, [ship()], 1)
  assert.equal(classifyFleetDiff(mixed), 'no')
})

test('编成备选都不通过时返回满足行最多的一套，并列才取靠前', () => {
  const group = (mstId) => ({ label: String(mstId), ships: [mstId], stypes: [], amount: 1 })
  const fleet = [1, 4].map((mstId) => ({ mstId, stype: 2, ctype: 0, lv: 50, soku: 10 }))
  const diff = rules.evaluateFleetGoal({
    groups: [group(1)],
    anyOf: [
      { groups: [group(2), group(3)] },
      { groups: [group(4), group(5)] },
    ],
  }, fleet, 1)
  assert.equal(diff.ok, false)
  assert.equal(diff.alternative, 1)
  assert.equal(diff.lines.filter((line) => line.ok).length, 2)
})

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kuma-kcwiki-quest-rules-'))
const output = path.join(tempDir, 'kcwiki-quest-rules.cjs')
buildSync({
  entryPoints: [fileURLToPath(new URL('../src/main/mg/kcwiki-quest-rules.ts', import.meta.url))],
  outfile: output,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  logLevel: 'silent',
})
const require = createRequire(import.meta.url)
const rules = require(output)
const notesOutput = path.join(tempDir, 'quest-text-notes.cjs')
buildSync({
  entryPoints: [fileURLToPath(new URL('../src/main/mg/quest-text-notes.ts', import.meta.url))],
  outfile: notesOutput,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  logLevel: 'silent',
})
const { QUEST_TEXT_NOTES } = require(notesOutput)
const requirementsUrl = new URL('../assets/lodes/kcwiki-quest-req.json', import.meta.url)

test('共用舰名树：最长独立匹配、重名形态、相邻任务隔离及换译名重建', () => {
  const ships = [
    [1, '朝潮改', 2], [2, '朝潮改二', 3], [3, '朝潮改二丁', 0],
    [4, '潮改', 5], [5, '潮改二', 0], [6, '黒潮改二', 0],
    [7, '別艦改', 8], [8, '朝潮改二丁', 0],
  ].map(([api_id, api_name, next]) => ({ api_id, api_name, api_sortno: 1, api_aftershipid: String(next) }))
  const context = rules.buildKcwikiRuleContext({ api_mst_ship: ships })
  const zh = new Map([[6, '黑潮改二'], [3, '朝潮终型']])
  const index = rules.buildQuestShipNameIndex(context, zh)
  const apply = (text, nameIndex = index) => {
    const draft = {
      fleetGoal: {
        groups: [1, 4].map(id => ({ ships: [id], stypes: [], amount: 1, label: String(id) })),
        anyOf: [{ groups: [{ ships: [7], stypes: [], amount: 1, label: '7' }] }],
      },
    }
    rules.augmentShipGroupsFromQuestText(draft, context, text, zh, nameIndex)
    return expandFleetGoal(draft.fleetGoal)[0].groups.map(group => group.ships)
  }
  assert.deepEqual(apply('朝潮改二丁、黑潮改二'), [[1, 3], [4], [7, 8]])
  assert.deepEqual(apply('朝潮改二'), [[1, 2], [4], [7]])
  assert.deepEqual(apply('不存在的舰名'), [[1], [4], [7]])
  assert.deepEqual(apply('朝潮终型'), [[1, 3], [4], [7]])
  // 新一轮初始化显式重建，不从旧上下文的缓存借用名字。
  zh.set(3, '新译名')
  const updated = rules.buildQuestShipNameIndex(context, zh)
  assert.deepEqual(apply('朝潮终型', updated), [[1], [4], [7]])
  assert.deepEqual(apply('新译名', updated), [[1, 3], [4], [7]])
})
const requirements = process.env.KUMA_TEST_FORCE_SYNTHETIC !== '1' && fs.existsSync(requirementsUrl)
  ? JSON.parse(fs.readFileSync(requirementsUrl, 'utf8')).data
  : syntheticKcwikiRequirements
const questsUrl = new URL('../assets/lodes/quests-scn.json', import.meta.url)
const quests = fs.existsSync(questsUrl)
  ? JSON.parse(fs.readFileSync(questsUrl, 'utf8')).data
  : {}

const realShipByName = new Map(
  questEntityMaster.api_mst_ship.map((ship) => [ship.api_name, ship]),
)
const realShipView = (name) => {
  const ship = realShipByName.get(name)
  assert.ok(ship, `主数据夹具缺少 ${name}`)
  return {
    mstId: ship.api_id,
    name: ship.api_name,
    stype: ship.api_stype,
    ctype: ship.api_ctype,
    lv: 99,
    soku: 10,
  }
}

test('真实 Bq13/B138：同任务不同编成的 or 保留逐图槽与二选一编成门', () => {
  const context = rules.buildKcwikiRuleContext(questEntityMaster)
  const bq13 = rules.decodeKcwikiRequirement(requirements[903], context)
  assert.ok(bq13)
  assert.deepEqual(
    bq13.tasks.map(({ kind, map, slot }) => ({ kind, map, slot })),
    [
      { kind: 'bossKill', map: [5, 1], slot: 0 },
      { kind: 'bossKill', map: [5, 4], slot: 1 },
      { kind: 'bossKill', map: [6, 4], slot: 2 },
      { kind: 'bossKill', map: [6, 5], slot: 3 },
    ],
  )
  assert.equal(bq13.fleetGoal.groups.length, 1)
  assert.equal(bq13.fleetGoal.groups[0].flagship, true)
  assert.ok(bq13.fleetGoal.groups[0].ships.includes(realShipByName.get('夕張改二特').api_id))
  assert.deepEqual(
    bq13.fleetGoal.anyOf.map((alternative) =>
      alternative.groups.map(({ label, amount }) => [label, amount])),
    [
      [['睦月 / 如月 / 弥生 / 卯月 / 菊月 / 望月', 2], ['艦', 3]],
      [['由良改二', 1], ['艦', 4]],
    ],
  )

  const b138 = rules.decodeKcwikiRequirement(requirements[237], context)
  assert.ok(b138)
  assert.deepEqual(b138.tasks.map(({ slot }) => slot), [0, 1, 2])
  assert.deepEqual(b138.fleetGoal.groups.map(({ label }) => label), ['羽黒', '神風'])
  assert.deepEqual(
    b138.fleetGoal.anyOf.map((alternative) =>
      alternative.groups.map(({ label, amount }) => [label, amount])),
    [
      [['航巡 / 重巡', 1], ['駆逐', 2]],
      [['駆逐', 4]],
    ],
  )
})

test('真实 Bq13：两个合规编成分别命中，六水战不足与维护者实战编成都不通过', () => {
  const context = rules.buildKcwikiRuleContext(questEntityMaster)
  const decoded = rules.decodeKcwikiRequirement(requirements[903], context)
  assert.ok(decoded?.fleetGoal)
  const evaluate = (names) => rules.evaluateFleetGoal(
    decoded.fleetGoal,
    names.map(realShipView),
    1,
  )

  const first = evaluate(['夕張改二特', '睦月改二', '如月改二', '吹雪改', '白雪改', '深雪改'])
  assert.equal(first.ok, true)
  assert.equal(first.alternative, 0)

  const second = evaluate(['夕張改二', '由良改二', '吹雪改', '白雪改', '深雪改', '磯波改'])
  assert.equal(second.ok, true)
  assert.equal(second.alternative, 1)

  const short = evaluate(['夕張改二', '睦月改二', '吹雪改', '白雪改', '深雪改', '磯波改'])
  assert.equal(short.ok, false)
  assert.equal(short.alternative, 0, '同分时取靠前的编成')

  const reported = evaluate(['日向改二', '伊勢改二', '最上改二特', '矢矧改二乙', '白露改二', '時雨改三'])
  assert.equal(reported.ok, false)
  assert.match(reported.lines[0].issue, /^旗舰不符合/)
})

test.after(() => fs.rmSync(tempDir, { recursive: true, force: true }))

const master = {
  api_mst_ship: [
    { api_id: 1, api_name: '時雨', api_stype: 2, api_soku: 10, api_sortno: 1 },
    { api_id: 2, api_name: '大和', api_stype: 9, api_ctype: 37, api_soku: 5, api_sortno: 2 },
    { api_id: 3, api_name: '大和改', api_stype: 9, api_ctype: 37, api_soku: 5, api_sortno: 3 },
    { api_id: 4, api_name: '長門', api_stype: 9, api_ctype: 19, api_soku: 5, api_sortno: 4 },
    { api_id: 5, api_name: '伊勢', api_stype: 9, api_ctype: 2, api_soku: 5, api_sortno: 5 },
    { api_id: 6, api_name: '扶桑', api_stype: 9, api_ctype: 26, api_soku: 5, api_sortno: 6 },
    { api_id: 7, api_name: '鳥海改二', api_stype: 5, api_ctype: 7, api_soku: 10, api_sortno: 7 },
    { api_id: 8, api_name: '天龍', api_stype: 3, api_ctype: 21, api_soku: 10, api_sortno: 8 },
    { api_id: 9, api_name: '古鷹', api_stype: 5, api_ctype: 11, api_soku: 10, api_sortno: 9 },
    { api_id: 11, api_name: '加古', api_stype: 5, api_ctype: 11, api_soku: 10, api_sortno: 10 },
    { api_id: 12, api_name: '青葉', api_stype: 5, api_ctype: 13, api_soku: 10, api_sortno: 11 },
    { api_id: 13, api_name: '夕張', api_stype: 3, api_ctype: 34, api_soku: 10, api_sortno: 12 },
    { api_id: 14, api_name: '衣笠', api_stype: 5, api_ctype: 13, api_soku: 10, api_sortno: 13 },
    { api_id: 15, api_name: '長門改二', api_stype: 9, api_ctype: 19, api_soku: 5, api_sortno: 14 },
    { api_id: 16, api_name: '陸奥改二', api_stype: 9, api_ctype: 19, api_soku: 5, api_sortno: 15 },
  ],
  api_mst_slotitem_equiptype: [
    { api_id: 1, api_name: '小口径主砲' },
    { api_id: 12, api_name: '小型電探' },
    { api_id: 13, api_name: '大型電探' },
  ],
  api_mst_slotitem: [
    { api_id: 10, api_name: '零式艦戦21型', api_type: [0, 0, 6, 0] },
    { api_id: 11, api_name: '九六式艦戦', api_type: [0, 0, 6, 0] },
  ],
  api_mst_useitem: [
    { api_id: 7, api_name: '開発資材' },
    { api_id: 70, api_name: '熟練搭乗員' },
    { api_id: 78, api_name: '新型航空兵装資材' },
    { api_id: 4, api_name: '勲章' },
  ],
  api_mst_mission: [
    { api_id: 37, api_disp_no: '37', api_name: '東京急行' },
    { api_id: 38, api_disp_no: '38', api_name: '東京急行(弐)' },
    { api_id: 100, api_disp_no: 'A1', api_name: '兵站強化任務' },
  ],
}

test('master-backed token maps resolve only audited ship, enemy, equipment, and mission values', () => {
  const context = rules.buildKcwikiRuleContext(master)
  assert.deepEqual(rules.resolveFriendlyShipToken(context, '駆逐'), { kind: 'stypes', ids: [2] })
  assert.deepEqual(rules.resolveFriendlyShipToken(context, '時雨'), { kind: 'ships', ids: [1] })
  assert.deepEqual(rules.resolveFriendlyShipToken(context, '高速艦'), { kind: 'speed', min: 10 })
  assert.equal(rules.resolveFriendlyShipToken(context, '不存在艦種'), null)
  assert.deepEqual(rules.resolveEnemyStypes('敵空母'), [7, 11])
  assert.equal(rules.resolveEnemyStypes('敵戦艦'), null)
  assert.deepEqual(rules.resolveEquipmentTarget(context, '小口径主砲'), { kind: 'category', ids: [1] })
  assert.deepEqual(rules.resolveEquipmentTarget(context, '電探'), { kind: 'category', ids: [12, 13] })
  assert.deepEqual(rules.resolveEquipmentTarget(context, '零式艦戦21型'), { kind: 'equip', id: 10 })
  assert.deepEqual(rules.resolveEquipmentTarget(context, '開発資材'), { kind: 'useitem', id: 7 })
  assert.equal(rules.resolveEquipmentTarget(context, '不存在装備'), null)
  assert.equal(rules.resolveMissionId(context, 'A1'), 100)
  assert.equal(rules.resolveMissionId(context, 37), 37)
  assert.equal(rules.resolveMissionId(context, 'Z9'), null)
})

test('expedition alternatives share one slot while separate objects keep separate slots', () => {
  const context = rules.buildKcwikiRuleContext(master)
  assert.deepEqual(rules.decodeKcwikiRequirement(requirements[410], context), {
    tasks: [
      { kind: 'expedition', missionId: 37, count: 1, slot: 0 },
      { kind: 'expedition', missionId: 38, count: 1, slot: 0 },
    ],
    partial: false,
  })
  assert.deepEqual(
    rules.decodeKcwikiRequirement(
      {
        category: 'expedition',
        objects: [
          { times: 1, id: 37 },
          { times: 1, id: 38 },
        ],
      },
      context,
    ),
    {
      tasks: [
        { kind: 'expedition', missionId: 37, count: 1, slot: 0 },
        { kind: 'expedition', missionId: 38, count: 1, slot: 1 },
      ],
      partial: false,
    },
  )
})

test('expedition decoder rejects an unknown mission instead of inventing an id', () => {
  const context = rules.buildKcwikiRuleContext(master)
  assert.equal(
    rules.decodeKcwikiRequirement(
      { category: 'expedition', objects: [{ times: 1, id: 'Z9' }] },
      context,
    ),
    null,
  )
})

test('sink requirements resolve only the four audited enemy type tokens', () => {
  const context = rules.buildKcwikiRuleContext(master)
  assert.deepEqual(rules.decodeKcwikiRequirement(requirements[211], context), {
    tasks: [{ kind: 'sinkEnemy', stypes: [7, 11], count: 3 }],
    partial: false,
  })
  assert.equal(
    rules.decodeKcwikiRequirement(
      { category: 'sink', ship: '敵戦艦', amount: 2 },
      context,
    ),
    null,
  )
})

test('fleet requirements decode ship classes, candidate counts, arrays, and fixed positions', () => {
  const context = rules.buildKcwikiRuleContext(master)
  assert.deepEqual(rules.decodeKcwikiRequirement(requirements[103], context), {
    tasks: [],
    partial: false,
    fleetGoal: {
      groups: [
        {
          label: '軽巡',
          ships: [],
          stypes: [3],
          amount: 1,
          flagship: true,
        },
        {
          label: '駆逐',
          ships: [],
          stypes: [2],
          amount: 3,
        },
      ],
    },
  })
  assert.deepEqual(rules.decodeKcwikiRequirement(requirements[145], context), {
    tasks: [],
    partial: false,
    fleetGoal: {
      groups: [
        {
          label: '大和级 / 長門级 / 伊勢级 / 扶桑级',
          ships: [],
          stypes: [],
          ctypes: [37, 19, 2, 26],
          amount: 3,
        },
        {
          label: '軽巡',
          ships: [],
          stypes: [3],
          amount: 1,
        },
      ],
    },
  })
  assert.deepEqual(rules.decodeKcwikiRequirement(requirements[152], context), {
    tasks: [],
    partial: false,
    fleetGoal: {
      fleetId: 1,
      groups: [
        {
          label: '鳥海改二',
          ships: [7],
          stypes: [],
          amount: 1,
          flagship: true,
        },
        {
          label: '天龍 / 古鷹 / 加古 / 青葉 / 夕張 / 衣笠',
          ships: [8, 9, 11, 12, 13, 14],
          stypes: [],
          amount: 5,
        },
      ],
    },
  })
  assert.deepEqual(rules.decodeKcwikiRequirement(requirements[158], context), {
    tasks: [],
    partial: false,
    fleetGoal: {
      groups: [
        {
          label: '長門改二',
          ships: [15],
          stypes: [],
          amount: 1,
          flagship: true,
        },
        {
          label: '陸奥改二',
          ships: [16],
          stypes: [],
          amount: 1,
          position: 2,
        },
      ],
    },
  })
  assert.deepEqual(
    rules.decodeKcwikiRequirement(
      {
        category: 'fleet',
        groups: [
          { ship: '時雨' },
          { ship: '駆逐', amount: [0, 1] },
        ],
      },
      context,
    ),
    {
      tasks: [],
      partial: false,
      fleetGoal: {
        groups: [
          {
            label: '時雨',
            ships: [1],
            stypes: [],
            amount: 1,
          },
          {
            label: '駆逐',
            ships: [],
            stypes: [2],
            amount: 0,
            maxAmount: 1,
          },
        ],
      },
    },
  )
})

test('fleet goal evaluation returns per-group differences instead of a bare boolean', () => {
  const context = rules.buildKcwikiRuleContext(master)
  const decoded = rules.decodeKcwikiRequirement(requirements[103], context)
  const wrongFlagship = rules.evaluateFleetGoal(decoded.fleetGoal, [
    { mstId: 10, stype: 5, soku: 10, lv: 80 },
    { mstId: 11, stype: 2, soku: 10, lv: 50 },
    { mstId: 12, stype: 2, soku: 10, lv: 50 },
    { mstId: 13, stype: 2, soku: 10, lv: 50 },
  ], 1)
  assert.deepEqual(wrongFlagship, {
    deckId: 1,
    ok: false,
    lines: [
      {
        kind: 'count',
        label: '軽巡',
        current: 0,
        required: 1,
        ok: false,
        issue: '旗舰不符合「軽巡」',
      },
      {
        kind: 'count',
        label: '駆逐',
        current: 3,
        required: 3,
        ok: true,
        issue: null,
      },
    ],
  })

  const satisfied = rules.evaluateFleetGoal(decoded.fleetGoal, [
    { mstId: 20, stype: 3, soku: 10, lv: 80 },
    { mstId: 11, stype: 2, soku: 10, lv: 50 },
    { mstId: 12, stype: 2, soku: 10, lv: 50 },
    { mstId: 13, stype: 2, soku: 10, lv: 50 },
  ], 1)
  assert.equal(satisfied.ok, true)
  assert.equal(satisfied.lines.every((line) => line.ok), true)
})

test('「合計N隻以下」编码(任意组+他の艦禁止):以下是上限,4 隻合规编成要通过', () => {
  // By2「海防艦3隻を含む5隻以下」— kcwiki 编码为 海防艦×3 + 艦×2 + 他の艦禁止。
  // 2026-08-12 用户实锤:任意组被当成下限,3 海防 + 1 任意舰(共 4 隻)的合规
  // 编成被「其它舰 0」误杀;而真正的「总数≤5」反而没人管,6 海防也能过。
  const context = rules.buildKcwikiRuleContext(master)
  const decoded = rules.decodeKcwikiRequirement(
    {
      category: 'sortie',
      map: '1-5',
      times: 1,
      boss: true,
      result: 'S',
      groups: [
        { ship: '海防艦', amount: 3 },
        { ship: '艦', amount: 2 },
      ],
      disallowed: '他の艦',
    },
    context,
  )
  const goal = decoded.fleetGoal
  assert.equal(goal.maxShips, 5)
  assert.deepEqual(goal.groups.map((group) => [group.label, group.amount]), [['海防艦', 3]])
  assert.equal(goal.allowOnlyGoalShips, undefined)
  const kaibo = () => ({ mstId: 901, stype: 1, soku: 5, lv: 50 })
  const other = () => ({ mstId: 902, stype: 2, soku: 10, lv: 50 })
  assert.equal(rules.evaluateFleetGoal(goal, [kaibo(), kaibo(), kaibo(), other()], 1).ok, true,
    '3 海防 + 1 任意舰 = 4 隻,在 5 隻以下,应通过')
  assert.equal(rules.evaluateFleetGoal(goal, [kaibo(), kaibo(), kaibo()], 1).ok, true,
    '只带 3 海防也是 5 隻以下')
  assert.equal(rules.evaluateFleetGoal(goal, [kaibo(), kaibo(), kaibo(), other(), other()], 1).ok, true)
  assert.equal(
    rules.evaluateFleetGoal(goal, [kaibo(), kaibo(), kaibo(), other(), other(), other()], 1).ok,
    false,
    '6 隻超过「5 隻以下」',
  )
  assert.equal(
    rules.evaluateFleetGoal(goal, Array.from({ length: 6 }, kaibo), 1).ok,
    false,
    '全海防但 6 隻同样超上限',
  )
  assert.equal(rules.evaluateFleetGoal(goal, [kaibo(), kaibo(), other()], 1).ok, false, '海防不足 3')
})

test('a flagship group still counts every matching ship toward its amount', () => {
  const goal = {
    groups: [{
      label: '駆逐',
      ships: [],
      stypes: [2],
      amount: 4,
      flagship: true,
    }],
  }
  const fleet = Array.from({ length: 4 }, (_, index) => ({
    mstId: 100 + index,
    stype: 2,
    soku: 10,
    lv: 50,
  }))
  const result = rules.evaluateFleetGoal(goal, fleet, 1)
  assert.equal(result.ok, true)
  assert.deepEqual(result.lines[0], {
    kind: 'count',
    label: '駆逐',
    current: 4,
    required: 4,
    ok: true,
    issue: null,
  })
})

test('flagship mismatch reports the named matching ship at index 2', () => {
  const goal = {
    groups: [{
      label: '駆逐',
      ships: [],
      stypes: [2],
      amount: 1,
      flagship: true,
    }],
  }
  const result = rules.evaluateFleetGoal(goal, [
    { mstId: 200, stype: 5, soku: 10, lv: 50 },
    { mstId: 201, stype: 5, soku: 10, lv: 50 },
    { mstId: 1, name: '時雨', stype: 2, soku: 10, lv: 50 },
    { mstId: 204, name: '夕立', stype: 2, soku: 10, lv: 50 },
  ], 1)
  assert.equal(result.lines[0].issue, '旗舰不符合「駆逐」 · 「時雨」在第3位')
})

test('position mismatch reports the matching ship at index 3', () => {
  const goal = {
    groups: [{
      label: '駆逐',
      ships: [],
      stypes: [2],
      amount: 1,
      position: 2,
    }],
  }
  const result = rules.evaluateFleetGoal(goal, [
    { mstId: 200, stype: 5, soku: 10, lv: 50 },
    { mstId: 201, stype: 5, soku: 10, lv: 50 },
    { mstId: 202, stype: 5, soku: 10, lv: 50 },
    { mstId: 203, stype: 2, soku: 10, lv: 50 },
  ], 1)
  assert.equal(result.lines[0].issue, '2号位不符合「駆逐」 · 符合条件的舰在第4位')
})

test('position mismatch keeps the original issue when no ship matches', () => {
  const goal = {
    groups: [{
      label: '駆逐',
      ships: [],
      stypes: [2],
      amount: 1,
      position: 2,
    }],
  }
  const result = rules.evaluateFleetGoal(goal, [
    { mstId: 200, stype: 5, soku: 10, lv: 50 },
    { mstId: 201, stype: 5, soku: 10, lv: 50 },
  ], 1)
  assert.equal(result.lines[0].issue, '2号位不符合「駆逐」')
})

test('sortie requirements: range pools into one slot, array keeps per-map slots, boss rank preserved', () => {
  const context = rules.buildKcwikiRuleContext(master)
  // 范围写法 = 任意图凑数(池计数,或):共享一槽
  assert.deepEqual(rules.decodeKcwikiRequirement(requirements[226], context), {
    tasks: [
      { kind: 'bossKill', map: [2, 1], rank: 4, count: 5, slot: 0 },
      { kind: 'bossKill', map: [2, 2], rank: 4, count: 5, slot: 0 },
      { kind: 'bossKill', map: [2, 3], rank: 4, count: 5, slot: 0 },
      { kind: 'bossKill', map: [2, 4], rank: 4, count: 5, slot: 0 },
      { kind: 'bossKill', map: [2, 5], rank: 4, count: 5, slot: 0 },
    ],
    partial: false,
  })
  // 数组写法 = 逐图各 times 次(且):每图一槽。2026-08-12 前一律 slot:0,
  // 905 这类「四图各一次」被并成「打任意一图就算满」,是会误导的错。
  assert.deepEqual(
    rules.decodeKcwikiRequirement(
      { category: 'sortie', map: ['1-1', '1-2'], boss: true, result: 'S', times: 2 },
      context,
    ),
    {
      tasks: [
        { kind: 'bossKill', map: [1, 1], rank: 6, count: 2, slot: 0 },
        { kind: 'bossKill', map: [1, 2], rank: 6, count: 2, slot: 1 },
      ],
      partial: false,
    },
  )
})

test('sortie decoder refuses event maps and maps clear to the existing first-clear task', () => {
  const context = rules.buildKcwikiRuleContext(master)
  assert.equal(
    rules.decodeKcwikiRequirement(
      { category: 'sortie', map: '44-1', boss: true, result: 'S', times: 1 },
      context,
    ),
    null,
  )
  // 1-6 是护航图:「クリア」= 到达终点(罗盘事件 8),每次都算——写成海域首通
  // 的话已通关提督永远计不了数(2026-08-12 用户实锤:By2 到 N 没 +1)
  assert.deepEqual(
    rules.decodeKcwikiRequirement(
      { category: 'sortie', map: '1-6', result: 'クリア', times: 1 },
      context,
    ),
    {
      tasks: [{ kind: 'mapGoal', map: [1, 6], count: 1, slot: 0 }],
      partial: false,
    },
  )
  // 有 Boss 的图「クリア」仍是海域首通,口径不动
  assert.deepEqual(
    rules.decodeKcwikiRequirement(
      { category: 'sortie', map: '1-5', result: 'クリア', times: 1 },
      context,
    ),
    {
      tasks: [{ kind: 'mapFirstClear', map: [1, 5], count: 1, slot: 0 }],
      partial: false,
    },
  )
})

test('factory requirements keep scrap counters and concrete stock thresholds together', () => {
  const context = rules.buildKcwikiRuleContext(master)
  assert.deepEqual(
    rules.decodeKcwikiRequirement(
      {
        category: 'equipexchange',
        scraps: [{ name: '小口径主砲', amount: 3 }],
        equipments: [{ name: '零式艦戦21型', amount: 2 }],
        resources: [0, 0, 300, 0],
        consumptions: [{ name: '開発資材', amount: 1 }],
      },
      context,
    ),
    {
      tasks: [{ kind: 'scrapCategory', category: 1, count: 3, slot: 0 }],
      stockGoals: [
        { kind: 'equip', id: 10, label: '零式艦戦21型', count: 2 },
        { kind: 'material', id: 2, label: '钢材', count: 300 },
        { kind: 'useitem', id: 7, label: '開発資材', count: 1 },
      ],
      partial: false,
    },
  )
  assert.deepEqual(
    rules.decodeKcwikiRequirement(requirements[673], context),
    {
      tasks: [{ kind: 'scrapCategory', category: 1, count: 4, slot: 0 }],
      partial: false,
    },
  )
})

test('factory decoder refuses unknown equipment instead of leaving a partial tracker', () => {
  const context = rules.buildKcwikiRuleContext(master)
  assert.equal(
    rules.decodeKcwikiRequirement(
      {
        category: 'equipexchange',
        scraps: [{ name: '不存在装備', amount: 1 }],
        resources: [0, 0, 300, 0],
      },
      context,
    ),
    null,
  )
})

test('equipment exchanges keep useitems as stock gates wherever the old schema placed them', () => {
  const context = rules.buildKcwikiRuleContext(master)
  assert.deepEqual(
    rules.decodeKcwikiRequirement(
      {
        category: 'equipexchange',
        scraps: [
          { name: '零式艦戦21型', amount: 1 },
          { name: '開発資材', amount: 3 },
        ],
        equipments: [
          { name: '熟練搭乗員', amount: 1 },
          { name: '新型航空兵装資材', amount: 2 },
        ],
      },
      context,
    ),
    {
      tasks: [{ kind: 'scrapEquip', equipId: 10, count: 1, slot: 0 }],
      stockGoals: [
        { kind: 'useitem', id: 7, label: '開発資材', count: 3 },
        { kind: 'useitem', id: 70, label: '熟練搭乗員', count: 1 },
        { kind: 'useitem', id: 78, label: '新型航空兵装資材', count: 2 },
      ],
      partial: false,
    },
  )
})

test('a-gou decodes into four independently observable stages', () => {
  const context = rules.buildKcwikiRuleContext(master)
  assert.deepEqual(rules.decodeKcwikiRequirement(requirements[214], context), {
    tasks: [
      { kind: 'action', action: 'sortie', label: '出击', count: 36, slot: 0 },
      { kind: 'bossReach', count: 24, slot: 1 },
      { kind: 'bossWin', rank: 4, count: 12, slot: 2 },
      { kind: 'battleWin', rank: 6, count: 6, slot: 3 },
    ],
    partial: false,
    // 没有活动海图的平时：四轴都精确，不打 ≈
    approx: false,
  })
  assert.equal(
    rules.decodeKcwikiRequirement({ category: 'then', list: [] }, context),
    null,
  )
  assert.equal(
    rules.decodeKcwikiRequirement({ category: 'modelconversion' }, context),
    null,
  )
})

test('a-gou is marked approximate while an event map exists', () => {
  // 多血条活动海域里只有**最终血条**的 boss 格算进あ号，中间血条的 boss 格在报文里
  // 同样是 api_event_id==5，从 API 分不出来（「イベあ号問題」，KancolleSniffer /
  // ElectronicObserver 的 FAQ 都写明修不了）。分不出来就别装精确：活动期一律标 ≈。
  const eventMaster = {
    ...master,
    api_mst_maparea: [
      ...(master.api_mst_maparea ?? []),
      { api_id: 62, api_name: '期間限定海域', api_type: 1 },
    ],
    api_mst_mapinfo: [
      ...(master.api_mst_mapinfo ?? []),
      { api_id: 624, api_maparea_id: 62, api_no: 4, api_name: '' },
    ],
  }
  const eventContext = rules.buildKcwikiRuleContext(eventMaster)
  assert.equal(eventContext.eventRunning, true, '主数据里有活动海图就该判活动进行中')
  assert.equal(
    rules.decodeKcwikiRequirement(requirements[214], eventContext).approx,
    true,
    '活动期的あ号必须标 ≈',
  )
  // 平时不打这个标：本地计数在常规图上是精确的（2026-08-12 的交付实测正好计满）
  assert.equal(
    rules.buildKcwikiRuleContext(master).eventRunning,
    false,
  )
})

test('simple requirements map only the four audited subcategories onto existing counters', () => {
  const context = rules.buildKcwikiRuleContext(master)
  assert.deepEqual(
    rules.decodeKcwikiRequirement(
      { category: 'simple', subcategory: 'battle', times: 10 },
      context,
    ),
    {
      tasks: [{ kind: 'battleWin', rank: 0, count: 10 }],
      partial: false,
    },
  )
  assert.deepEqual(
    rules.decodeKcwikiRequirement(
      { category: 'simple', subcategory: 'resupply', times: 1 },
      context,
    ),
    {
      tasks: [{ kind: 'action', action: 'charge', label: '补给', count: 1 }],
      partial: false,
    },
  )
  assert.deepEqual(
    rules.decodeKcwikiRequirement(
      { category: 'simple', subcategory: 'repair', times: 2 },
      context,
    ),
    {
      tasks: [{ kind: 'action', action: 'nyukyo', label: '入渠', count: 2 }],
      partial: false,
    },
  )
  assert.deepEqual(
    rules.decodeKcwikiRequirement(
      {
        category: 'simple',
        subcategory: 'scrapequipment',
        times: 24,
        batch: false,
      },
      context,
    ),
    {
      tasks: [{ kind: 'action', action: 'destroyitem', label: '废弃装备', count: 24 }],
      partial: false,
    },
  )
  // batch:true（624/625/634/635 那一族，正文写「N 个 / N 件」）＝一括廃棄可＝按件计。
  // 上游 kcwiki-quest-data 的 types/index.ts 把 batch 注为「scrapping together is ok」。
  assert.deepEqual(
    rules.decodeKcwikiRequirement(
      {
        category: 'simple',
        subcategory: 'scrapequipment',
        times: 7,
        batch: true,
      },
      context,
    ),
    {
      tasks: [{ kind: 'action', action: 'destroyitem', label: '废弃装备', count: 7, perItem: true }],
      partial: false,
    },
  )
  // 解体走 kcwiki 结构化层，不再穿透到中文散文兜底（603/609 上游本来就给了 scrapship）。
  assert.deepEqual(
    rules.decodeKcwikiRequirement(
      { category: 'simple', subcategory: 'scrapship', times: 2 },
      context,
    ),
    {
      tasks: [{ kind: 'action', action: 'destroyship', label: '解体舰船', count: 2 }],
      partial: false,
    },
  )
  assert.equal(
    rules.decodeKcwikiRequirement(
      { category: 'simple', subcategory: 'unknown', times: 1 },
      context,
    ),
    null,
  )
})

test('and requirements keep every child in an independent progress slot', () => {
  const context = rules.buildKcwikiRuleContext(master)
  assert.deepEqual(
    rules.decodeKcwikiRequirement(
      {
        category: 'and',
        list: [
          { category: 'sortie', map: '2-2', boss: true, result: 'S', times: 1 },
          { category: 'sortie', map: '2-3', boss: true, result: 'S', times: 1 },
        ],
      },
      context,
    ),
    {
      tasks: [
        { kind: 'bossKill', map: [2, 2], rank: 6, count: 1, slot: 0 },
        { kind: 'bossKill', map: [2, 3], rank: 6, count: 1, slot: 1 },
      ],
      partial: false,
    },
  )
})

test('or requirements share one slot while retaining each alternative fleet gate', () => {
  const context = rules.buildKcwikiRuleContext(master)
  assert.deepEqual(
    rules.decodeKcwikiRequirement(
      {
        category: 'or',
        list: [
          {
            category: 'sortie',
            map: '1-1',
            boss: true,
            result: 'S',
            times: 1,
            groups: [{ ship: '時雨', flagship: true }],
          },
          {
            category: 'sortie',
            map: '1-2',
            boss: true,
            result: 'S',
            times: 1,
            groups: [{ ship: '大和', flagship: true }],
          },
        ],
      },
      context,
    ),
    {
      tasks: [
        {
          kind: 'bossKill',
          map: [1, 1],
          rank: 6,
          count: 1,
          slot: 0,
          fleetGoal: {
            groups: [{
              label: '時雨',
              ships: [1],
              stypes: [],
              amount: 1,
              flagship: true,
            }],
          },
        },
        {
          kind: 'bossKill',
          map: [1, 2],
          rank: 6,
          count: 1,
          slot: 0,
          fleetGoal: {
            groups: [{
              label: '大和',
              ships: [2],
              stypes: [],
              amount: 1,
              flagship: true,
            }],
          },
        },
      ],
      partial: false,
    },
  )
})

test('then requirements count both observable stages but remain partial and bounded', () => {
  const context = rules.buildKcwikiRuleContext(master)
  assert.deepEqual(
    rules.decodeKcwikiRequirement(
      {
        category: 'then',
        list: [
          {
            category: 'excercise',
            times: 3,
            victory: true,
            groups: [{ ship: '時雨' }],
          },
          {
            category: 'sortie',
            map: '2-2',
            boss: true,
            result: 'A',
            times: 1,
            groups: [{ ship: '時雨' }],
          },
        ],
      },
      context,
    ),
    {
      tasks: [
        { kind: 'exercise', rank: 4, count: 3, slot: 0 },
        { kind: 'bossKill', map: [2, 2], rank: 5, count: 1, slot: 1 },
      ],
      fleetGoal: {
        groups: [{
          label: '時雨',
          ships: [1],
          stypes: [],
          amount: 1,
        }],
      },
      partial: true,
    },
  )
  assert.equal(
    rules.decodeKcwikiRequirement(
      {
        category: 'and',
        list: [
          {
            category: 'and',
            list: [
              { category: 'simple', subcategory: 'battle', times: 1 },
              { category: 'simple', subcategory: 'battle', times: 1 },
            ],
          },
        ],
      },
      context,
    ),
    null,
  )
  assert.equal(
    rules.decodeKcwikiRequirement(
      {
        category: 'and',
        list: [
          { category: 'simple', subcategory: 'battle', times: 1 },
          { category: 'unknown' },
        ],
      },
      context,
    ),
    null,
  )
})

test('model conversions separate the secretary equipment gate from scrap counters and stock', () => {
  const context = rules.buildKcwikiRuleContext(master)
  assert.deepEqual(
    rules.decodeKcwikiRequirement(
      {
        category: 'modelconversion',
        secretary: '時雨',
        equipment: '零式艦戦21型',
        fullyskilled: true,
        maxmodified: true,
        scraps: [
          { name: '零式艦戦21型', amount: 2 },
          { name: '九六式艦戦', amount: 1 },
        ],
        consumptions: [{ name: '勲章', amount: 2 }],
        resources: [0, 0, 900, 0],
      },
      context,
    ),
    {
      tasks: [
        { kind: 'scrapEquip', equipId: 10, count: 2, slot: 0 },
        { kind: 'scrapEquip', equipId: 11, count: 1, slot: 1 },
      ],
      stateGoal: {
        secretary: {
          label: '時雨',
          ships: [1],
          stypes: [],
        },
        equipment: [{
          label: '零式艦戦21型',
          mstIds: [10],
          fullySkilled: true,
          maxModified: true,
        }],
      },
      stockGoals: [
        { kind: 'material', id: 2, label: '钢材', count: 900 },
        { kind: 'useitem', id: 4, label: '勲章', count: 2 },
      ],
      partial: false,
    },
  )
})

test('model conversion slots stay one-based and any secretary never becomes a fake ship token', () => {
  const context = rules.buildKcwikiRuleContext(master)
  assert.deepEqual(
    rules.decodeKcwikiRequirement(
      {
        category: 'modelconversion',
        secretary: '艦',
        slots: [{
          slot: 1,
          equipment: '零式艦戦21型',
          fullyskilled: true,
        }],
        use_skilled_crew: true,
      },
      context,
    ),
    {
      tasks: [],
      stateGoal: {
        secretary: {
          label: '任意舰',
          ships: 'any',
          stypes: [],
        },
        equipment: [{
          label: '零式艦戦21型',
          mstIds: [10],
          slot: 1,
          fullySkilled: true,
        }],
      },
      partial: true,
    },
  )
})

// map 的两种写法语义不同(2026-08-12 用户报出 905 的四图 Boss 胜被并成「或」):
// 数组 = 逐图各 times 次(且,每图一槽);范围字符串 = 任意图凑 times 次(或,共享一槽)。
// 236 的 EO 独立编码逐图分槽,与数组语义交叉印证;范围写法实存仅 226/229/241 全是周常池计数。
test('多图出击:数组逐图分槽(且),范围字符串共享一槽(或)', () => {
  const context = rules.buildKcwikiRuleContext(master)
  // 905「海防艦」、海を護る!:1-6 首通 + 1-1/1-2/1-3/1-5 各 Boss S 一次
  const dock = rules.decodeKcwikiRequirement(requirements[905], context)
  assert.ok(dock, '905 必须能解码')
  const bossTasks = dock.tasks.filter((task) => task.kind === 'bossKill')
  assert.equal(bossTasks.length, 4)
  assert.equal(new Set(bossTasks.map((task) => task.slot)).size, 4, '四图 Boss 胜各占一槽,不是「或」')
  const clearTask = dock.tasks.find((task) => task.kind === 'mapGoal')
  assert.ok(clearTask, '1-6 到达终点任务在（护航图不按首通计）')
  assert.ok(!bossTasks.some((task) => task.slot === clearTask.slot), '终点到达与 Boss 胜不共槽')
  // 226 Bd7:2-1 ~ 2-5 任意图 Boss B 胜凑 5 次——池计数,共享一槽
  const pooled = rules.decodeKcwikiRequirement(requirements[226], context)
  assert.ok(pooled, '226 必须能解码')
  const pooledBoss = pooled.tasks.filter((task) => task.kind === 'bossKill')
  assert.equal(pooledBoss.length, 5)
  assert.equal(new Set(pooledBoss.map((task) => task.slot)).size, 1, '范围写法共享一槽')
  assert.ok(pooledBoss.every((task) => task.count === 5))
})


// 具名舰形态口径(2026-08-18 用户两轮实锤定谳):
// ① 素名(链根,「時雨」)=任意形态——B61 队里的時雨改二必须算数;
// ② 写明形态(「白露改」)=只认写明的。「写改则改二也算」的结构规则被用户
//   否掉,全量对账坐实:103 条结构展开只有 11 条有 wiki 文本背书。
//   wiki 显式列举的追加形态(「白露改二」/「摩耶改二可」)按任务文本补入,
//   最长匹配扫描保证「黑潮改二」不给「潮改」组背书「潮改二」。
test('具名舰:素名整链、写明形态按字面,文本列举才补形态', () => {
  const chainMaster = {
    api_mst_ship: [
      { api_id: 101, api_name: '白露', api_stype: 2, api_soku: 10, api_sortno: 1, api_aftershipid: '102' },
      { api_id: 102, api_name: '白露改', api_stype: 2, api_soku: 10, api_sortno: 2, api_aftershipid: '103' },
      { api_id: 103, api_name: '白露改二', api_stype: 2, api_soku: 10, api_sortno: 3, api_aftershipid: '0' },
      { api_id: 111, api_name: '時雨', api_stype: 2, api_soku: 10, api_sortno: 4, api_aftershipid: '112' },
      { api_id: 112, api_name: '時雨改', api_stype: 2, api_soku: 10, api_sortno: 5, api_aftershipid: '113' },
      { api_id: 113, api_name: '時雨改二', api_stype: 2, api_soku: 10, api_sortno: 6, api_aftershipid: '114' },
      { api_id: 114, api_name: '時雨改三', api_stype: 2, api_soku: 10, api_sortno: 7, api_aftershipid: '0' },
      // 可逆环(与真实主数据同构):改二⇄改二丁
      { api_id: 200, api_name: '朝潮', api_stype: 2, api_soku: 10, api_sortno: 8, api_aftershipid: '201' },
      { api_id: 201, api_name: '朝潮改二', api_stype: 2, api_soku: 10, api_sortno: 9, api_aftershipid: '202' },
      { api_id: 202, api_name: '朝潮改二丁', api_stype: 2, api_soku: 10, api_sortno: 10, api_aftershipid: '201' },
      // 名字互为子串的两条链:潮 与 黑潮(最长匹配扫描的守卫对象)
      { api_id: 401, api_name: '潮改', api_stype: 2, api_soku: 10, api_sortno: 11, api_aftershipid: '402' },
      { api_id: 402, api_name: '潮改二', api_stype: 2, api_soku: 10, api_sortno: 12, api_aftershipid: '0' },
      { api_id: 411, api_name: '黒潮改', api_stype: 2, api_soku: 10, api_sortno: 13, api_aftershipid: '412' },
      { api_id: 412, api_name: '黒潮改二', api_stype: 2, api_soku: 10, api_sortno: 14, api_aftershipid: '0' },
    ],
    api_mst_shipupgrade: [],
  }
  const context = rules.buildKcwikiRuleContext(chainMaster)
  // 素名(链根):整链任意形态,可逆环成员也在链里
  assert.deepEqual(
    rules.resolveFriendlyShipToken(context, '時雨'),
    { kind: 'ships', ids: [111, 112, 113, 114] },
  )
  assert.deepEqual(
    rules.resolveFriendlyShipToken(context, '朝潮'),
    { kind: 'ships', ids: [200, 201, 202] },
  )
  // 写明形态:只认写明的——不做「及之后」的结构推断
  assert.deepEqual(rules.resolveFriendlyShipToken(context, '白露改'), { kind: 'ships', ids: [102] })
  assert.deepEqual(rules.resolveFriendlyShipToken(context, '朝潮改二'), { kind: 'ships', ids: [201] })
  assert.deepEqual(rules.resolveFriendlyShipToken(context, '朝潮改二丁'), { kind: 'ships', ids: [202] })

  // 文本列举补形态:B61 式「「白露改」/「白露改二」为旗舰、「时雨」…」
  const draft = {
    fleetGoal: {
      groups: [
        { label: '白露改', ships: [102], stypes: [], amount: 1, flagship: true },
        { label: '時雨', ships: [111, 112, 113, 114], stypes: [], amount: 1 },
        { label: '潮改', ships: [401], stypes: [], amount: 1 },
      ],
    },
    stateGoal: { secretary: { label: '白露改', ships: [102], stypes: [] } },
  }
  rules.augmentShipGroupsFromQuestText(
    draft,
    context,
    '「白露改」/「白露改二」为旗舰、「时雨」与黑潮改二一起出击',
    new Map([[103, '白露改二'], [402, '潮改二'], [412, '黑潮改二']]),
  )
  assert.deepEqual(draft.fleetGoal.groups[0].ships, [102, 103], '文本列举的白露改二补进旗舰组')
  assert.deepEqual(draft.fleetGoal.groups[1].ships, [111, 112, 113, 114], '素名组不受影响')
  assert.deepEqual(
    draft.fleetGoal.groups[2].ships,
    [401],
    '「黑潮改二」是另一条链的名字,最长匹配下不给「潮改」组背书「潮改二」',
  )
  assert.deepEqual(draft.stateGoal.secretary.ships, [102, 103], '秘书舰组同样按文本补')

  // 端到端:补完后 白露改二旗舰+時雨改三 全部通过
  const diff = rules.evaluateFleetGoal(
    { groups: draft.fleetGoal.groups.slice(0, 2) },
    [
      { mstId: 103, stype: 2, ctype: 1, soku: 10, lv: 90 },
      { mstId: 114, stype: 2, ctype: 1, soku: 10, lv: 90 },
    ],
    1,
  )
  assert.ok(diff.lines.every((line) => line.ok), '白露改二旗舰+時雨改三应当全部通过')

  // 没有文本就不补:写明形态保持字面
  const bare = {
    fleetGoal: { groups: [{ label: '白露改', ships: [102], stypes: [], amount: 1 }] },
  }
  rules.augmentShipGroupsFromQuestText(bare, context, '', new Map())
  assert.deepEqual(bare.fleetGoal.groups[0].ships, [102])
})

test('881 按第一方补录文本补入陽炎改二与不知火改二，其余门不变', {
  skip: !requirements[881] || !quests[881],
}, () => {
  const ships = [
    [17, '陽炎', 225],
    [18, '不知火', 226],
    [198, '霰改二', 0],
    [464, '霞改二', 0],
    [470, '霞改二乙', 0],
    [225, '陽炎改', 566],
    [226, '不知火改', 567],
    [566, '陽炎改二', 0],
    [567, '不知火改二', 0],
  ].map(([api_id, api_name, api_aftershipid], index) => ({
    api_id,
    api_name,
    api_aftershipid: `${api_aftershipid}`,
    api_stype: 2,
    api_soku: 10,
    api_sortno: index + 1,
  }))
  const context = rules.buildKcwikiRuleContext({ api_mst_ship: ships, api_mst_shipupgrade: [] })
  const decoded = rules.decodeKcwikiRequirement(requirements[881], context)
  assert.ok(decoded?.fleetGoal)
  assert.equal(decoded.fleetGoal.allowOnlyGoalShips, undefined)
  assert.deepEqual(decoded.fleetGoal.groups.map((group) => group.ships), [
    [198],
    [464, 470],
    [225],
    [226],
  ])

  const quest = quests[881]
  rules.augmentShipGroupsFromQuestText(
    decoded,
    context,
    `${quest.desc ?? ''}｜${quest.memo2 ?? ''}｜${QUEST_TEXT_NOTES[881] ?? ''}`,
    new Map([[566, '阳炎改二'], [567, '不知火改二']]),
  )
  assert.deepEqual(decoded.fleetGoal.groups.map((group) => group.ships), [
    [198],
    [464, 470],
    [225, 566],
    [226, 567],
  ])
  assert.equal(decoded.fleetGoal.allowOnlyGoalShips, undefined)
})

test('858 按第一方补录文本把三隈改二特补进三隈组', {
  skip: !requirements[858] || !quests[858],
}, () => {
  const ships = [
    [120, '三隈', 121],
    [503, '鈴谷改二', 0],
    [504, '熊野改二', 0],
    [73, '最上改', 0],
    [121, '三隈改', 506],
    [506, '三隈改二', 507],
    [507, '三隈改二特', 0],
  ].map(([api_id, api_name, api_aftershipid], index) => ({
    api_id,
    api_name,
    api_aftershipid: `${api_aftershipid}`,
    api_stype: 6,
    api_soku: 10,
    api_sortno: index + 1,
  }))
  const context = rules.buildKcwikiRuleContext({ api_mst_ship: ships, api_mst_shipupgrade: [] })
  const decoded = rules.decodeKcwikiRequirement(requirements[858], context)
  assert.ok(decoded?.fleetGoal)
  assert.deepEqual(decoded.fleetGoal.groups[3].ships, [121])

  const quest = quests[858]
  rules.augmentShipGroupsFromQuestText(
    decoded,
    context,
    `${quest.desc ?? ''}｜${quest.memo2 ?? ''}｜${QUEST_TEXT_NOTES[858] ?? ''}`,
    new Map([[507, '三隈改二特']]),
  )
  assert.deepEqual(decoded.fleetGoal.groups[3].ships, [121, 506, 507])
})

// 维护者 2026-11-27 实测：熊野改二旗舰、二号舰铃谷航改二、最上改二特、三隈改 → A76 游戏判达成。
// 第七战队两条（A76 编成、B101 出击）都按补录把最上改二 / 改二特、三隈改二 / 改二特补进对应组
const SEVENTH_SQUADRON_SHIPS = [
  [70, '最上', 73], [73, '最上改', 501], [501, '最上改二', 506], [506, '最上改二特', 501],
  [120, '三隈', 121], [121, '三隈改', 502], [502, '三隈改二', 507], [507, '三隈改二特', 502],
  [129, '鈴谷改', 503], [130, '熊野改', 504], [503, '鈴谷改二', 508], [504, '熊野改二', 509],
  [508, '鈴谷航改二', 503], [509, '熊野航改二', 504],
].map(([api_id, api_name, api_aftershipid], index) => ({
  api_id,
  api_name,
  api_aftershipid: `${api_aftershipid}`,
  api_stype: 6,
  api_soku: 10,
  api_sortno: index + 1,
}))

for (const questId of [181, 858]) {
  test(`${questId} 第七战队：最上改二 / 改二特、三隈改二 / 改二特都能算（A76 维护者实测）`, {
    skip: !requirements[questId] || !quests[questId],
  }, () => {
    const context = rules.buildKcwikiRuleContext({ api_mst_ship: SEVENTH_SQUADRON_SHIPS, api_mst_shipupgrade: [] })
    const decoded = rules.decodeKcwikiRequirement(requirements[questId], context)
    assert.ok(decoded?.fleetGoal)
    const quest = quests[questId]
    // 运行时带中文舰名表去认（kcwiki 备注写的是简体「铃谷航改二」）
    const zh = new Map([[503, '铃谷改二'], [508, '铃谷航改二'], [509, '熊野航改二']])
    rules.augmentShipGroupsFromQuestText(decoded, context, `${quest.desc ?? ''}｜${quest.memo2 ?? ''}｜${QUEST_TEXT_NOTES[questId] ?? ''}`, zh)
    const groupOf = (id) => decoded.fleetGoal.groups.find((group) => Array.isArray(group.ships) && group.ships.includes(id))
    for (const id of [73, 501, 506]) assert.ok(groupOf(id) === groupOf(73), `最上组要认 ${id}`)
    for (const id of [121, 502, 507]) assert.ok(groupOf(id) === groupOf(121), `三隈组要认 ${id}`)
    assert.ok(groupOf(508) === groupOf(503), '二号舰组照旧认铃谷航改二')
  })
}

test('859 按第一方补录文本把伊势改二与日向改二补进一二号位两组', {
  skip: !requirements[859] || !quests[859],
}, () => {
  const ships = [
    [77, '伊勢', 82],
    [87, '日向', 88],
    [82, '伊勢改', 553],
    [88, '日向改', 554],
    [553, '伊勢改二', 0],
    [554, '日向改二', 0],
  ].map(([api_id, api_name, api_aftershipid], index) => ({
    api_id,
    api_name,
    api_aftershipid: `${api_aftershipid}`,
    api_stype: 10,
    api_soku: 5,
    api_sortno: index + 1,
  }))
  const context = rules.buildKcwikiRuleContext({ api_mst_ship: ships, api_mst_shipupgrade: [] })
  const decoded = rules.decodeKcwikiRequirement(requirements[859], context)
  assert.ok(decoded?.fleetGoal)
  assert.deepEqual(decoded.fleetGoal.groups[0].ships, [82, 88])
  assert.deepEqual(decoded.fleetGoal.groups[1].ships, [82, 88])

  const quest = quests[859]
  rules.augmentShipGroupsFromQuestText(
    decoded,
    context,
    `${quest.desc ?? ''}｜${quest.memo2 ?? ''}｜${QUEST_TEXT_NOTES[859] ?? ''}`,
    new Map([[553, '伊势改二'], [554, '日向改二']]),
  )
  assert.deepEqual(decoded.fleetGoal.groups[0].ships, [82, 88, 553, 554])
  assert.deepEqual(decoded.fleetGoal.groups[1].ships, [82, 88, 553, 554])
})

test('879 的共享编成组补入伊势改二与日向改二，并供 and 两段任务共同使用', {
  skip: !requirements[879] || !quests[879],
}, () => {
  const ships = [
    [77, '伊勢', 82],
    [87, '日向', 88],
    [82, '伊勢改', 553],
    [88, '日向改', 554],
    [321, '大淀改', 0],
    [553, '伊勢改二', 0],
    [554, '日向改二', 0],
  ].map(([api_id, api_name, api_aftershipid], index) => ({
    api_id,
    api_name,
    api_aftershipid: `${api_aftershipid}`,
    api_stype: api_id === 321 ? 3 : 10,
    api_soku: api_id === 321 ? 10 : 5,
    api_sortno: index + 1,
  }))
  const context = rules.buildKcwikiRuleContext({ api_mst_ship: ships, api_mst_shipupgrade: [] })
  const decoded = rules.decodeKcwikiRequirement(requirements[879], context)
  assert.ok(decoded?.fleetGoal)
  assert.deepEqual(decoded.fleetGoal.groups[0].ships, [82])
  assert.deepEqual(decoded.fleetGoal.groups[1].ships, [88])

  const quest = quests[879]
  rules.augmentShipGroupsFromQuestText(
    decoded,
    context,
    `${quest.desc ?? ''}｜${quest.memo2 ?? ''}｜${QUEST_TEXT_NOTES[879] ?? ''}`,
    new Map([[553, '伊势改二'], [554, '日向改二']]),
  )
  assert.deepEqual(decoded.fleetGoal.groups[0].ships, [82, 553])
  assert.deepEqual(decoded.fleetGoal.groups[1].ships, [88, 554])
  assert.ok(
    decoded.tasks.every((task) => (task.fleetGoal ?? decoded.fleetGoal) === decoded.fleetGoal),
    'and 两段展开出的每条任务都应使用补完后的共享编成组',
  )
})

test('没有补录的任务保持原文本与写明形态', () => {
  const context = rules.buildKcwikiRuleContext({
    api_mst_ship: [
      { api_id: 225, api_name: '陽炎改', api_aftershipid: '566', api_stype: 2, api_soku: 10, api_sortno: 1 },
      { api_id: 566, api_name: '陽炎改二', api_aftershipid: '0', api_stype: 2, api_soku: 10, api_sortno: 2 },
    ],
    api_mst_shipupgrade: [],
  })
  const originalText = '包含阳炎改的舰队'
  const questText = `${originalText}｜${QUEST_TEXT_NOTES[99999] ?? ''}`
  assert.equal(questText, `${originalText}｜`)
  const draft = {
    fleetGoal: {
      groups: [{ label: '陽炎改', ships: [225], stypes: [], amount: 1 }],
    },
  }
  rules.augmentShipGroupsFromQuestText(
    draft,
    context,
    questText,
    new Map([[225, '阳炎改'], [566, '阳炎改二']]),
  )
  assert.deepEqual(draft.fleetGoal.groups[0].ships, [225])
})

// 玩家 2026-11-30 报（维护者转来社区回帖与截图）：Bq6 带長波改二補、朝霜改二補出击游戏照样计数，
// kuma 的编成检查却报「长波改二 0/1」「高波/冲波/朝霜 0/1」——kcwiki 只列了改二補实装前的形态。
// 补录层把改二補 / 改二偵 / 改二补进对应组；A83 同一支第一小队对称补入
const DIV31_SHIPS = [
  [135, '長波', 304], [304, '長波改', 543], [543, '長波改二', 743], [743, '長波改二補', 0],
  [424, '高波', 345], [345, '高波改', 649], [649, '高波改二', 752], [752, '高波改二偵', 0],
  [452, '沖波', 359], [359, '沖波改', 569], [569, '沖波改二', 0],
  [425, '朝霜', 344], [344, '朝霜改', 578], [578, '朝霜改二', 744], [744, '朝霜改二補', 0],
].map(([api_id, api_name, api_aftershipid], index) => ({
  api_id,
  api_name,
  api_aftershipid: `${api_aftershipid}`,
  api_stype: 2,
  api_soku: 10,
  api_sortno: index + 1,
}))
// 运行时的中文舰名表（kcwiki 本地化包）：高波改二偵 还没收录，补录里那艘写日文原名
const DIV31_ZH = new Map([[743, '长波改二补'], [744, '朝霜改二补'], [649, '高波改二'], [569, '冲波改二'], [578, '朝霜改二']])

for (const questId of [875, 188]) {
  test(`${questId} 三一驱第一小队：长波改二补算长波改二，高波 / 冲波 / 朝霜的改二、改二補、改二偵都算`, {
    skip: !requirements[questId] || !quests[questId],
  }, () => {
    const context = rules.buildKcwikiRuleContext({ api_mst_ship: DIV31_SHIPS, api_mst_shipupgrade: [] })
    const decoded = rules.decodeKcwikiRequirement(requirements[questId], context)
    assert.ok(decoded?.fleetGoal)
    const groupsOf = () => expandFleetGoal(decoded.fleetGoal).flatMap((goal) => goal.groups)
    const groupOf = (id) => groupsOf().find((group) => Array.isArray(group.ships) && group.ships.includes(id))
    // 补录之前：只认 kcwiki 列的那几个形态（门比游戏严）
    assert.equal(groupOf(743), undefined, '补录前不该就认长波改二補')
    assert.equal(groupOf(744), undefined)
    const quest = quests[questId]
    rules.augmentShipGroupsFromQuestText(decoded, context, `${quest.desc ?? ''}｜${quest.memo2 ?? ''}｜${QUEST_TEXT_NOTES[questId] ?? ''}`, DIV31_ZH)
    assert.ok(groupOf(743) && groupOf(743) === groupOf(543), '长波改二補 进长波改二那一组')
    const pick = groupOf(345)
    assert.ok(pick, '三选一那组')
    for (const id of [345, 649, 752, 359, 569, 344, 578, 744]) assert.ok(groupOf(id) === pick, `三选一那组要认 ${id}`)
    // 长波必须改二：長波改 不放进来，三选一那组也不收长波
    assert.equal(groupOf(304), undefined, '長波改 不算')
    assert.ok(!pick.ships.includes(543) && !pick.ships.includes(743))
  })
}

// 维护者裁决 2026-11-30：点名「改二」的任务写于改二偵 / 改二補 实装之前，补录层把新形态补进点名改二的那一组。
// 逐条验补录文本真能被舰名树认出来（高波改二偵这类本地化包还没收录的写日文原名）
const LATER_FORM_SHIPS = [
  [158, '川内改二', 751], [751, '川内改二偵', 0],
  [488, '由良改二', 750], [750, '由良改二偵', 0],
  [543, '長波改二', 743], [743, '長波改二補', 0],
  [101, '利根改二', 0],
].map(([api_id, api_name, api_aftershipid], index) => ({
  api_id,
  api_name,
  api_aftershipid: `${api_aftershipid}`,
  api_stype: 2,
  api_soku: 10,
  api_sortno: index + 1,
}))
const LATER_FORM_ZH = new Map([[743, '长波改二补'], [543, '长波改二']])

test('点名改二的九条（补录层）：改二偵 / 改二補 补进点名改二的那一组，别的组不动', () => {
  const context = rules.buildKcwikiRuleContext({ api_mst_ship: LATER_FORM_SHIPS, api_mst_shipupgrade: [] })
  for (const [questId, base, added] of [
    [173, 158, 751], [814, 158, 751],
    [183, 488, 750], [189, 488, 750], [860, 488, 750], [877, 488, 750], [1123, 488, 750],
    [325, 543, 743],
  ]) {
    assert.ok(QUEST_TEXT_NOTES[questId], `${questId} 没有补录`)
    const draft = {
      fleetGoal: {
        groups: [
          { label: 'base', ships: [base], stypes: [], amount: 1 },
          { label: 'other', ships: [101], stypes: [], amount: 1 },
        ],
      },
    }
    rules.augmentShipGroupsFromQuestText(draft, context, `｜｜${QUEST_TEXT_NOTES[questId]}`, LATER_FORM_ZH)
    assert.deepEqual(draft.fleetGoal.groups[0].ships, [base, added], `${questId} 那一组要认 ${added}`)
    assert.deepEqual(draft.fleetGoal.groups[1].ships, [101], `${questId} 别的组不该多认`)
  }
  // 工厂任务里按手写规则判的那几条不放在这一层（它们不读补录），在 kuma-quest-rules 里补
  assert.equal(QUEST_TEXT_NOTES[1160], undefined)
})

// 2026-12-06 玩家反映：季常战果任务 Bq13 不认由良改二偵。由良改二在「六水战驱逐两艘 或 由良改二」的第二支里，
// 11-30 那一轮补的都是没有二选一的门，这条没列进去。用真实 Bq13 解码，补录要落到第二支的由良改二组上
test('真实 Bq13：二选一第二支的由良改二组认由良改二偵，第一支的六水战组不动', () => {
  const master = {
    ...questEntityMaster,
    api_mst_ship: [
      ...questEntityMaster.api_mst_ship,
      { api_id: 750, api_name: '由良改二偵', api_sortno: 1750, api_aftershipid: '0', api_ctype: 20, api_stype: 3 },
    ],
    api_mst_shipupgrade: [
      ...questEntityMaster.api_mst_shipupgrade,
      { api_id: 750, api_current_ship_id: 488, api_original_ship_id: 23, api_upgrade_level: 99 },
    ],
  }
  const context = rules.buildKcwikiRuleContext(master)
  const decoded = rules.decodeKcwikiRequirement(requirements[903], context)
  assert.ok(decoded?.fleetGoal)
  assert.ok(QUEST_TEXT_NOTES[903], '903 没有补录')
  const quest = quests[903]
  // 线上查不到正文时整段补录都不生效（quest-counter 的 questTextOf 返回空串），这里不能拿空对象顶替
  assert.ok(quest?.desc, '任务库里要有 903 的正文')
  rules.augmentShipGroupsFromQuestText(
    decoded,
    context,
    `${quest.desc ?? ''}｜${quest.memo2 ?? ''}｜${QUEST_TEXT_NOTES[903]}`,
  )
  const [rokusui, yura] = decoded.fleetGoal.anyOf
  assert.deepEqual(yura.groups[0].ships, [488, 750])
  assert.ok(!rokusui.groups.some((group) => Array.isArray(group.ships) && group.ships.includes(750)))
  assert.ok(!decoded.fleetGoal.groups[0].ships.includes(750), '旗舰组（夕张改二）不该多认')

  const view = (name) => name === '由良改二偵'
    ? { mstId: 750, name, stype: 3, ctype: 20, lv: 99, soku: 10 }
    : realShipView(name)
  const passed = rules.evaluateFleetGoal(
    decoded.fleetGoal,
    ['夕張改二', '由良改二偵', '吹雪改', '白雪改', '深雪改', '磯波改'].map(view),
    1,
  )
  assert.equal(passed.ok, true)
  assert.equal(passed.alternative, 1)
})
