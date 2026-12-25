// 任务编成条件的两张裁定台账：kcwiki 供给的（quest-source-conflicts）与自己推导的（quest-fleet-rules）。
//
// 每一条都拿日文原文造一支合规舰队、再造几支差一点的：合规的必须过，差一点的必须不过。
// 只看「改成了什么」会漏掉改错方向——偏松是玩家以为做完了其实没算，偏严是算了却说不行。
import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import conflicts from '../dist/main/mg/quest-source-conflicts.js'
import fleetRules from '../dist/main/mg/quest-fleet-rules.js'
import kcwikiRules from '../dist/main/mg/kcwiki-quest-rules.js'
import counter from '../dist/main/mg/quest-counter.js'
import { userDataPathIfAny } from '../scripts/lib/data-dir.mjs'
import { masterRawOf } from '../scripts/lib/quest-engine.mjs'

const { evaluateFleetGoal } = kcwikiRules
const { KNOWN_QUEST_FLEET_CONFLICTS: LEDGER, applyQuestFleetConflicts } = conflicts

// [mstId, 舰种, 舰级, 等级]
const view = ([mstId, stype, ctype = 0, lv = 99]) => ({ mstId, stype, ctype, lv, soku: 10 })
const passes = (goal, ships, deckId = 1) => evaluateFleetGoal(goal, ships.map(view), deckId).ok
const check = (label, goal, good, bad) => {
  for (const ships of good) assert.equal(passes(goal, ships), true, `${label} 拦下了合规编成 ${JSON.stringify(ships)}`)
  for (const [why, ships] of bad) assert.equal(passes(goal, ships), false, `${label} ${why}也放行了`)
}

const DD = [900001, 2]
const DD2 = [900002, 2]
const SS = [900003, 13]
const CL = [900004, 3]

