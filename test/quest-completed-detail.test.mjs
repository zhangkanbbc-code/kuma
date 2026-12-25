// 任务抽屉的计数器区：待领取的任务不再催玩家去领，废弃类条目不露主数据编号。
// 2026-12-25 玩家贴吧截图：Fw4 抬头写「已完成 · 待领取」，正文却说
// 「当前不计数：未确认任务处于进行中 / 请在游戏内领取任务」，第三行还写着「卡面类型 3」。
import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import { transformSync } from 'esbuild'
import qpTypes from '../dist/shared/qp-types.js'
import { scrapLocalization, scrapMaster } from './fixtures/quest-scrap-master.mjs'

const qn = fs.readFileSync(new URL('../src/renderer/modules/qn.ts', import.meta.url), 'utf8').replaceAll('\r\n', '\n')
const esc = (value) => String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const slice = (start, end) => {
  const from = qn.indexOf(start)
  const to = qn.indexOf(end, from)
  assert.ok(from >= 0 && to > from, `找不到片段 ${start}`)
  return qn.slice(from, to)
}
const wiring = slice('const buildEntityIndexes =', '/** 取主数据重建索引').match(/^ *scrapFamilies = .*$/m)?.[0]
assert.ok(wiring, '主数据重建索引时没有重建装备族表')
const typeZh = scrapLocalization.entities.equipType
const mstTypes = new Map([[3, '大口径主砲'], [5, '魚雷'], [10, '水上偵察機'], [32, '潜水艦魚雷'], [27, '追加装甲(中型)'], [28, '追加装甲(大型)']])

// 真函数整段编译：族表、标签、不计数说明、编成占位与抽屉正文都是线上那份
const renderer = ({ qp, items, delivered = [], inferred = [], mg = {} }) => {
  const deps = {
    esc, qp, mg: { questActiveTs: 1, master: { stypes: {}, slotitems: {}, missions: {} }, ...mg },
    QP_BLOCK_TEXT: qpTypes.QP_BLOCK_TEXT, QP_RANK_NAME: qpTypes.QP_RANK_NAME, qpTaskGroups: qpTypes.qpTaskGroups,
    elink: (type, id, label) => `<a data-etype="${type}" data-eid="${id}">${label}</a>`,
    entityNamePlain: (_type, id, name) => typeZh[id]?.zh ?? name,
    equiptypeNames: mstTypes, items,
    questVerdicts: () => new Map(delivered.map((id) => [id, { status: 'done' }])),
    isInferredCompleted: (row) => inferred.includes(row.id),
    isObservedActive: (row) => row.observed?.state === 2,
    fleetCheck: {}, fleetCheckFailed: false,
    FLAG_TEXT: (flag) => (flag === 2 ? '≥80%' : flag === 1 ? '≥50%' : '—'),
    fmtTime: () => '19:07:12', decksOnExpedition: () => [], equipOwned: () => true, availabilityWrap: (_ok, _why, html) => html,
    qpStockCurrent: () => 206767, qpStockLabel: (goal) => goal.label,
  }
  const js = transformSync([
    'let scrapFamilies = new Map()',
    slice('const buildScrapFamilies =', '// 追踪任务的可读标签'),
    // 接线也用线上那一行：删掉它，界面会一直写「废弃指定类别的装备」
    `const data = { api_mst_slotitem: items }\n${wiring}`,
    slice('const qpTaskLabel =', '// 数字实体（&#39; 这类）'),
    slice('/** 这一条已经交掉了', '// 完全没有计数器时说清是哪一种'),
    slice('const fleetCheckPendingHtml =', '// kcwiki 任务文本的道具名'),
    'return { qpDetailHtml, qpTaskLabel, qpTaskLabelText, buildScrapFamilies, fleetCheckPendingHtml }',
  ].join('\n'), { loader: 'ts' }).code
  return new Function(...Object.keys(deps), js)(...Object.values(deps))
}

const items = scrapMaster.api_mst_slotitem
const FW4 = {
  tasks: [
    { kind: 'scrapCategory', category: 3, count: 4, slot: 0 },
    { kind: 'scrapCategory', category: 10, count: 2, slot: 1 },
    { kind: 'scrapCardType', cardType: 3, count: 3, slot: 2 },
  ],
  stockGoals: [{ kind: 'material', id: 2, label: '钢材', count: 3600 }],
}
const detail = (blocked, state, { counts = [4, 2, 3], progressFlag = 0, ...rest } = {}) =>
  renderer({ qp: { trackers: { 677: { ...FW4, blocked } }, progress: { 677: counts }, serverFloors: {} }, items, ...rest })
    .qpDetailHtml({ id: 677, observed: state == null ? null : { state, progressFlag } })
const text = (html) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ')

test('待领取的任务：不说「当前不计数」，游戏显示已完成，本地少记的子项照样算满', () => {
  for (const counts of [[4, 2, 3], [1, 0, 0]]) {
    const html = detail('completed', 3, { counts })
    assert.doesNotMatch(html, /当前不计数|未确认|请在游戏内/)
    assert.match(html, /游戏显示 已完成/)
    assert.deepEqual([...text(html).matchAll(/(\d+\/\d+)/g)].map((m) => m[1]).slice(0, 3), ['4/4', '2/2', '3/3'])
    assert.doesNotMatch(html, /◌/)
  }
})

