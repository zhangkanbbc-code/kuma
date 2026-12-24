// 胜败预测的边界条件。口径：wikiwiki「勝利条件」页 + ElectronicObserver kcmemo「戦闘勝利判定」
//（lib-battle 与 KC3 的实现同出后者）。
//
// 主干（S / A / 击沉旗舰 B / 战果比 B、C）在 core-regressions 里，这里只钉容易写漏的几支：
// 单舰大破、有舰沉没时的 E 与 B、损管回血后的承伤合计。
import test from 'node:test'
import assert from 'node:assert/strict'
import battle from '../dist/main/mg/battle.js'
import battleRank from '../dist/shared/battle-rank.js'
import { battleOf, renderResultStrip, shipOf } from './fixtures/render-di-battle.mjs'

const { predictRank, predictPracticeRank } = battle
const { soloShipDown, soloShipOf } = battleRank

const ship = (hpStart, hpEnd, hpMax = hpStart) => ({
  hpStart, hpEnd, hpMax, escaped: false, sunk: hpEnd <= 0, defeated: hpEnd <= 0,
})
const many = (n, make) => Array.from({ length: n }, make)

test('单舰出击打到大破：没全歼、没到 A、没沉旗舰，就不看战果比，直接 D', () => {
  // wikiwiki「勝利条件」页 2021-09-08 的实例：Commandant Teste 单舰 13/49 挨 1 点进大破，
  // 敌方 77 点里打掉 22 点并击沉末位一艘。战果比 28% 对 7% 远超 2.5 倍，游戏给的是 D。
  const teste = predictRank([ship(13, 12, 49)], [ship(33, 33), ship(22, 22), ship(22, 0)], false)
  assert.equal(teste.eGauge, 28)
  assert.equal(teste.fGauge, 7)
  assert.equal(teste.rank, 'D')
  assert.equal(teste.sure, false, '还有夜战可打，不能说死')

  // 差 1 点没到大破线，战果比照常算
  assert.equal(predictRank([ship(14, 13, 49)], [ship(33, 33), ship(22, 22), ship(22, 0)], false).rank, 'B')
  // 三条不看战果比的胜利照拿
  assert.equal(predictRank([ship(30, 5)], [ship(20, 0), ship(20, 0)], false).rank, 'S')
  assert.equal(predictRank([ship(30, 5)], [ship(20, 20), ship(20, 0), ship(20, 0)], false).rank, 'A')
  assert.equal(predictRank([ship(30, 5)], many(4, (_, i) => ship(20, i ? 20 : 0)), false).rank, 'B')
  // 两舰在场就不是单舰，哪怕旗舰大破
  assert.equal(predictRank([ship(30, 5), ship(30, 30)], [ship(20, 10), ship(20, 0), ship(20, 20), ship(20, 20)], false).rank, 'C')
  // 演习同一套
  assert.equal(predictPracticeRank([ship(13, 12, 49)], [ship(33, 33), ship(22, 22), ship(22, 0)]).rank, 'D')
})

test('只剩一舰在场（其余退避）也算单舰；空袭战不走这一条', () => {
  const gone = { ...ship(40, 40), escaped: true }
  assert.equal(soloShipOf([gone, ship(30, 5)])?.hpMax, 30)
  assert.equal(soloShipDown([gone, ship(30, 5)]), true)
  assert.equal(soloShipDown([ship(30, 30), ship(30, 5)]), false)
  assert.equal(soloShipDown([]), false)
  assert.equal(soloShipOf([ship(0, 0, 40), ship(30, 5)])?.hpMax, 30, '开战时已不在场的不算')
  assert.equal(predictRank([gone, ship(13, 12, 49)], [ship(33, 33), ship(22, 22), ship(22, 0)], false).rank, 'D')
  // 账本 2026-09-05 一场单舰空袭：27 → 5，游戏给 E
  assert.equal(predictRank([ship(27, 5)], many(6, () => ship(90, 90)), true).rank, 'E')
})

test('E 只认「有舰沉没且只剩一艘」，与损害率无关', () => {
  const enemy = () => many(2, () => ship(100, 100))
  // 沉 5 剩 1，剩的那艘无伤：损害率 60%，仍是 E
  const lastOne = predictRank([ship(100, 100), ...many(5, () => ship(30, 0))], enemy(), false)
  assert.equal(lastOne.fGauge, 60)
  assert.equal(lastOne.rank, 'E')
  // 沉 2 剩 4、损害率 93%：是 D
  const battered = predictRank([...many(4, () => ship(50, 5)), ...many(2, () => ship(50, 0))], enemy(), false)
  assert.equal(battered.fGauge, 93)
  assert.equal(battered.rank, 'D')
  // 没有舰沉没，损害率再高也只到 D
  assert.equal(predictRank(many(6, () => ship(50, 5)), enemy(), false).rank, 'D')
  assert.equal(predictRank([ship(30, 25)], enemy(), false).rank, 'D')
  // 演习我方全员击破：一艘都不剩，不是「只剩一艘」
  assert.equal(predictPracticeRank(many(6, () => ({ ...ship(40, 1), defeated: true })), enemy()).rank, 'D')
})

