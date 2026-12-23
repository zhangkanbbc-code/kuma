import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'

import { MAINTAINER_QUEST_NO_CORRECTIONS, parseKcwikiQuestPages } from '../scripts/lib/kcwiki-quests-scn.mjs'

const equipNames = new Map([
  [75, '鼓筒（运输用）'],
  [351, '试制 秋水'],
])

const PAGE = `
{{任务表/页首}}
{{任务表| type =编制| 编号 =A1|<!--101-->|前置 =
| 日文任务名字 =はじめての「編成」！| 日文任务说明 =2隻以上の艦で編成される「艦隊」を編成せよ！
| 中文任务名字 =初次的「编成」！| 中文任务说明 =以两艘以上的阵容编成「舰队」！
| 燃料 =20| 弹药 =20| 钢铁 =0| 铝 =0| 奖励 =[[文件:KanMusu012Banner.jpg|link=白雪]]
| 备注 =}}
{{任务表| type =出击| 编号 =B1| <!--201-->| 前置 =A1| 前置2 =A3| 前置3 =
| 中文任务名字 =击破敌舰队！| 中文任务说明 =在[[6-1|中部海域哨戒战(6-1)]]出击！
| 奖励 ={{高速建造材}}*1 {{装备奖励|编号 = 075}}×2 <b style="color:#F00">第2舰队开启</b>
| 备注 ='''出击胜利一次'''}}
{{任务表| type =出击| 编号 =B2|<!---->| 前置 =
| 日文任务名字 = 未定の任務? | 中文任务名字 =还没定号的任务| 中文任务说明 =保留在未定号区
| 奖励 =| 备注 =}}
{{任务尾}}
`

const LATER_PAGE = `
{{任务表| type =出击| 编号 =B1| <!--201-->| 前置 =A1
| 中文任务名字 =后一张页覆盖前一张| 中文任务说明 =同号后者胜
| 奖励 ={{装备奖励|编号=351}}| 备注 =}}
`

test('kcwiki 任务页:api_id 取模板内首个注释,未定号保留六字段及原日文标题', () => {
  const { quests, unnumbered, stats } = parseKcwikiQuestPages([PAGE], equipNames)
  assert.deepEqual(Object.keys(quests).sort(), ['101', '201'])
  assert.equal(stats.withoutId, 1)
  assert.deepEqual(stats.withoutIdRows, [{ code: 'B2', name: '还没定号的任务' }])
  assert.equal(quests['101'].code, 'A1')
  assert.deepEqual(unnumbered.B2, {
    code: 'B2', name: '还没定号的任务', desc: '保留在未定号区',
    memo: '奖励:', memo2: '', pre: [], titleJa: '未定の任務?',
  })
  assert.deepEqual(Object.keys(quests['101']).sort(), ['code', 'desc', 'memo', 'memo2', 'name', 'pre'])
})

test('kcwiki 任务页:前置只收纯字母数字的码,空值与多值不误收', () => {
  const { quests } = parseKcwikiQuestPages([PAGE], equipNames)
  assert.deepEqual(quests['101'].pre, [])
  assert.deepEqual(quests['201'].pre, ['A1', 'A3'])
})

test('kcwiki 任务页:奖励里的图片链取 link= 目标,装备奖励换成装备中文名', () => {
  const { quests } = parseKcwikiQuestPages([PAGE], equipNames)
  // [[文件:…|link=白雪]] → 「白雪」;memo 一律带「奖励:」前缀
  assert.equal(quests['101'].memo, '奖励:「白雪」')
  // {{高速建造材}}*1 → 高速建造材×1;{{装备奖励|编号=075}} → 装备中文名;
  // HTML 标签整条换成一个空格(所以 <b> 里的字留下、标签本身不留)
  assert.equal(quests['201'].memo, '奖励:高速建造材×1 鼓筒（运输用）×2  第2舰队开启')
})

test('kcwiki 任务页:wiki 版式怪癖照旧保留(带竖线的内链文本、去掉的三引号)', () => {
  const { quests } = parseKcwikiQuestPages([PAGE], equipNames)
  // [[6-1|中部海域哨戒战(6-1)]] → 「6-1|中部海域哨戒战(6-1)」——竖线留着。
  // 这不是好格式,但它是换源前既有的产物形态,消费端按它写的,别顺手"修好"。
  assert.equal(quests['201'].desc, '在「6-1|中部海域哨戒战(6-1)」出击！')
  assert.equal(quests['201'].memo2, '出击胜利一次')
})