test('没领取、上一周期两种照旧说清卡在哪；进行中不出这一块', () => {
  assert.match(detail('notReceived', 1), /当前不计数：未确认任务处于进行中/)
  assert.match(detail('notReceived', null), /当前不计数：未确认任务处于进行中/)
  // 上一轮的完成证明不了这一轮：旧快照里仍是「待领取」，照样提示重新看任务页，也不替它填满
  const stale = detail('periodStale', 3, { counts: [0, 0, 0] })
  assert.match(stale, /当前不计数：领取状态仍为上一周期/)
  assert.match(stale, /0\/4/)
  assert.doesNotMatch(stale, /游戏显示 已完成/)
  assert.doesNotMatch(detail(null, 2, { progressFlag: 1 }), /当前不计数/)
  assert.match(detail(null, 2, { progressFlag: 1 }), /游戏显示 ≥50%/)
})

test('已经交掉的任务不再被催着去领，交付时清空的计数也不显示成没做完', () => {
  // 交付（clearitemget）会把本地进度清掉，真实的已交付任务进度就是空的
  for (const blocked of ['notReceived', 'periodStale']) {
    for (const who of [{ delivered: [677] }, { inferred: [677] }]) {
      const html = detail(blocked, null, { counts: [], ...who })
      assert.doesNotMatch(html, /当前不计数|上一周期/)
      assert.doesNotMatch(html, /◌|0\/\d/)
      assert.match(text(html), /4\/4.*2\/2.*3\/3/)
    }
  }
  // 还摆在任务表里没领的，前置推断不作数
  const listed = detail('notReceived', 1, { counts: [], delivered: [677] })
  assert.match(listed, /当前不计数/)
  assert.match(listed, /0\/4/)
})

test('做完了就不再说「计数完成不等于可交付」', () => {
  const html = (blocked, state) => renderer({
    qp: { trackers: { 677: { ...FW4, partial: true, blocked } }, progress: { 677: [4, 2, 3] }, serverFloors: {} }, items,
  }).qpDetailHtml({ id: 677, observed: { state, progressFlag: 0 } })
  assert.match(html(null, 2), /计数完成不等于可交付/)
  assert.doesNotMatch(html('completed', 3), /计数完成不等于可交付/)
})

test('编成检查占位：做完的说「任务已完成」，没领的才说「当前任务未领取」', () => {
  const pending = (state, { blocked = null, ...extra } = {}) =>
    renderer({ qp: { trackers: { 1: { blocked } } }, items, ...extra }).fleetCheckPendingHtml({ id: 1, observed: state == null ? null : { state } }, '当前编成')
  assert.match(pending(3, { blocked: 'completed' }), /任务已完成/)
  // 同一张抽屉里计数器说「上一周期」，这一格不能说「已完成」
  assert.match(pending(3, { blocked: 'periodStale' }), /领取状态仍为上一周期/)
  assert.match(pending(null, { blocked: 'periodStale', mg: { questActiveTs: null } }), /尚未从游戏任务页同步过/)
  assert.match(pending(null, { delivered: [1] }), /任务已完成/)
  assert.match(pending(1, { blocked: 'notReceived' }), /当前任务未领取/)
  assert.match(pending(2), /当前编成读取中/)
})

test('废弃类条目写装备分类名，不露「卡面类型」「图标类型」编号', () => {
  const r = renderer({ qp: null, items })
  assert.equal(text(r.qpTaskLabel({ kind: 'scrapCategory', category: 3 })), '废弃「 大口径主炮 」类装备')
  assert.equal(r.qpTaskLabelText({ kind: 'scrapCardType', cardType: 3 }), '废弃「鱼雷」或「潜水舰鱼雷」类装备')
  assert.equal(r.qpTaskLabelText({ kind: 'scrapIconType', iconType: 23 }), '废弃「追加装甲（中型）」或「追加装甲（大型）」类装备')
  assert.match(r.qpTaskLabel({ kind: 'scrapCardType', cardType: 3 }), /data-etype="equipTypeCatalog" data-eid="5">[^<]*<\/a>」或「<a data-etype="equipTypeCatalog" data-eid="32"/)
  // 主数据还没到位时也不露编号
  assert.equal(renderer({ qp: null, items: [] }).qpTaskLabelText({ kind: 'scrapCardType', cardType: 3 }), '废弃指定类别的装备')
})

test('族表不收深海装备，缺 api_sortno 的行不当深海', () => {
  const { buildScrapFamilies } = renderer({ qp: null, items })
  const families = buildScrapFamilies([
    { api_id: 1, api_sortno: 5, api_type: [2, 3, 32, 5, 0] },
    { api_id: 2, api_type: [2, 3, 5, 5, 0] },
    { api_id: 1501, api_sortno: 0, api_type: [2, 3, 99, 5, 0] },
    { api_id: 3 },
  ])
  assert.deepEqual(families.get('card:3'), [5, 32])
  assert.deepEqual(families.get('icon:5'), [5, 32])
  assert.equal(families.size, 2)
})
