import assert from 'node:assert/strict'
import test from 'node:test'

import { buildMapEnemyComps } from '../scripts/lib/map-enemy-comps.mjs'

const ships = [1579, 1562, 1577]
const comp = (formation, exp) => `
<tr><td style="width: 100px; background-color: #ff0000; color: #ffffff;">
<p><b>S</b></p></td><td><p>敵艦隊</p></td></tr>
<tr><td colspan="2"><table>
<tr><td class="formation_mobile">${formation}</td><td class="enemy_mobile">${ships
    .map((id) => `<div class="hfBox"><span class="hfText">(${id})<span lang="ja">舰${id}</span></span></div>`)
    .join('')}</td></tr>
<tr><td>${exp ? `<p>经验值</p><p>${exp}</p>` : ''}</td></tr>
</table></td></tr>`

// 真实解析器读舰娘百科海域页，另两份用汇编的真实输入形状
const build = ({ html, legacy = [], previous = [] }) => {
  const { data } = buildMapEnemyComps({
    pages: new Map([['5-5', { html, title: '5-5' }]]),
    legacy: { '5-5': { nodes: { S: { enemyComps: legacy } } } },
    previous: { '5-5': { nodes: { S: previous } } },
    checkedAt: '2026-12-23',
    codes: ['5-5'],
  })
  return data.maps['5-5'].nodes.S.map(({ exp, phase }) => ({ exp, phase }))
}

test('百科补录原本只有 wikiwiki 有的编成时，「通关后」标记与经验都带过来', () => {
  const legacy = [{ formation: 3, shipIds: ships, exp: 480, phase: '通关后' }]
  assert.deepEqual(build({ html: comp('輪形陣'), legacy }), [{ exp: 480, phase: '通关后' }])
})

test('经验取值：百科自己写的优先，其次对上的那一票，再次上一版包', () => {
  const legacy = [{ formation: 3, shipIds: ships, exp: 480 }]
  const previous = [{ formation: 3, ships, exp: 500 }]
  assert.deepEqual(build({ html: comp('輪形陣', 470), legacy, previous }), [{ exp: 470, phase: undefined }])
  assert.deepEqual(build({ html: comp('輪形陣'), legacy, previous }), [{ exp: 480, phase: undefined }])
  assert.deepEqual(build({ html: comp('輪形陣'), previous }), [{ exp: 500, phase: undefined }])
})

test('阵形互斥的那一条不借经验也不借标记：同一套舰换个阵形，经验可以不同', () => {
  assert.deepEqual(build({ html: comp('単縦陣'), legacy: [{ formation: 3, shipIds: ships, exp: 480, phase: '通关后' }] }), [
    { exp: undefined, phase: undefined },
  ])
  assert.deepEqual(build({ html: comp('単縦陣'), previous: [{ formation: 3, ships, exp: 480 }] }), [
    { exp: undefined, phase: undefined },
  ])
})