test('kcwiki 任务页:同号同码条目后一张页胜出', () => {
  const { quests, stats } = parseKcwikiQuestPages([PAGE, LATER_PAGE], equipNames)
  assert.equal(quests['201'].code, 'B1')
  assert.equal(quests['201'].name, '后一张页覆盖前一张')
  assert.equal(quests['201'].memo, '奖励:试制 秋水')
  assert.equal(stats.duplicates, 1)
  assert.equal(stats.conflicts, 0)
})

test('kcwiki 任务页:仅定号表已写入的 id 跳过异码注释并记录冲突', () => {
  const { quests, stats } = parseKcwikiQuestPages([
    '{{任务表|编号=Cs8|<!---->|中文任务名字=秋季大演习|奖励=工厂资源×1}}',
    '{{任务表|编号=未知新码|<!--313-->|中文任务名字=错号新任务}}',
  ], equipNames)
  assert.deepEqual(Object.keys(quests), ['313'])
  assert.equal(quests['313'].code, 'Cs1')
  assert.equal(quests['313'].name, '秋季大演习')
  assert.equal(quests['313'].memo, '奖励:工厂资源×1')
  assert.equal(stats.duplicates, 0)
  assert.equal(stats.conflicts, 1)
  assert.deepEqual(stats.conflictRows, [{ id: 313, kept: 'Cs1', skipped: '未知新码', name: '错号新任务' }])
  assert.deepEqual(stats.crossPageCodeChanges, [])
})

test('kcwiki 任务页:普通注释同号异码在同页与跨页均后者胜,不记定号表冲突', () => {
  const later = LATER_PAGE.replace('编号 =B1|', '编号 =B1改|')
  for (const pages of [[PAGE + later], [PAGE, later]]) {
    const { quests, stats } = parseKcwikiQuestPages(pages, equipNames)
    assert.equal(quests['201'].code, 'B1改')
    assert.equal(quests['201'].name, '后一张页覆盖前一张')
    assert.equal(quests['201'].memo, '奖励:试制 秋水')
    assert.equal(stats.duplicates, 1)
    assert.equal(stats.conflicts, 0)
    assert.deepEqual(stats.conflictRows, [])
    assert.deepEqual(stats.crossPageCodeChanges, pages.length === 1 ? [] : [{ id: 201, from: 'B1', to: 'B1改' }])
  }
})

test('kcwiki 任务页:跨页改码只记信息,同页改码和跨页同码不列', () => {
  const { quests, stats } = parseKcwikiQuestPages([
    '{{任务表|编号=C10|<!--313-->}}{{任务表|编号=Cs1|<!--313-->}}' +
      '{{任务表|编号=B1|<!--201-->}}',
    '{{任务表|编号=Cs8|<!---->}}{{任务表|编号=B1|<!--201-->}}' +
      '{{任务表|编号=B1改|<!--201-->}}{{任务表|编号=C11|<!--314-->}}{{任务表|编号=Cs2|<!--314-->}}',
    '{{任务表|编号=B1新|<!--201-->}}',
  ], equipNames)
  assert.deepEqual(stats.crossPageCodeChanges, [
    { id: 201, from: 'B1改', to: 'B1新' },
  ])
  assert.equal(stats.conflicts, 0)
  assert.equal(stats.duplicates, 6)
  assert.equal(quests['313'].code, 'Cs1')
  assert.equal(quests['201'].code, 'B1新')
  assert.equal(quests['314'].code, 'Cs2')
})

