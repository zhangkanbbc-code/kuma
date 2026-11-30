// 进远征页时第 2～4 舰队没补满就弹提示（维护者 2026-11-30「加一个234编队未补给进入远征界面的时候弹提示」）。
// 判定原样从锐切出来跑（夹具 ru-fleet-behavior），场景信号走 kernel onGameScene（主进程认 api_get_member/mission）
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import { expeditionScene, resetRuFleetBehavior, setRuFleets } from './fixtures/ru-fleet-behavior.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const ON_EXPEDITION = [1, 21, Date.now() + 3_600_000, 0]

test('打开远征页：第 2～4 舰队里没补满的逐队列出、各几艘，点过去落到第一支', () => {
  resetRuFleetBehavior({
    fleets: [
      { id: 1, unsupplied: 6 },
      { id: 2, supplied: 6 },
      { id: 3, supplied: 3, unsupplied: 3 },
      { id: 4, unsupplied: 1, supplied: 5 },
    ],
  })
  assert.deepEqual(expeditionScene('mission'), [
    { title: '远征前检查：舰队未补给', detail: '第3舰队：未补给 3；第4舰队：未补给 1', deckId: 3 },
  ])
})

test('第一舰队派不了远征，没补满也不报；全都补满了就不弹', () => {
  resetRuFleetBehavior({ fleets: [{ id: 1, unsupplied: 6 }, { id: 2, supplied: 6 }, { id: 3, supplied: 6 }, { id: 4, supplied: 6 }] })
  assert.deepEqual(expeditionScene('mission'), [])
})

test('已经在外面远征的、空队、联合舰队编成时的第二舰队不算', () => {
  resetRuFleetBehavior({
    combinedFlag: 1,
    fleets: [
      { id: 1, supplied: 6 },
      { id: 2, unsupplied: 6 },
      { id: 3, unsupplied: 2, mission: ON_EXPEDITION },
      { id: 4, empty: true },
    ],
  })
  assert.deepEqual(expeditionScene('mission'), [])
  // 没组联合时第二舰队照常算；远征回来（状态 2，结算前）也还不算在港
  resetRuFleetBehavior({
    fleets: [
      { id: 2, unsupplied: 6 },
      { id: 3, unsupplied: 2, mission: [2, 21, 0, 0] },
    ],
  })
  assert.deepEqual(expeditionScene('mission').map((t) => t.detail), ['第2舰队：未补给 6'])
})

test('进一趟远征页只弹一次：派完一支游戏再取远征表也不重复；离开远征页再进来照常判', () => {
  resetRuFleetBehavior({ fleets: [{ id: 2, unsupplied: 2 }, { id: 3, unsupplied: 1 }] })
  assert.equal(expeditionScene('mission').length, 1)
  assert.equal(expeditionScene('mission').length, 1, '同一趟里第二次进页信号不再弹')
  assert.equal(expeditionScene('away').length, 1, '离开本身不弹')
  const again = expeditionScene('mission')
  assert.equal(again.length, 2, '离开后再进来照常判')
  assert.equal(again[1].detail, '第2舰队：未补给 2；第3舰队：未补给 1')
})

test('这一趟没弹（全补满了）不占掉名额：同一趟里再判仍然看当下状态', () => {
  resetRuFleetBehavior({ fleets: [{ id: 2, supplied: 6 }] })
  assert.deepEqual(expeditionScene('mission'), [])
  // 不经 reset 换状态：没弹那次不能把「这趟已弹过」立起来
  setRuFleets([{ id: 2, unsupplied: 1 }])
  assert.equal(expeditionScene('mission').length, 1)
})

test('同一趟里派出去一支：游戏再取远征表时只剩在港的，但这趟已经弹过就不再弹', () => {
  resetRuFleetBehavior({ fleets: [{ id: 2, unsupplied: 1 }, { id: 3, unsupplied: 4 }] })
  assert.equal(expeditionScene('mission').length, 1)
  setRuFleets([{ id: 2, unsupplied: 1, mission: ON_EXPEDITION }, { id: 3, unsupplied: 4 }])
  assert.equal(expeditionScene('mission').length, 1)
  expeditionScene('away')
  // 回港补了第三舰队再进来：只剩派出去的那支，它不算
  setRuFleets([{ id: 2, unsupplied: 1, mission: ON_EXPEDITION }, { id: 3, supplied: 4 }])
  assert.equal(expeditionScene('mission').length, 1)
})

test('接线：锐在模块顶层订 onGameScene；提示走铃的 showExpeditionSupplyToast（跳编队、按队落点，警示级不锁定）', () => {
  const ru = fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'modules', 'ru.ts'), 'utf8')
  assert.match(ru, /\nonGameScene\(warnExpeditionSupply\)\n/)
  assert.match(ru, /import \{ showExpeditionSupplyToast, showSortieReadinessToast \} from '\.\/lg'/)
  const lg = fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'modules', 'lg.ts'), 'utf8')
  const toast = lg.slice(lg.indexOf('export const showExpeditionSupplyToast'), lg.indexOf('// ---- 出击勿扰'))
  assert.match(toast, /id: 'expeditionSupply'/)
  assert.match(toast, /sev: 'warn'/)
  assert.match(toast, /jump: 'ru'/)
  assert.match(toast, /\{ type: 'fleet', id: fleetId \}/)
  assert.doesNotMatch(toast, /locked: true/)
  // 场景信号的出处：主进程按 api_get_member/mission 报 'mission'
  const scene = fs.readFileSync(path.join(ROOT, 'src', 'shared', 'game-scene.ts'), 'utf8')
  assert.match(scene, /if \(apiPath === '\/kcsapi\/api_get_member\/mission'\) \{\s*inMissionScene = true\s*return 'mission'/)
})