test('有舰沉没时全歼：沉得比敌方少才稳拿 B，否则看战果比', () => {
  assert.equal(predictRank([ship(20, 20), ship(30, 0)], [ship(40, 0), ship(40, 0)], false).rank, 'B')
  // 我方沉 2、敌方沉 2，损害率 100% 对 60%：不到 2.5 倍，C
  assert.equal(predictRank([ship(20, 20), ship(20, 20), ship(30, 0), ship(30, 0)], [ship(40, 0), ship(40, 0)], false).rank, 'C')
  // 同样沉 2，但我方损害率只有 20%：战果比仍够 B
  assert.equal(predictRank([ship(100, 100), ship(60, 60), ship(20, 0), ship(20, 0)], [ship(40, 0), ship(40, 0)], false).rank, 'B')
})

test('承伤按全队开战与战后的合计算：女神回血抵得掉别舰的伤', () => {
  const healed = () => [ship(3, 36, 36), ship(76, 63, 99), ship(89, 89)]
  const raid = predictRank(healed(), [ship(90, 90)], true)
  assert.equal(raid.fTaken, 0)
  assert.equal(raid.fGauge, 0)
  assert.equal(raid.rank, 'S')
  assert.equal(raid.perfect, true)
  const normal = predictRank(healed(), [ship(70, 0)], false)
  assert.equal(normal.rank, 'S')
  assert.equal(normal.perfect, true)
  // 只抵掉一部分：余下的照算
  const partly = predictRank([ship(3, 10, 36), ship(76, 63, 99), ship(89, 89)], [ship(90, 90)], true)
  assert.equal(partly.fTaken, 6)
  assert.equal(partly.rank, 'A')
  assert.equal(partly.perfect, false)
  // 空袭战不看沉没：一舰沉了、合计仍被女神抵平，就是完全胜利
  const sunkButEven = predictRank([ship(3, 36, 36), ship(20, 0, 40)], [ship(90, 90)], true)
  assert.equal(sunkButEven.rank, 'S')
  assert.equal(sunkButEven.perfect, true)
  // 通常战里有击破就不是完全胜利，哪怕承伤合计为 0（演习入场只剩 1 HP 的舰被击破）
  const knocked = predictPracticeRank([ship(20, 20), { ...ship(1, 1, 20), defeated: true }], [{ ...ship(10, 1), defeated: true }, { ...ship(10, 1), defeated: true }])
  assert.equal(knocked.perfect, false)
  assert.equal(knocked.rank, 'B')
})

const strip = (fShips, patch) => renderResultStrip(battleOf({
  fShips,
  eShips: many(3, (_, i) => ({ ...shipOf(i, `敌舰${i + 1}`), hpStart: 40, hpEnd: i === 2 ? 0 : 40, hpMax: 40 })),
  prediction: {
    rank: 'D', perfect: false, sure: false, fGauge: 7, fTaken: 1, eGauge: 28,
    fSunk: 0, fCount: 1, eSunk: 1, eCount: 3, ...patch,
  },
}))
const row = (mark, label) => new RegExp(`>${mark}</span>\\s*<span>${label}`)

test('判定依据面板：单舰大破时战果比那一行不打勾，并多一行说明原因', () => {
  const down = strip([{ ...shipOf(0, '我舰1'), hpStart: 13, hpEnd: 12, hpMax: 49 }])
  assert.match(down, row('◌', 'B 胜：'))
  assert.match(down, /◌<\/span>\s*<span>我方单舰未大破（大破后不计战果比）<\/span><span class="r">12\/49<\/span>/)

  const fine = strip([{ ...shipOf(0, '我舰1'), hpStart: 14, hpEnd: 13, hpMax: 49 }], { rank: 'B' })
  assert.match(fine, row('✓', 'B 胜：'))
  assert.match(fine, row('✓', '我方单舰未大破'))

  // 敌旗舰沉了但我方沉得不比敌方少：预测走战果比给 C，B 胜那一行不许打勾
  const even = renderResultStrip(battleOf({
    fShips: [20, 20, 0, 0].map((hpEnd, i) => ({ ...shipOf(i, `我舰${i + 1}`), hpStart: hpEnd || 30, hpEnd, hpMax: 40 })),
    eShips: many(2, (_, i) => ({ ...shipOf(i, `敌舰${i + 1}`), hpStart: 40, hpEnd: 0, hpMax: 40 })),
    prediction: { rank: 'C', perfect: false, sure: false, fGauge: 60, fTaken: 60, eGauge: 100, fSunk: 2, fCount: 4, eSunk: 2, eCount: 2 },
  }))
  assert.match(even, row('◌', 'B 胜：'))

  // 多舰编队不出这一行
  const fleet = strip([0, 1].map((i) => ({ ...shipOf(i, `我舰${i + 1}`), hpStart: 13, hpEnd: 12, hpMax: 49 })), { fCount: 2 })
  assert.doesNotMatch(fleet, /单舰未大破/)
  assert.match(fleet, row('✓', 'B 胜：'))
})