test('kcwiki 任务页:维护者二十九条定号只记录公开编号来源与核对日期', () => {
  assert.deepEqual(MAINTAINER_QUEST_NO_CORRECTIONS, [
    { code: '2609Cw1', id: 384, basis: '游戏任务列表编号（2026-09-11 核）' },
    { code: '2609Cw2', id: 385, basis: '游戏任务列表编号（2026-09-11 核）' },
    { code: 'By17', id: 1050, basis: '游戏任务列表编号（2026-09-11 核）' },
    { code: 'By18', id: 1051, basis: '游戏任务列表编号（2026-09-11 核）' },
    { code: 'Cs8', id: 313, asCode: 'Cs1', basis: '游戏任务列表编号（2026-09-11 核）；「任务」页 313 编号为 Cs1、F40 前置亦引用 Cs1，「最新任务」页写作 Cs8 与之不一致，码按「任务」页保留，内容取「最新任务」页新行' },
    { code: 'B217', id: 1052, basis: '游戏任务列表编号（2026-09-15 核）' },
    { code: 'F143', id: 1170, basis: '游戏任务列表编号（2026-09-15 核）' },
    { code: '2610Cw1', id: 359, basis: '游戏任务列表编号（2026-10-16 核）' },
    { code: '2610B1', id: 984, basis: '游戏任务列表编号（2026-10-16 核）' },
    { code: '2610Bw1', id: 985, basis: '游戏任务列表编号（2026-10-16 核）' },
    { code: '2610B2', id: 986, basis: '游戏任务列表编号（2026-10-16 核）' },
    { code: '2610B3', id: 1038, basis: '游戏任务列表编号（2026-10-16 核）' },
    { code: '2610Fm1', id: 1119, basis: '游戏任务列表编号（2026-10-16 核）' },
    { code: 'B205', id: 1019, basis: '游戏任务列表编号（2026-10-21 核）；「任务」页编号注释误作 1018，与 By15 同号' },
    { code: '2610Bw2', id: 1039, basis: '游戏任务列表编号（2026-10-21 核）' },
    { code: '2610Bm1', id: 987, basis: '游戏任务列表编号（2026-10-21 核）' },
    { code: '2610Bm2', id: 1040, basis: '游戏任务列表编号（2026-10-21 核）' },
    { code: '2610B4', id: 1002, basis: '游戏任务列表编号（2026-10-21 核）' },
    { code: '2610F1', id: 1171, basis: '游戏任务列表编号（2026-10-21 核）' },
    { code: '2611Cw1', id: 381, basis: '游戏任务列表编号（2026-11-15 核）' },
    { code: 'F144', id: 1172, basis: '游戏任务列表编号（2026-11-15 核）' },
    { code: '2611Cw3', id: 369, basis: '游戏任务列表编号（2026-11-25 核）' },
    { code: '2611F1', id: 1110, basis: '游戏任务列表编号（2026-11-26 核，12-02 复核仍在列表）' },
    { code: '2612B1', id: 962, basis: '游戏任务列表编号（2026-12-18 核）' },
    { code: '2612B2', id: 963, basis: '游戏任务列表编号（2026-12-18 核）' },
    { code: '2612B3', id: 964, basis: 'poi 任务目标表编号（2026-12-20 版）；出击海域、次数与配备名单同「任务/最新任务」页逐项一致，未见游戏任务列表' },
    { code: '2612B4', id: 965, basis: 'poi 任务目标表编号（2026-12-20 版）；出击海域、次数与配备名单同「任务/最新任务」页逐项一致，未见游戏任务列表' },
    { code: 'B218', id: 1053, basis: 'poi 任务目标表编号（2026-10-25 版，标注 B218），未见游戏任务列表' },
    { code: 'B219', id: 1054, basis: '游戏任务列表编号（2026-12-18 核）' },
  ])
})

