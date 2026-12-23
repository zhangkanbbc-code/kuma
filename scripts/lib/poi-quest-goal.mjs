const MAX_SOURCE_BYTES = 2_000_000
const MAX_QUESTS = 2_000
const MAX_FIELDS = 200
const MAX_ARRAY = 2_000
const MAX_DEPTH = 12
const MAX_STRING = 4_000

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

/** 已经解析好的 JSON 逐层过一遍上限，复制成普通对象返回。 */
const boundedCopy = (value, depth, counter) => {
  if (++counter.nodes > 100_000) throw new Error('poi quest goal payload has too many value nodes')
  if (depth > MAX_DEPTH) throw new Error('poi quest goal payload is nested too deeply')
  if (value === null || typeof value === 'boolean') return value
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || Math.abs(value) > 1e9) {
      throw new Error('poi quest goal payload number is out of range')
    }
    return value
  }
  if (typeof value === 'string') {
    if (value.length > MAX_STRING) throw new Error('poi quest goal payload string is too long')
    return value
  }
  if (Array.isArray(value)) {
    if (value.length > MAX_ARRAY) throw new Error('poi quest goal payload array is too long')
    return value.map((item) => boundedCopy(item, depth + 1, counter))
  }
  if (typeof value === 'object') {
    const keys = Object.keys(value)
    if (keys.length > MAX_FIELDS) throw new Error('poi quest goal payload has too many fields')
    const out = {}
    for (const key of keys) {
      if (!key || key.length > 200 || FORBIDDEN_KEYS.has(key)) {
        throw new Error(`unsupported poi quest goal key ${JSON.stringify(key.slice(0, 40))}`)
      }
      out[key] = boundedCopy(value[key], depth + 1, counter)
    }
    return out
  }
  throw new Error(`unsupported poi quest goal value type ${typeof value}`)
}

/**
 * poi 的 fcd 载荷 `assets/data/fcd/questgoal.json`：`{ meta: { name: 'questgoal', version }, data: { [任务号]: … } }`。
 * 2026-09-15 上游把 quest_goal.cson 拆成 assets/data/quest_goal/ 下按周期分的多份 CSON，
 * 并在该目录的 README 里写明外部工具读这份合并好的 JSON——与 CSON 同一份数据、同一个形状。
 */
export const parsePoiQuestGoalPayload = (raw) => {
  if (typeof raw !== 'string' || !raw.length || raw.length > MAX_SOURCE_BYTES) {
    throw new Error('poi quest goal payload must be a bounded non-empty string')
  }
  const parsed = JSON.parse(raw.replace(/^\uFEFF/, ''))
  if (parsed?.meta?.name !== 'questgoal') {
    throw new Error('poi quest goal payload is not the questgoal fcd file')
  }
  const data = parsed.data
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('poi quest goal payload has no data table')
  }
  const questIds = Object.keys(data)
  if (!questIds.length || questIds.length > MAX_QUESTS) {
    throw new Error('poi quest goal payload has an invalid quest count')
  }
  for (const id of questIds) {
    if (!/^\d{1,6}$/.test(id) || Number(id) <= 0) throw new Error(`invalid poi quest id ${id}`)
  }
  const counter = { nodes: 0 }
  const out = {}
  for (const id of questIds) {
    const goal = data[id]
    if (!goal || typeof goal !== 'object' || Array.isArray(goal)) {
      throw new Error(`poi quest ${id} is not an object`)
    }
    out[id] = boundedCopy(goal, 1, counter)
  }
  return out
}
