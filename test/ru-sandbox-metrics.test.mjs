// 作用范围：真跑 ru 的沙盘抬头与度量行（metricsHtml / engagedOfDeck / 编成范围）和舰卡（shipRow），
// 制空、索敌、TP 的算法在 fixture 里补桩——这里只钉「沙盘抬头摆不摆度量、摆的是哪一行」和
// 「沙盘算不算退避」，不声称验证度量数值或浏览器排版。发动率（procRateFleetOf）不在切片里。
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  SANDBOX_DECK_ID, renderMetrics, renderSandboxHeader, setLedger, setMaster, shipOf,
} from './fixtures/render-ru-verdict.mjs'
import { renderRow, reset as resetRow, setAdjusted } from './fixtures/render-ru-row.mjs'

test('沙盘抬头摆出与真实舰队同一套合计度量，空沙盘不凭空出芯片', () => {
  setMaster({ ships: { 101: { name: '甲' }, 102: { name: '乙' } } })
  setLedger({ fleets: { 1: [shipOf(9)], [SANDBOX_DECK_ID]: [shipOf(1, { shipId: 101 }), shipOf(2, { shipId: 102 })] }, onSortie: false })
  const head = renderSandboxHeader()
  for (const key of ['air', 'los', 'comp', 'soku', 'lv', 'tp']) {
    assert.match(head, new RegExp(`data-mkey="${key}"`), `沙盘抬头缺 ${key} 芯片`)
  }
  // 收纳与右键「显示哪些」认的是舰队那一行
  assert.match(head, /data-mrow="fleet"/)
  assert.match(head, /沙盘编成/)
  assert.match(head, /2\/6/)
  assert.match(head, /data-sandbox-clear/)
  // 度量行就是 metricsHtml 那一份，不是另抄一套
  assert.ok(head.includes(renderMetrics(SANDBOX_DECK_ID)))

  setLedger({ fleets: { 1: [shipOf(9)], [SANDBOX_DECK_ID]: [] }, onSortie: false })
  const empty = renderSandboxHeader()
  assert.doesNotMatch(empty, /data-mkey=/)
  assert.doesNotMatch(empty, /data-sandbox-clear/)
  assert.match(empty, /0\/6/)
})

test('出击途中沙盘照算这次退避掉的舰，真实舰队照旧扣掉她', () => {
  // 舰 2 在第一舰队这次出击里退避了，沙盘里也摆着她
  setLedger({
    fleets: {
      1: [shipOf(1), shipOf(2), shipOf(3)],
      [SANDBOX_DECK_ID]: [shipOf(1), shipOf(2), shipOf(3)],
    },
    escaped: [2],
  })
  // 索敌33 与 TP 的桩都按「算进来几艘」给数
  assert.match(renderMetrics(1), /索敌33 <b class="hi">2\.0<\/b>/)
  assert.match(renderMetrics(1), /<b class="hi">S2<\/b>/)
  assert.match(renderMetrics(SANDBOX_DECK_ID), /索敌33 <b class="hi">3\.0<\/b>/)
  assert.match(renderMetrics(SANDBOX_DECK_ID), /<b class="hi">S3<\/b>/)
})

test('沙盘里的舰卡不演退场，也不打乱真实舰队那张卡的离场动画', () => {
  const SHIP = { id: 102, shipId: 2 }
  resetRow({
    sortie: {
      active: true,
      practice: false,
      levelUps: [],
      escaped: [{ rosterId: 102, mstId: 2, name: '鈴谷改二', role: 'escaped', cell: 9, ts: 1 }],
    },
    names: { 2: '鈴谷改二' },
  })
  const SANDBOX = { id: SANDBOX_DECK_ID, name: '沙盘编成', ships: [102] }

  // 真实舰队：第一次见到她退避，演离场
  const first = renderRow(SHIP)
  assert.match(first, /退避中，返港前不再参战/)
  assert.match(first, / left leaving/)
  // 沙盘：同一艘不挂退场
  const sand = renderRow(SHIP, { deck: SANDBOX })
  assert.doesNotMatch(sand, /退避中/)
  assert.doesNotMatch(sand, /data-escaped/)
  // 切回真实舰队：仍是退场卡，但离场动画不重播
  const again = renderRow(SHIP)
  assert.match(again, /退避中，返港前不再参战/)
  assert.doesNotMatch(again, /leaving/)
})

test('「已换装备」只挂在沙盘那一行，同一艘在真实舰队里不挂', () => {
  const SHIP = { id: 102, shipId: 2 }
  const SANDBOX = { id: SANDBOX_DECK_ID, name: '沙盘编成', ships: [102] }
  resetRow({ names: { 2: '鈴谷改二' } })
  assert.doesNotMatch(renderRow(SHIP, { deck: SANDBOX }), /已换装备/)
  setAdjusted([102])
  assert.match(renderRow(SHIP, { deck: SANDBOX }), /已换装备/)
  assert.doesNotMatch(renderRow(SHIP), /已换装备/)
  setAdjusted([])
})