test('kcwiki 任务页:定号表优先于错号或空注释,归一码并替换同号旧码', () => {
  const { quests, stats } = parseKcwikiQuestPages([`
{{任务表|编号=Cs1|<!--313-->|中文任务名字=秋季大演习|奖励=礼物箱×1}}
{{任务表|编号=旧码|<!--384-->|中文任务名字=旧条目}}
{{任务表|编号=2609 Cw1|<!--313-->|中文任务名字=与提督的秋祭演习}}
{{任务表|编号=2609\tCw2|<!--313-->|中文任务名字=秋祭扩张演习}}
{{任务表|编号=By17|<!---->|中文任务名字=第九战队出击}}
{{任务表|编号=By18|<!--待确认-->|中文任务名字=突破敌阵}}
{{任务表|编号=Cs8|<!---->|中文任务名字=秋季大演习|奖励=工厂资源×1}}
{{任务表|编号=B217|<!---->|中文任务名字=改装多用途搭载母舰「北上改三」，出击！}}
{{任务表|编号=F143|<!---->|中文任务名字=利用现有装备开发防空兵装}}
{{任务表|编号=2610Cw1|<!---->|中文任务名字=Halloween舰队演习}}
{{任务表|编号=2610B1|<!---->|中文任务名字=南瓜开始}}
{{任务表|编号=2610Bw1|<!---->|中文任务名字=特务护卫战队}}
{{任务表|编号=2610B2|<!---->|中文任务名字=USS Trick or Treat}}
{{任务表|编号=2610B3|<!---->|中文任务名字=Halloween再来一份}}
{{任务表|编号=2610Fm1|<!---->|中文任务名字=Halloween的南瓜}}
{{任务表|编号=B205|<!--1018-->|中文任务名字=精锐第二小队}}
{{任务表|编号=2610Bw2|<!---->|中文任务名字=海上护卫队}}
{{任务表|编号=2610Bm1|<!---->|中文任务名字=西方南瓜祭}}
{{任务表|编号=2610Bm2|<!---->|中文任务名字=狼群夜袭}}
{{任务表|编号=2610B4|<!---->|中文任务名字=北方作战}}
{{任务表|编号=2610F1|<!---->|中文任务名字=反潜装备整理}}
{{任务表|编号=2611Cw1|<!---->|中文任务名字=秋月型演习任务2026}}
{{任务表|编号=F144|<!---->|中文任务名字=夜战突击装备的强化I}}
{{任务表|编号=2611Cw3|<!---->|中文任务名字=盐烤秋刀鱼演习}}
{{任务表|编号=2611F1|<!---->|中文任务名字=把新秋刀鱼做成美味料理}}
{{任务表|编号=2612B1|<!---->|中文任务名字=2612B1任务}}
{{任务表|编号=2612B2|<!---->|中文任务名字=2612B2任务}}
{{任务表|编号=2612B3|<!---->|中文任务名字=2612B3任务}}
{{任务表|编号=2612B4|<!---->|中文任务名字=2612B4任务}}
{{任务表|编号=B218|<!---->|中文任务名字=B218任务}}
{{任务表|编号=B219|<!---->|中文任务名字=B219任务}}
`], equipNames)
  assert.deepEqual(Object.keys(quests), ['313', '359', '369', '381', '384', '385', '962', '963', '964', '965', '984', '985', '986', '987', '1002', '1019', '1038', '1039', '1040', '1050', '1051', '1052', '1053', '1054', '1110', '1119', '1170', '1171', '1172'])
  assert.deepEqual(Object.values(quests).map(({ code }) => code), ['Cs1', '2610Cw1', '2611Cw3', '2611Cw1', '2609Cw1', '2609Cw2', '2612B1', '2612B2', '2612B3', '2612B4', '2610B1', '2610Bw1', '2610B2', '2610Bm1', '2610B4', 'B205', '2610B3', '2610Bw2', '2610Bm2', 'By17', 'By18', 'B217', 'B218', 'B219', '2611F1', '2610Fm1', 'F143', '2610F1', 'F144'])
  assert.equal(quests['313'].memo, '奖励:工厂资源×1')
  assert.equal(quests['384'].name, '与提督的秋祭演习')
  assert.equal(stats.withoutId, 0)
  assert.deepEqual(stats.withoutIdRows, [])
  assert.equal(stats.duplicates, 2)
  assert.equal(stats.conflicts, 0)
  assert.equal(stats.maintainerHits.length, 29)
  assert.deepEqual(stats.maintainerHits, MAINTAINER_QUEST_NO_CORRECTIONS.map(({ code, id }) => ({ code, id })))
  for (const quest of Object.values(quests)) {
    assert.deepEqual(Object.keys(quest).sort(), ['code', 'desc', 'memo', 'memo2', 'name', 'pre'])
  }
})

