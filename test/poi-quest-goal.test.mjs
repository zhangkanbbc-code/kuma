import assert from 'node:assert/strict'
import test from 'node:test'

import { parsePoiQuestGoalPayload } from '../scripts/lib/poi-quest-goal.mjs'

test('poi fcd questgoal payload is copied into a bounded inert table', () => {
  const goals = {
    218: { type: 1, sinking: { description: '補給艦', shipType: [15], required: 3, init: 0 } },
    657: { type: 109, 'destory_item@小口径主砲': { slotitemType2: [1, 2], required: 6, init: 0 } },
  }
  const raw = JSON.stringify({ meta: { name: 'questgoal', version: '2026/12/20/01' }, data: goals })
  assert.deepEqual(parsePoiQuestGoalPayload(`\uFEFF${raw}`), goals)
})

test('poi fcd questgoal payload rejects other files and malformed tables', () => {
  const wrap = (data, name = 'questgoal') => JSON.stringify({ meta: { name }, data })
  assert.throws(() => parsePoiQuestGoalPayload(wrap({ 1: { type: 1 } }, 'map')), /questgoal fcd file/)
  assert.throws(() => parsePoiQuestGoalPayload(wrap({ abc: { type: 1 } })), /invalid poi quest id/)
  assert.throws(() => parsePoiQuestGoalPayload(wrap({ 1: [1] })), /is not an object/)
  assert.throws(() => parsePoiQuestGoalPayload('{"meta":{"name":"questgoal"},"data":{"1":{"__proto__":{"x":1}}}}'), /unsupported poi quest goal key/)
  assert.throws(() => parsePoiQuestGoalPayload(wrap({})), /invalid quest count/)
})