test('自己推导的裁定：照日文原文，合规的过、差一点的不过', () => {
  // 后继形态由主数据给；这里只认裁定里写明的编号
  const ctx = { laterForms: () => [] }
  const goalOf = (questId) => {
    const ruling = fleetRules.FLEET_ARBITRATED[questId]
    assert.ok(ruling?.goal && ruling.jp.length > 20, `${questId} 没有照原文写的门`)
    const rule = fleetRules.deriveFleetRule(questId, '', '', '', ctx)
    assert.equal(rule.approx, ruling.approx === true)
    return rule.fleetGoal
  }
  const cases = {
    365: [[[[43, 2], [42, 2]]], [['没带时雨', [[42, 2], [632, 2]]], ['没带僚舰', [[43, 2], DD]]]],
    918: [[[[630, 6], DD]], [['旗舰不是 Gotland andra', [DD, [630, 6]]], ['没带驱逐舰', [[630, 6], SS]]]],
    925: [[[[698, 11], [900011, 11]], [[646, 11], [900018, 18]]], [
      ['旗舰不是加贺改二', [[900011, 11], [698, 11]]],
      ['加贺一个人顶了两格', [[698, 11], SS]],
      ['僚舰是轻空母', [[698, 11], [900007, 7]]],
    ]],
    930: [[[[542, 2], [563, 2], [564, 2], [648, 2]]], [['少了秋云改二', [[542, 2], [563, 2], [564, 2], DD]], ['夕云没改二', [[133, 2], [563, 2], [564, 2], [648, 2]]]]],
    968: [[[[884, 7], SS], [[522, 7]]], [['云鹰不在旗舰位', [SS, [884, 7]]]]],
    969: [[[[903, 2], [61, 5], [24, 4]]], [['没带天雾改二', [[61, 5], [24, 4], [480, 2]]], ['三选二只带了一艘', [[908, 2], [61, 5], DD]]]],
    977: [[[[911, 8], [546, 9], DD, DD2]], [['驱逐舰只有一艘', [[911, 8], [546, 9], DD]], ['没带武藏改二', [[916, 10], DD, DD2]]]],
    995: [[[[959, 2, 12], [9, 2, 12]]], [['深雪改二一个人顶了两格', [[959, 2, 12], DD]]]],
    998: [[[[961, 2], [633, 2]]], [['没带时雨改三', [[42, 2], [632, 2]]], ['没带僚舰', [[961, 2], DD]]]],
    1004: [[[[502, 6]], [[507, 16], SS]], [['三隈改二不在旗舰位', [SS, [502, 6]]]]],
    1007: [[[[975, 2, 23], CL, DD]], [['春雨改二不在旗舰位', [CL, [975, 2, 23], DD]], ['春雨改二顶了那艘驱逐舰', [[975, 2, 23], CL]]]],
    1013: [[[[979, 1, 117], SS]], [['稻木改二不在旗舰位', [SS, [979, 1, 117]]]]],
    1021: [[[[956, 2], [410, 2]], [[956, 2], [625, 2]]], [['清霜当了旗舰', [[410, 2], [956, 2]]], ['没带清霜或秋霜', [[956, 2], DD]]]],
    1023: [[[[981, 2], [69, 5], [674, 2]]], [
      ['鸟海当了旗舰', [[69, 5], [981, 2], [674, 2]]],
      ['没带鸟海', [[981, 2], [674, 2], [675, 2]]],
      ['没带三十二驱的僚舰', [[981, 2], [69, 5], DD]],
    ]],
    1025: [[[[986, 2, 12], [9, 2, 12]]], [['白雪改二不在旗舰位', [[9, 2, 12], [986, 2, 12]]], ['没带别的吹雪型', [[986, 2, 12], DD]]]],
    1029: [[[[983, 2], [674, 2], [425, 2]]], [['滨波改二自己占了一格', [[983, 2], [674, 2], DD]]]],
    1047: [[[[1034, 2], [69, 5], [70, 5]], [[745, 2], [485, 2], [528, 2]]], [['凉波改二自己占了一格', [[1034, 2], [69, 5], DD]]]],
    1050: [
      [[[119, 4], [118, 4], DD, DD2], [[118, 4], [1071, 4], DD, DD2]],
      [['旗舰不是两人之一', [DD, [119, 4], [118, 4], DD2]], ['驱逐舰只有一艘', [[119, 4], [118, 4], DD]], ['没带大井改二', [[119, 4], DD, DD2]]],
    ],
    1051: [[[[749, 10], [26, 8], [70, 5], [97, 2]]], [
      ['扶桑当了旗舰', [[26, 8], [749, 10], [70, 5], [97, 2]]],
      ['没带扶桑或时雨', [[749, 10], [70, 5], [97, 2]]],
      ['四选二只带了一艘', [[749, 10], [43, 2], [70, 5]]],
    ]],
    1108: [[[[588, 2]], [[145, 2], SS]], [['秘书舰不是她', [SS, [588, 2]]]]],
    1137: [[[[900117, 1, 117]]], [['秘书舰不是鹈来型', [SS, [900117, 1, 117]]]]],
    1155: [[[[421, 2, 54, 70]]], [['秘书舰不是秋月型', [SS, [421, 2, 54]]], ['等级不够', [[421, 2, 54, 69]]]]],
    1158: [[[[528, 2], [674, 2], [675, 2], [484, 2]]], [['早波自己占了一格', [[528, 2], [674, 2], [675, 2], DD]], ['早波不在旗舰位', [[674, 2], [528, 2], [675, 2], [484, 2]]]]],
    1159: [[[[894, 7]]], [['秘书舰不是凤翔改二', [SS, [899, 7]]]]],
    1161: [[[[1031, 11]]], [['秘书舰不是飞龙改二', [SS, [196, 11]]]]],
  }
  const ruled = Object.entries(fleetRules.FLEET_ARBITRATED).filter(([, entry]) => entry.goal).map(([questId]) => questId)
  assert.deepEqual(ruled.sort(), Object.keys(cases).sort(), '每条照原文写的门都要有合规与不合规两种编成')
  for (const [questId, [good, bad]] of Object.entries(cases)) check(questId, goalOf(Number(questId)), good, bad)
  // 「第一艦隊に」：编在别的队里不算
  assert.equal(passes(goalOf(1158), [[528, 2], [674, 2], [675, 2], [484, 2]], 2), false)
  // 轻巡写法各家不一，取宽的那条要标 ≈
  assert.equal(fleetRules.FLEET_ARBITRATED[1007].approx, true)
})