test('kcwiki 定号替换并挡住同号旧码，未核编号的三条保留在未定号区', () => {
  for (const { code, id } of MAINTAINER_QUEST_NO_CORRECTIONS.slice(7)) {
    const old = `{{任务表|编号=往年旧码|<!--${id}-->|中文任务名字=往年任务}}`
    const current = `{{任务表|编号=${code}|<!---->|中文任务名字=本年任务}}`
    for (const pages of [[old, current], [current, old]]) {
      const { quests } = parseKcwikiQuestPages(pages, equipNames)
      assert.deepEqual(Object.keys(quests), [String(id)])
      assert.equal(quests[id].code, code)
      assert.equal(quests[id].name, '本年任务')
    }
  }
  const codes = ['SF1', '2611Cw2', '2611F2']
  const { quests, unnumbered, stats } = parseKcwikiQuestPages([
    codes.map((code) => `{{任务表|编号=${code}|<!---->}}`).join('\n'),
  ], equipNames)
  assert.deepEqual(quests, {})
  assert.equal(stats.withoutId, 3)
  assert.deepEqual(Object.keys(unnumbered), codes)
  assert.deepEqual(stats.withoutIdRows.map(({ code }) => code), codes)
})

test('维护者裁决 2026-11-15：秋月型演习与夜战工厂定号后保留六字段，只余三条未定号', () => {
  const rows = [
    ['SF1', '未定号任务'],
    ['2611Cw1', '【期間限定任務】秋月型演習任務2026'],
    ['2611Cw2', '未解锁任务'],
    ['F144', '【雷装強化工廠任務】夜戦突撃装備の強化【I】'],
    ['2611F2', '未定号任务'],
  ]
  const { quests: data, unnumbered, stats } = parseKcwikiQuestPages([
    rows.map(([code, title]) => `{{任务表|编号=${code}|<!---->|日文任务名字=${title}|中文任务名字=${code}任务|中文任务说明=任务说明|奖励=资源×1|备注=任务备注|前置任务=B1}}`).join('\n'),
  ], equipNames)
  assert.deepEqual(Object.keys(data), ['381', '1172'])
  for (const [id, code] of [[381, '2611Cw1'], [1172, 'F144']]) {
    assert.deepEqual(data[id], {
      code, name: `${code}任务`, desc: '任务说明', memo: '奖励:资源×1', memo2: '任务备注', pre: ['B1'],
    })
  }
  assert.deepEqual(stats.maintainerHits, [{ code: '2611Cw1', id: 381 }, { code: 'F144', id: 1172 }])
  assert.equal(stats.withoutId, 3)
  assert.deepEqual(Object.keys(unnumbered), ['SF1', '2611Cw2', '2611F2'])
  assert.deepEqual(stats.withoutIdRows.map(({ code }) => code), ['SF1', '2611Cw2', '2611F2'])
})

test('B205 错注 1018 在同页任一顺序都归 1019，By15 的 1018 原样保留', () => {
  const b205 = '{{任务表|编号=B205|<!--1018-->|中文任务名字=精锐第二小队}}'
  const by15 = '{{任务表|编号=By15|<!--1018-->|中文任务名字=前往铁底海峡}}'
  for (const rows of [[b205, by15], [by15, b205]]) {
    const { quests, stats } = parseKcwikiQuestPages([rows.join('\n')], equipNames)
    assert.equal(quests[1019].code, 'B205')
    assert.equal(quests[1019].name, '精锐第二小队')
    assert.equal(quests[1018].code, 'By15')
    assert.equal(quests[1018].name, '前往铁底海峡')
    assert.equal(stats.duplicates, 0)
  }
})

test('kcwiki 任务页:定号后的条目挡住后续同号异码注释行,同码仍可更新', () => {
  const { quests, stats } = parseKcwikiQuestPages([`
{{任务表|编号=Cs8|<!---->|中文任务名字=秋季大演习|奖励=工厂资源×1}}
{{任务表|编号=C10|<!--313-->|中文任务名字=旧秋季大演习|奖励=礼物箱×1}}
{{任务表|编号=Cs8|<!--999-->|中文任务名字=秋季大演习更新|奖励=工厂资源×1}}
`], equipNames)
  assert.deepEqual(Object.keys(quests), ['313'])
  assert.equal(quests['313'].name, '秋季大演习更新')
  assert.equal(quests['313'].memo, '奖励:工厂资源×1')
  assert.equal(stats.duplicates, 1)
  assert.equal(stats.maintainerHits.length, 2)
  assert.equal(stats.conflicts, 1)
  assert.deepEqual(stats.conflictRows, [{ id: 313, kept: 'Cs1', skipped: 'C10', name: '旧秋季大演习' }])
})

