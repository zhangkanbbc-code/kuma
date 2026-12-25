import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import { userDataPathIfAny } from '../scripts/lib/data-dir.mjs'
import { auditQuestFleetGates, fleetGateBody } from '../scripts/lib/quest-fleet-gate-audit.mjs'
import { runFleetGateAudit } from '../scripts/quest-fleet-gate-audit.mjs'

const snapshotFile = userDataPathIfAny('snapshots', 'kcsapi_api_start2_getData.json')
const hasSnapshot = Boolean(snapshotFile) && fs.existsSync(snapshotFile)

const tracker = (groups) => ({ source: 'kuma', approx: false, fleetGoal: { groups } })

test('编成门体检三态：门低于正文可疑、相等或更高未报警、无舰数不能比较', () => {
  const quests = {
    1: { code: 'C1', desc: '编入4只以上精锐驱逐舰' },
    2: { code: 'B1', desc: '从中任选两艘', memo2: '包含三名舰娘' },
    3: { code: 'F1', desc: '废弃装备5个，S胜6次', memo: '奖励9艘' },
    4: { code: 'A1', desc: '编成２隻以上' },
  }
  const trackers = {
    1: tracker([{ label: '具名旗舰', amount: 1, ships: [1] }, { label: '驱逐', amount: 1, stypes: [2] }]),
    2: tracker([{ label: '具名组', amount: 1, ships: [1] }, { label: '任意', amount: 2, ships: 'any' }]),
    3: tracker([{ label: '秘书舰', amount: 1 }]),
    4: tracker([{ label: '其它舰', amount: 3, ships: 'other' }]),
    5: { source: 'poi', tasks: [] }, // 无编成门不纳入体检。
  }
  const before = structuredClone({ quests, trackers })
  const result = auditQuestFleetGates(quests, trackers)
  assert.deepEqual(result.summary, { total: 4, sources: { kuma: 4 }, clear: 2, noCount: 1, suspicious: 1 })
  assert.deepEqual(result.rows.map((row) => row.status), ['suspicious', 'clear', 'noCount', 'clear'])
  assert.deepEqual(result.rows.map((row) => row.maxTextShips), [4, 3, null, 2])
  assert.deepEqual(result.suspicious[0].groups, [{ label: '具名旗舰', amount: 1 }, { label: '驱逐', amount: 1 }])
  assert.deepEqual({ quests, trackers }, before, '纯函数不修改输入')
})

test('编成门体检排除嵌套括号，兼容中文数字和 desc/memo2 的最大舰数', () => {
  const quest = { code: 'B1', desc: '旗舰一艘（说明十艘(另有99隻)）', memo2: '同伴四只；总计五艘（奖励六艘）' }
  assert.equal(fleetGateBody(quest), '旗舰一艘 同伴四只;总计五艘')
  const result = auditQuestFleetGates({ 1: quest }, { 1: { ...tracker([{ label: '舰娘', amount: 4 }]), approx: true } })
  assert.equal(result.suspicious[0].maxTextShips, 5)
  assert.equal(result.suspicious[0].approx, true)
  assert.match(result.suspicious[0].excerpt, /总计五艘/)
  assert.doesNotMatch(result.suspicious[0].excerpt, /99|奖励/)
})

test('范围上限仍是机械可疑项，不用任务特判或上限冒充最低舰数来隐藏它', () => {
  const result = auditQuestFleetGates({ 1: { code: 'By14', desc: '旗舰，僚舰1～3艘海防舰' } }, {
    1: { ...tracker([{ label: '旗舰', amount: 1 }, { label: '海防舰', amount: 1 }]),
      fleetGoal: { groups: [{ label: '旗舰', amount: 1 }, { label: '海防舰', amount: 1 }], maxShips: 4, allowOnlyGoalShips: true } },
  })
  assert.equal(result.suspicious[0].requiredShips, 2)
  assert.equal(result.suspicious[0].maxTextShips, 3)
})