test('正文写了旗舰却没读出来时标 ≈，写明不限旗舰的不标', () => {
  const raw = { api_mst_ship: [], api_mst_stype: [{ api_id: 2, api_name: '駆逐艦' }], api_mst_slotitem: [], api_mst_slotitem_equiptype: [] }
  const ctx = fleetRules.buildFleetRuleContext(raw, { entities: { shipType: { 2: { ja: '駆逐艦', zh: '驱逐舰' } } } })
  const derive = (desc) => fleetRules.deriveFleetRule(999999, 'ZZ1', desc, '', ctx)
  assert.equal(derive('编成以不存在的舰为旗舰，并含有驱逐舰1只以上的舰队').approx, true)
  assert.equal(derive('编成含有驱逐舰1只以上的舰队').approx, false)
  assert.equal(derive('编成含有驱逐舰1只以上的舰队，旗舰可任意').approx, false)
  assert.equal(derive('编成以不存在的舰为第一舰队旗舰，并含有驱逐舰1只以上的舰队').approx, true)
  assert.equal(derive('编成含有驱逐舰1只以上的舰队，击沉敌舰队旗舰').approx, false)
})

test('修正台账：每条都有日文原文与旁证，编号不重复', () => {
  const ids = LEDGER.map((entry) => entry.questId)
  assert.equal(new Set(ids).size, ids.length)
  for (const entry of LEDGER) {
    assert.ok(entry.jp.length > 20, `${entry.code} 没留日文原文`)
    assert.ok(entry.third.length > 0 && entry.why.length > 0, `${entry.code} 没写旁证或错在哪`)
    assert.ok(entry.ops.length > 0)
  }
})

test('修正台账：要改的东西对不上就整条不动', () => {
  const make = (goal, source = 'kcwiki') => new Map([[180, { source, tasks: [], fleetGoal: goal }]])
  const upstream = () => ({
    fleetId: 1,
    groups: [
      { label: '長門改二', ships: [541], stypes: [], amount: 1 },
      { label: '陸奥改', ships: [276], stypes: [], amount: 1 },
    ],
  })
  const good = make(upstream())
  assert.equal(applyQuestFleetConflicts(good), 1)
  assert.equal(good.get(180).fleetGoal.groups[0].flagship, true)
  assert.equal(good.get(180).fleetGoal.groups[1].position, 2)
  // 第一步改得动、第二步改不动：不许留半套
  const half = upstream()
  half.groups[1].position = 3
  const skipped = []
  const partial = make(structuredClone(half))
  assert.equal(applyQuestFleetConflicts(partial, (entry, reason) => { if (entry.questId === 180) skipped.push(reason) }), 0)
  assert.deepEqual(partial.get(180).fleetGoal, half)
  assert.equal(skipped.length, 1)
  // 上游自己补上旗舰了：同样撒手
  const fixed = upstream()
  fixed.groups[0].flagship = true
  assert.equal(applyQuestFleetConflicts(make(structuredClone(fixed))), 0)
  // 换了供给方：不碰
  const other = make(upstream(), 'kuma')
  assert.equal(applyQuestFleetConflicts(other), 0)
  assert.deepEqual(other.get(180).fleetGoal, upstream())
})

test('上游用来凑满 6 艘的「任意艦」不当必须项，原文写明隻数的才留', () => {
  const filler = (amount) => ({ label: '任意艦', ships: 'any', stypes: [], amount })
  const dd = { label: '駆逐', ships: [], stypes: [2], amount: 4 }
  const fight = { kind: 'bossKill', map: [2, 3], rank: 6, count: 1 }
  const trackers = new Map([
    [880, { source: 'kcwiki', tasks: [fight], fleetGoal: { groups: [dd, filler(2)] } }],
    [320, { source: 'kcwiki', tasks: [{ ...fight, fleetGoal: { groups: [dd, filler(2)] } }] }],
    [332, { source: 'kcwiki', tasks: [fight], fleetGoal: { groups: [dd, filler(2)] } }], // 原文「6隻編成」
    [271, { source: 'kcwiki', tasks: [fight], fleetGoal: { groups: [dd, filler(1)] } }], // 原文「他1隻」
    [877, { source: 'kcwiki', tasks: [fight], fleetGoal: { groups: [dd, filler(2)] } }], // 原文「計6隻」
    [153, { source: 'kcwiki', tasks: [], fleetGoal: { groups: [dd, filler(2)] } }], // 编成任务「4隻以上」
    [219, { source: 'kcwiki', tasks: [fight], fleetGoal: { groups: [dd, { ...filler(2), speedMin: 10 }] } }], // 带条件的不是凑数
    [1, { source: 'kcwiki', tasks: [fight], fleetGoal: { groups: [{ ...filler(1), flagship: true, lv: 90 }] } }],
    [2, { source: 'kuma', tasks: [fight], fleetGoal: { groups: [dd, filler(2)] } }],
  ])
  assert.equal(conflicts.dropFillerGroups(trackers), 2)
  assert.deepEqual(trackers.get(880).fleetGoal.groups, [dd])
  assert.deepEqual(trackers.get(320).tasks[0].fleetGoal.groups, [dd])
  for (const questId of [332, 271, 877, 153, 219, 1, 2]) {
    assert.ok(trackers.get(questId).fleetGoal.groups.some((group) => group.ships === 'any'), `${questId} 的隻数要求被拆掉了`)
  }
})