test('kcwiki 任务页:asCode 保留 Cs1 引用并取新行内容,后来的旧码行不能覆盖终态', () => {
  const old = '{{任务表|编号=Cs1|<!--313-->|中文任务名字=秋季大演习|中文任务说明=旧说明|奖励=礼物箱×1|备注=旧备注}}'
  const latest = '{{任务表|编号=Cs8|<!---->|中文任务名字=秋季大演习|中文任务说明=新说明|奖励=工厂资源×1|备注=取消了礼物箱}}'
  for (const pages of [[old, latest], [latest, old], [latest + old]]) {
    const { quests, stats } = parseKcwikiQuestPages(pages, equipNames)
    assert.deepEqual(quests['313'], {
      code: 'Cs1', desc: '新说明', memo: '奖励:工厂资源×1', memo2: '取消了礼物箱', name: '秋季大演习', pre: [],
    })
    assert.equal(stats.duplicates, 1)
    assert.equal(stats.conflicts, 0)
    assert.deepEqual(stats.conflictRows, [])
    assert.deepEqual(stats.crossPageCodeChanges, [])
    assert.deepEqual(stats.maintainerHits, [{ code: 'Cs8', id: 313 }])
  }
})

test('kcwiki 任务页:空码归入缺编码统计,首个非数字注释不向后找编号', () => {
  const { quests, stats } = parseKcwikiQuestPages([`
{{任务表|编号=SF1|<!---->|<!--1052-->|中文任务名字=初夏的整理整顿}}
{{任务表|编号=|中文任务名字=利用既存装备开发对空兵装}}
{{任务表|编号=待定|<!--未定-->|<!--1053-->|中文任务名字=待定任务}}
`], equipNames)
  assert.deepEqual(quests, {})
  assert.equal(stats.withoutId, 2)
  assert.equal(stats.withoutCode, 1)
  assert.deepEqual(stats.withoutCodeRows, [
    { titleJa: '', name: '利用既存装备开发对空兵装', pageIndex: 0, template: 2 },
  ])
  assert.deepEqual(stats.withoutIdRows, [
    { code: 'SF1', name: '初夏的整理整顿' },
    { code: '待定', name: '待定任务' },
  ])
})

test('kcwiki 任务页:装备奖励的编号查不到名字就抛错,不把模板原文塞进奖励文本', () => {
  assert.throws(
    () => parseKcwikiQuestPages(['{{任务表| 编号 =X| <!--999-->| 奖励 ={{装备奖励|编号=9999}}}}'], equipNames),
    /9999/,
  )
})

// ---- 真包锚定(缺包时优雅跳过;test:lodes 有大声兜底) ----
const packFile = new URL('../assets/lodes/quests-scn.json', import.meta.url)
test('quests-scn 真包:换源后的锚定事实', { skip: !existsSync(packFile) }, () => {
  const pack = JSON.parse(readFileSync(packFile, 'utf8'))
  assert.equal(pack.meta.source, 'zh.kcwiki 任务 / 任务·最新任务')
  assert.match(pack.meta.license, /CC BY-NC-SA/)
  const data = pack.data
  // 换源前后 id 空间逐条对过,一条不多一条不少
  assert.ok(Object.keys(data).length >= 640, `任务条数至少 640,实际 ${Object.keys(data).length}`)
  assert.equal(data['101']?.memo, '奖励:「白雪」')
  assert.deepEqual(data['628']?.pre, ['F24', 'Bm5'])
  // 装备名改从 kcwiki 装备模块取:旧的 kcdata 名在这几条上留着日文原文
  assert.match(`${data['158']?.memo}`, /三式弹改/)
  assert.match(`${data['197']?.memo}`, /12\.7cm连装炮D型改二/)
  for (const { code, id } of MAINTAINER_QUEST_NO_CORRECTIONS.filter(({ code }) => code.startsWith('2610'))) {
    assert.equal(data[id], undefined, `${code} 已退场，定号表保留`)
  }
  assert.equal(data[1019]?.code, 'B205')
  assert.equal(data[1018]?.code, 'By15')
  // 舰娘百科「任务/最新任务」2026-12-20 修订：秋刀鱼祭与秋月型演习 7 条退场，圣诞 4 条与 B219 补入，
  // B218 由 poi 任务目标表核出 1053。定号表保留退场任务的编号。
  assert.equal(Object.keys(data).length, 648)
  for (const [code, id] of [['2611Cw1', 381], ['2611Cw2', 386], ['2611Cw3', 369], ['2611B1', 866], ['2611B2', 867], ['2611B3', 868], ['2611F1', 1110]]) {
    assert.equal(data[id], undefined, `${code} 已退场`)
  }
  assert.equal(data[1172]?.code, 'F144')
  for (const [id, code] of [[962, '2612B1'], [963, '2612B2'], [964, '2612B3'], [965, '2612B4'], [1053, 'B218'], [1054, 'B219']]) {
    assert.equal(data[id]?.code, code)
  }
  // SF1 仍无编号，留在未定号区等游戏任务列表核出编号。
  for (const code of ['SF1']) {
    assert.ok(!Object.values(data).some((quest) => quest.code === code), `${code} 不应进入定号区`)
    assert.equal(pack.unnumbered[code]?.code, code)
    assert.ok(pack.unnumbered[code]?.titleJa.trim(), `${code} 带日文标题`)
    assert.deepEqual(Object.keys(pack.unnumbered[code]).sort(), ['code', 'desc', 'memo', 'memo2', 'name', 'pre', 'titleJa'])
  }
  assert.deepEqual(Object.keys(pack.unnumbered).sort(), ['SF1'])
})

