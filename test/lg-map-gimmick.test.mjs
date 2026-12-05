// 真装配铃：内核里出击的 mapEvents 一长 → 探测 → notify → 右下弹卡 + 通知记录。
// 维护者 2026-12-05 定：机关推进与海域推进都报，这一类默认开 Toast（纪律③的明文例外）。
import assert from 'node:assert/strict'
import test from 'node:test'

import { sortieOf } from './fixtures/detect-taiha-notice.mjs'
import { mountLgToast } from './fixtures/render-lg-toast.mjs'

const startSortie = (lg, patch = {}) => {
  lg.mg.sortie = sortieOf({ mapArea: 7, mapNo: 5, battleCount: 0, currentCell: 1, startTs: 100, mapEvents: [], battle: null, ...patch })
  lg.mgChange(['sortie'])
}
const gimmickNotices = (lg) => lg.appendNoticeCalls().filter((row) => row.event === 'mapGimmick')

test('回港那声开路音：出击已结束也照报一张右下卡，点开跳这张海图', () => {
  const lg = mountLgToast()
  lg.mount()
  startSortie(lg)
  // M 点 S 胜之后回港：先落 active，再长出回港那条（主进程同一包里做完，这里拆开更严）
  lg.mg.sortie.active = false
  lg.mg.sortie.mapEvents.push({ kind: 'gimmick', when: 'port', cell: -1, battleNo: 0, ts: 200 })
  lg.mgChange(['sortie'])

  assert.deepEqual(gimmickNotices(lg).map((row) => [row.title, row.detail]), [['7-5 机关推进', '返港时生效']])
  assert.equal(lg.toasts().length, 1, '默认该弹右下卡')
  assert.equal(lg.toast().dataset.event, 'mapGimmick')
  assert.equal(lg.banners().length, 0, '这一类不上置顶横幅')
  // 点卡面只关闭；跳转走卡里的「→ 查看」入口（与其他弹卡同一套）
  assert.match(lg.toast().querySelector('.tx .act')?.textContent ?? '', /海域图鉴/)
  lg.click(lg.toast().querySelector('.tx .act'))
  assert.deepEqual(lg.navigateCalls(), [{ type: 'map', id: 75 }])
  // 同一份状态再派发一次不重报
  lg.mgChange(['sortie'])
  assert.equal(gimmickNotices(lg).length, 1)
})

test('战斗结算的海域推进与机关推进各报一条，写清第几战、哪一格', () => {
  const lg = mountLgToast()
  lg.mount()
  startSortie(lg, { battleCount: 3, currentCell: 11 })
  lg.mg.sortie.mapEvents.push(
    { kind: 'advance', when: 'battleresult', cell: 11, battleNo: 3, ts: 300 },
    { kind: 'gimmick', when: 'battleresult', cell: 11, battleNo: 3, ts: 300 },
  )
  lg.mgChange(['sortie'])
  // 夹具里没有点位字母表，退回「#号」（与 mapPlaceText 同一个退路）
  assert.deepEqual(gimmickNotices(lg).map((row) => [row.title, row.detail]), [
    ['7-5 海域推进', '第 3 战 · #11 点 · 开出下一阶段或新航路'],
    ['7-5 机关推进', '第 3 战 · #11 点结算时生效'],
  ])
})

test('基地空袭后的机关推进：出击中也当场送达，不进勿扰暂留', () => {
  const lg = mountLgToast()
  lg.mount()
  startSortie(lg, { mapArea: 62, mapNo: 4, battleCount: 1, currentCell: 7 })
  lg.mg.sortie.mapEvents.push({ kind: 'gimmick', when: 'airRaid', cell: 7, battleNo: 1, ts: 400 })
  lg.mgChange(['sortie'])
  assert.deepEqual(gimmickNotices(lg).map((row) => [row.title, row.detail]), [['62-4 机关推进', '#7 点基地空袭后生效']])
  assert.equal(lg.toasts().length, 1, '出击中被暂留了')
})

test('重启恢复出来的上一场不重报；演习不报；换了出击，上一场的签名出局不误伤', () => {
  const lg = mountLgToast()
  // 装配之前账上就躺着上一场（复盘态），带一条回港机关——那是上次运行时已经报过的
  lg.mg.sortie = sortieOf({ active: false, mapArea: 7, mapNo: 5, startTs: 50, battle: null,
    mapEvents: [{ kind: 'gimmick', when: 'port', cell: -1, battleNo: 0, ts: 60 }] })
  lg.mount()
  lg.mgChange(['sortie'])
  assert.equal(gimmickNotices(lg).length, 0, '重启后把上一场的机关又报了一遍')

  startSortie(lg, { practice: true, mapArea: 0, mapNo: 0, startTs: 70 })
  lg.mg.sortie.mapEvents.push({ kind: 'gimmick', when: 'battleresult', cell: 1, battleNo: 1, ts: 80 })
  lg.mgChange(['sortie'])
  assert.equal(gimmickNotices(lg).length, 0, '演习不该有海域机关提示')

  // 新出击里同一时刻戳的事件（不同 startTs）照报
  startSortie(lg, { startTs: 90 })
  lg.mg.sortie.mapEvents.push({ kind: 'gimmick', when: 'port', cell: -1, battleNo: 0, ts: 60 })
  lg.mgChange(['sortie'])
  assert.equal(gimmickNotices(lg).length, 1)
})

test('本次运行里、模块装配之前就已到达的机关事件，装配时随即补报（内核先拿快照、后装配模块）', () => {
  const lg = mountLgToast()
  // 时刻晚于铃模块装载（本次运行里才到的报文），但赶在 mount 之前
  lg.mg.sortie = sortieOf({ active: false, mapArea: 7, mapNo: 5, startTs: 50, battle: null,
    mapEvents: [{ kind: 'gimmick', when: 'port', cell: -1, battleNo: 0, ts: Date.now() + 60_000 }] })
  lg.mount()
  assert.deepEqual(gimmickNotices(lg).map((row) => row.title), ['7-5 机关推进'], '装配前到达的那条被当成旧的吞掉了')
  lg.mgChange(['sortie'])
  assert.equal(gimmickNotices(lg).length, 1, '补报之后又重报了')
})