test('修正台账：编成门挂在每条动作上的也要改到', () => {
  const group = () => ({ label: '軽空母 / 軽巡', ships: [], stypes: [7, 3], amount: 1 })
  const trackers = new Map([[280, { source: 'kcwiki', tasks: [
    { kind: 'bossKill', map: [1, 2], rank: 6, count: 1, fleetGoal: { groups: [group()] } },
    { kind: 'bossKill', map: [1, 3], rank: 6, count: 1, fleetGoal: { groups: [group()] } },
  ] }]])
  assert.equal(applyQuestFleetConflicts(trackers), 1)
  for (const task of trackers.get(280).tasks) assert.deepEqual(task.fleetGoal.groups[0].stypes, [7, 3, 4, 21])
})

const lodePath = (id) => new URL(`../assets/lodes/${id}.json`, import.meta.url)
const snapshotPath = userDataPathIfAny('snapshots', 'kcsapi_api_start2_getData.json')
const ready = snapshotPath && fs.existsSync(snapshotPath) && fs.existsSync(lodePath('kcwiki-quest-req')) && fs.existsSync(lodePath('quests-scn'))

test('装上真矿脉之后：两张台账全部生效，合规的过、差一点的不过', { skip: !ready && '本机没有 api_start2 快照或任务包' }, () => {
  const snapshot = JSON.parse(fs.readFileSync(snapshotPath, 'utf8'))
  const lodes = new Map()
  const engine = counter.createQuestEngine({
    getLode: (id) => {
      if (!lodes.has(id)) lodes.set(id, fs.existsSync(lodePath(id)) ? JSON.parse(fs.readFileSync(lodePath(id), 'utf8')) : null)
      return lodes.get(id)
    },
    ledger: { loadSnapshot: () => snapshot, loadQuestProgress: () => ({}), saveQuestProgress: () => {}, deleteQuestProgress: () => {} },
    store: { getState: () => ({ player: { quests: {}, decks: [], ships: {}, slotitems: {}, materials: [], useitems: {} }, sortie: null }) },
    send: () => {},
  })
  const warnings = []
  const { warn, log } = console
  console.warn = (text) => warnings.push(`${text}`)
  console.log = () => {}
  try { engine.init() } finally { Object.assign(console, { warn, log }) }
  assert.deepEqual(warnings.filter((text) => text.includes('修正台账')), [])
  const { trackers } = engine.state()
  const goalOf = (questId) => trackers[questId].fleetGoal
  assert.equal(trackers[277].tasks[0].rank, 5)
  assert.deepEqual(trackers[905].tasks.filter((task) => task.kind === 'bossKill').map((task) => task.rank), [5, 5, 5, 5])
  assert.equal(trackers[905].approx, true)

  const BB = (n, lv) => [900100 + n, 9, 37, lv]
  const cases = {
    134: [[[[1, 2, 0, 90]], [[1, 2, 0, 99]]], [['89 级', [[1, 2, 0, 89]]], ['100 级', [[1, 2, 0, 100]]]]],
    145: [[[BB(1), BB(2), BB(3), CL]], [['带了四艘战舰', [BB(1), BB(2), BB(3), BB(4), CL]]]],
    259: [[[BB(1), BB(2), BB(3), CL]], [['带了四艘战舰', [BB(1), BB(2), BB(3), BB(4), CL]]]],
    155: [[[[437, 2], [35, 2], [36, 2], [37, 2]]], [['多带了一艘', [[437, 2], [35, 2], [36, 2], [37, 2], DD]]]],
    175: [[[[463, 2], [199, 2], [97, 2], [98, 2]]], [['多带了一艘', [[463, 2], [199, 2], [97, 2], [98, 2], DD]]]],
    186: [[[[463, 2], [199, 2], [490, 2], [489, 2]]], [['多带了一艘', [[463, 2], [199, 2], [490, 2], [489, 2], DD]]]],
    192: [[[[198, 2], [464, 2], [225, 2], [226, 2]]], [['多带了一艘', [[198, 2], [464, 2], [225, 2], [226, 2], DD]]]],
    194: [[[[477, 3], [478, 3]]], [['多带了一艘', [[477, 3], [478, 3], DD]]]],
    180: [[[[541, 9], [276, 9], DD]], [['陆奥改当了旗舰', [[276, 9], [541, 9]]], ['陆奥改不在 2 号位', [[541, 9], DD, [276, 9]]]]],
    235: [[[DD, [900021, 21], DD2, [900005, 1]], [CL, DD, DD2, [900005, 1]]], [['没带轻巡级', [DD, DD2, [900005, 1], [900006, 1]]]]],
    272: [[[CL, [271, 5], DD, DD2]], [['没带摩耶改', [CL, [68, 5], DD, DD2]]]],
    280: [[[[900021, 21], DD, DD2, [900005, 1]], [[900024, 4], DD, DD2, [900005, 1]], [[900007, 7], DD, DD2, [900005, 1]]], [['没带轻空母或轻巡级', [DD, DD2, [900005, 1], SS]]]],
    284: [[[[900021, 21], DD, DD2, [900005, 1]]], [['没带轻空母或轻巡级', [DD, DD2, [900005, 1], SS]]]],
    285: [[[[900011, 11]], [[900018, 18]]], [['轻空母当旗舰', [[900007, 7], [900011, 11]]]]],
    331: [[[[900011, 11], [900018, 18], DD, DD2]], [['拿轻空母凑数', [[900011, 11], [900007, 7], DD, DD2]]]],
    814: [[[DD, [158, 3], [469, 2], [145, 2], DD2, SS], [[158, 3], [469, 2], [145, 2], DD, DD2]], [['没带川内改二', [DD, CL, [469, 2], [145, 2], DD2, SS]]]],
    878: [[[[900021, 21], DD, DD2, [900005, 1]], [[900024, 4], DD, DD2, [900005, 1]]], [['旗舰是轻空母', [[900007, 7], DD, DD2, [900005, 1]]]]],
    887: [[[[477, 3], [478, 3], DD, DD2]], [['天龙没改二', [[213, 3], [478, 3], DD, DD2]], ['龙田没改二', [[477, 3], [52, 3], DD, DD2]]]],
    135: [[[[1, 2, 0, 100], DD, DD2, CL, SS, [900005, 1]]], [['旗舰 99 级', [[1, 2, 0, 99], DD, DD2, CL, SS, [900005, 1]]]]],
  }
  assert.deepEqual(Object.keys(cases).map(Number).sort((a, b) => a - b), LEDGER.map((entry) => entry.questId).sort((a, b) => a - b))
  for (const [questId, [good, bad]] of Object.entries(cases)) check(questId, goalOf(Number(questId)), good, bad)
  for (const questId of [134, 135]) assert.equal(goalOf(questId).fleetId, 1)
  // 编成任务的隻数照旧：A51 4 隻以上
  assert.equal(passes(goalOf(153), [[51, 3], [52, 3], DD]), false)
  assert.equal(passes(goalOf(153), [[51, 3], [52, 3], DD, DD2]), true)
  // 工厂任务的秘书舰 = 第一舰队旗舰
  for (const questId of [1108, 1123, 1137, 1148, 1152, 1153, 1154, 1155, 1158, 1159, 1161, 1164]) {
    assert.equal(goalOf(questId).fleetId, 1, `${questId} 没限第一舰队`)
  }
  assert.deepEqual(goalOf(887).groups.slice(0, 2).map((group) => group.label), ['天龙改二', '龙田改二'])
  // 原文只写「第十七駆逐隊4隻を編成」，没说不许带别的，也只有一家写 only
  assert.equal(goalOf(195).allowOnlyGoalShips, undefined)
  // 「任意艦」凑数：4 艘驱逐舰的队就够，原文写明 6 隻的那条照旧要 6 艘
  assert.equal(passes(goalOf(880), [DD, DD2, [900012, 2], [900013, 2]]), true)
  assert.equal(passes(goalOf(332), [CL, DD, DD2, [900012, 2], [900013, 2]]), false)
  assert.equal(passes(goalOf(134), [[1, 2, 0, 95]], 2), false, '第二舰队也放行了')
  // 名单逐艘核：这里写舰名、代码里写编号，两边各走各的，抄错编号或漏了形态都会对不上。
  // 「鳥海*」= 她的所有形态；写明「改二」的只列写明的
  const named = (list) => list.flatMap((name) => {
    const hits = masterRawOf(snapshot).api_mst_ship.filter((ship) => ship.api_sortno > 0
      && (name.endsWith('*') ? new RegExp(`^${name.slice(0, -1)}(改|丁|乙|航改|甲|$)`).test(ship.api_name) : ship.api_name === name))
    assert.ok(hits.length, `主数据里没有「${name}」`)
    return hits.map((ship) => ship.api_id)
  }).sort((a, b) => a - b)
  const rosters = {
    365: [['時雨*'], ['白露*', '有明*', '夕暮*']],
    918: [['Gotland andra']],
    925: [['加賀改二', '加賀改二戊', '加賀改二護']],
    930: [['夕雲改二'], ['巻雲改二'], ['風雲改二'], ['秋雲改二']],
    968: [['八幡丸', '雲鷹', '雲鷹改', '雲鷹改二']],
    969: [['天霧改二', '天霧改二丁'], ['青葉*', '大井*', '狭霧*']],
    977: [['大和改二', '大和改二重'], ['武蔵改二']],
    995: [['深雪改二']],
    998: [['時雨改三'], ['白露*', '有明*', '夕暮*']],
    1004: [['三隈改二', '三隈改二特']],
    1007: [['春雨改二']],
    1013: [['稲木改二']],
    1021: [['早霜改二'], ['清霜*', '秋霜*']],
    1023: [['藤波改二'], ['鳥海*'], ['玉波*', '涼波*', '早波*', '浜波*']],
    1025: [['白雪改二']],
    1029: [['浜波改二'], ['玉波*', '涼波*', '藤波*', '早波*', '朝霜*']],
    1047: [['涼波改二', '涼波改二補'], ['鳥海*', '鈴谷*', '最上*', '能代*', '玉波*', '藤波*', '早波*']],
    1050: [['北上改二', '北上改三'], ['大井改二'], ['大井改二'], ['北上改二', '北上改三']],
    1051: [['山城改二補'], ['扶桑*', '時雨*'], ['最上*', '満潮*', '朝雲*', '山雲*']],
    1108: [['山風改二', '山風改二丁', '時雨改二', '時雨改三']],
    1158: [['早波*'], ['玉波*', '涼波*', '藤波*', '浜波*']],
    1159: [['鳳翔改二', '鳳翔改二戦']],
    1161: [['飛龍改二', '飛龍改三']],
    // 后来实装的形态一并算
    138: [['飛龍改二', '飛龍改三'], ['蒼龍*']],
    141: [['蒼龍改二'], ['飛龍改二', '飛龍改三']],
    167: [['翔鶴改二', '翔鶴改二甲'], ['瑞鶴改二', '瑞鶴改二甲']],
    173: [['川内改二', '川内改二偵'], ['江風改二'], ['時雨改二', '時雨改三']],
    164: [['瑞鶴改', '瑞鶴改二', '瑞鶴改二甲'], ['瑞鳳', '瑞鳳改', '瑞鳳改二', '瑞鳳改二乙'], ['千歳航', '千歳航改', '千歳航改二'], ['千代田航', '千代田航改', '千代田航改二']],
    165: [['伊勢改', '伊勢改二'], ['日向改', '日向改二']],
    166: [['瑞鶴改', '瑞鶴改二', '瑞鶴改二甲'], ['瑞鳳改', '瑞鳳改二', '瑞鳳改二乙'], ['千歳航', '千歳航改', '千歳航改二'], ['千代田航', '千代田航改', '千代田航改二'], ['伊勢改', '伊勢改二'], ['日向改', '日向改二']],
    293: [['瑞鶴改', '瑞鶴改二', '瑞鶴改二甲'], ['瑞鳳', '瑞鳳改', '瑞鳳改二', '瑞鳳改二乙'], ['千歳航', '千歳航改', '千歳航改二'], ['千代田航', '千代田航改', '千代田航改二']],
    294: [['瑞鶴改', '瑞鶴改二', '瑞鶴改二甲'], ['瑞鳳改', '瑞鳳改二', '瑞鳳改二乙'], ['千歳航', '千歳航改', '千歳航改二'], ['千代田航', '千代田航改', '千代田航改二'], ['伊勢改', '伊勢改二'], ['日向改', '日向改二']],
    182: [['伊勢改', '伊勢改二', '日向改', '日向改二'], ['伊勢改', '伊勢改二', '日向改', '日向改二']],
    189: [['村雨改二'], ['由良改二', '由良改二偵', '夕立改二', '春雨改', '春雨改二', '五月雨改', '五月雨改補', '秋月改', '秋月改二']],
    877: [['村雨改二'], ['由良改二', '由良改二偵', '夕立改二', '春雨改', '春雨改二', '五月雨改', '五月雨改補', '秋月改', '秋月改二']],
    191: [['浦風改', '浦風丁改'], ['谷風改', '谷風丁改'], ['磯風乙改'], ['浜風乙改']],
    837: [['鬼怒改二'], ['浦波改', '浦波改二']],
    856: [['長門改二'], ['陸奥改', '陸奥改二']],
    1148: [['白雪改二', '吹雪改二', '吹雪改三', '吹雪改三護(六式)']],
    180: [['長門改二'], ['陸奥改', '陸奥改二']],
    186: [['朝潮改二', '朝潮改二丁'], ['大潮改二'], ['荒潮改二'], ['満潮改二']],
    250: [['飛龍改二', '飛龍改三'], ['蒼龍*']],
    251: [['蒼龍改二'], ['飛龍改二', '飛龍改三']],
    806: [['霞改二', '霞改二乙']],
    814: [['川内改二', '川内改二偵'], ['江風改二'], ['時雨改二', '時雨改三']],
    887: [['天龍改二'], ['龍田改二']],
    943: [['龍鳳改二', '龍鳳改二戊'], ['時雨改二', '時雨改三']],
  }
  const ruled = Object.entries(fleetRules.FLEET_ARBITRATED).filter(([, entry]) => entry.goal).map(([questId]) => Number(questId))
  assert.deepEqual(ruled.filter((questId) => !rosters[questId]), [1137, 1155], '只有写舰级的两条不用列舰名')
  for (const [questId, expected] of Object.entries(rosters)) {
    const goal = goalOf(questId)
    const lists = [...goal.groups, ...(goal.anyOf ?? []).flatMap((option) => option.groups)]
      .filter((group) => Array.isArray(group.ships) && group.ships.length)
      .map((group) => [...group.ships].sort((a, b) => a - b))
    const key = (list) => list.map((ids) => ids.join(',')).sort()
    assert.deepEqual(key(lists), key(expected.map(named)), `${questId} 的舰名单对不上`)
  }
  // 舰种名单
  const stypesOf = (questId, type) => goalOf(questId).groups.find((group) => group.stypes.includes(type)).stypes
  for (const questId of [285, 331, 343, 925]) assert.deepEqual([...stypesOf(questId, 11)].sort(), [11, 18], `${questId} 的正规空母漏了装甲空母`)
  for (const questId of [235, 280, 284, 878, 1007]) for (const type of [3, 4, 21]) assert.ok(stypesOf(questId, 3).includes(type), `${questId} 的轻巡级漏了舰种 ${type}`)
  // 对照：只写「空母」的演习照旧收轻空母（Cq1「航空母艦旗艦」）
  assert.equal(passes(goalOf(330), [[900007, 7], [900011, 11], DD, DD2]), true)
})