// 舰娘百科改条件后会把旧条件留在同一栏，以「▼ 2026/11/24维护前 ▼」隔开（2611Cw2 / 386 首见）。
// 旧条件一旦混进正文，编成门会把新旧两份名单都当成要求（386 一度解出「需 8 艘」）。
// 生成任务库时去掉标记及其后的旧条件，各栏只留现行条件。
test('quests-scn 真包:维护前的旧条件不留在任何一栏', { skip: !existsSync(packFile) }, () => {
  const pack = JSON.parse(readFileSync(packFile, 'utf8'))
  for (const [section, rows] of [['data', pack.data], ['unnumbered', pack.unnumbered ?? {}]]) {
    for (const [id, quest] of Object.entries(rows)) {
      for (const field of ['name', 'desc', 'memo', 'memo2']) {
        assert.doesNotMatch(`${quest[field] ?? ''}`, /维护前|維護前|メンテ前/, `${section}.${id}.${field}`)
      }
    }
  }
  // 386 已随秋刀鱼祭退场，剥离本身改用同形的构造条目验
  const { quests } = parseKcwikiQuestPages(['{{任务表|编号=C1|<!--386-->|中文任务说明=以“岛根丸”为旗舰▼ 2026/11/24维护前 ▼以“突击者”为旗舰|备注=岛根丸等 4 艘▼维护前▼突击者等 4 艘}}'], equipNames)
  assert.equal(quests[386].desc, '以“岛根丸”为旗舰')
  assert.equal(quests[386].memo2, '岛根丸等 4 艘')
})

test('奖励栏里的来源登记模板整段摘掉，前后的奖励照旧', () => {
  const source = '{{装备获取途径/来源|装备=047|类型=任务|周期=单次|途经=[[任务/最新任务#2612B3|出击任务：【扩张作战】]]|说明=三选一：<br>{{三式水中探信仪|25px}}★+9×2|数量=2|改修=★+9|备注=2612B3}}'
  const { quests } = parseKcwikiQuestPages([
    `{{任务表|编号=X1|<!--201-->|奖励 =${source}'''[[三式水中探信仪]]★+9×2<br/>{{改装设计图}}×1'''${source}${source}|备注=出击1-5}}`,
  ], equipNames)
  assert.equal(quests[201].memo, '奖励:「三式水中探信仪」★+9×2 改装设计图×1')
  assert.equal(quests[201].memo2, '出击1-5')
})

test('quests-scn 真包:没有任何一栏带着来源登记模板的参数', { skip: !existsSync(packFile) }, () => {
  const pack = JSON.parse(readFileSync(packFile, 'utf8'))
  for (const [id, quest] of Object.entries({ ...pack.data, ...pack.unnumbered })) {
    for (const field of ['name', 'desc', 'memo', 'memo2']) {
      assert.doesNotMatch(`${quest[field] ?? ''}`, /装备获取途径|\|(?:类型|周期|途经|数量|改修)=/, `${id}.${field}`)
    }
  }
})