// 2026-09-08 体检已核清单：前十条沿用派单的逐条日文复核结论；只解释数字，不改门。
const REVIEWED = {
  A85: '4 是第二一驱逐队 3～4 艘范围的上限，具名舰下限为 3。',
  B9: '六艘指补充说明中的全队规模，不能把它当成指定舰组的数量。',
  B32: '3/4 只出现在禁止编成与航向偏离说明中，不是最低要求。',
  B65: '「其他五艘任意」是自由位数量，原文只指定大潮旗舰。',
  B86: '原文是计 5 艘（鬼怒改二、浦波改、驱逐 3），备注的 6 艘含 1 个自由位。',
  B117: '6 是含自由位的全队规模，具名旗舰与甲型驱逐僚舰共要求 3 艘。',
  By2: '5 是全队上限，最低要求为 3 艘海防舰。',
  B147: '4 只是自由舰数量，指定美军舰娘要求 2 艘。',
  B154: '4 只是自由位数量，指定赤城与加贺各 1 艘。',
  B155: '5 是全队上限，具名门只要求羽黑旗舰 1 艘。',
  B184: '四艘是任意舰数量，第十五驱逐队改二指定组只要求 2 艘。',
  B185: '四艘是任意舰数量，指定美驱组只要求 2 艘。',
  // By14 修后最低 2 艘仍小于正文范围上限 3；按原判据必须保留这条误报。
  By14: '3 是僚舰 1～3 艘范围的上限；鹈来型旗舰加至少 1 艘海防僚舰，全队最多 4 艘。',
}

test(
  '真实全库编成门可疑清单必须精确等于已核清单，新增或消失均要求复核',
  { skip: hasSnapshot ? false : '缺主数据快照（snapshots/kcsapi_api_start2_getData.json），跳过全库对账' },
  async () => {
  const result = await runFleetGateAudit()
  // 2026-09-11 定号表补入 2609Cw1、By17、By18 的编成门，三条均由 kuma 提供。
  // 2026-09-15 B217/F143 新增两道编成门，均由逐项复核后的 kuma 规则提供。
  // 2026-09-17 B138 / Bq13 的同任务不同编成 or 由 kcwiki 层接住，不再整条丢门。
  // 2026-10-16 季节页移出六道旧门、加入四道万圣节门；仅更新审计快照，不修门。
  // 万圣节编成门补严：359 新增一道门，1038 已满足四艘及旗舰，不再列为可疑。
  // 2026-10-21 五条万圣节已定号，剩 B218 假设认领；B205 新增一道自研编成门。
  // 维护者裁决 2026-11-15：九道万圣节门退场，两道新演习门假设认领后进入审计。
  // 舰娘百科「任务/最新任务」2026-11-25 修订：秋刀鱼 2611Cw3、2611F1、2611F2 尚无编号，假设认领后进入审计，
  // 自研规则新增两道编成门（kuma 138 → 140）。
  // 舰娘百科「任务/最新任务」2026-12-20 修订：秋刀鱼祭与秋月型演习的门退场，圣诞四条与 B219 的门进入审计，
  // B218 定号 1053（kuma 140 → 141）。
  assert.equal(result.summary.total, 402)
  assert.deepEqual(result.summary.sources, { kcwiki: 261, kuma: 141 })
  // 舰娘百科任务页 2026-11-17 修订：2611Cw2 定号 386，移出假设认领。
  // 2026-11-25 游戏任务列表核出 2611Cw3＝369，经定号表移出假设认领。
  // 2026-12-02 游戏任务列表核出 2611F1＝1110，经定号表移出假设认领。
  // 2026-12-23 B218 核出 1053，2611F2 退场，不再有假设认领。
  assert.equal(result.unnumbered.length, 0)
  // F144 的旗舰装备槽要求由准备项表达；机械体检按‘旗舰’将其列为缺编成门。
  // 维护者裁决 2026-11-15：F144 已定号，不再计入未定号缺门清单。
  // 2611F1 的旗舰（野埼或已结婚的长波）与第 1 格战斗粮食要求同属准备项；2026-12-02 定号 1110 后
  // 与 F144 同样不再计入未定号缺门清单。
  assert.deepEqual(result.missing.map((row) => row.code), [])
  assert.deepEqual(result.suspicious.map((row) => row.code).sort(), Object.keys(REVIEWED).sort())
  for (const code of ['C57', 'B194', 'B204', 'F138']) {
    assert.equal(result.rows.find((row) => row.code === code)?.status, 'clear', code)
  }
  assert.equal(result.rows.find((row) => row.code === 'By14')?.requiredShips, 2)
  // 圣诞第三条：11 项名单任取 2 艘且旗舰在内（自研推导曾读成 11 艘全要）；第四条 3 艘且旗舰在内
  for (const [code, requiredShips] of [['2612B1', 4], ['2612B2', 2], ['2612B3', 2], ['2612B4', 3], ['B219', 2]]) {
    const row = result.rows.find((one) => one.code === code)
    assert.equal(row?.requiredShips, requiredShips, code)
    assert.equal(row?.source, 'kuma', code)
  }
})
