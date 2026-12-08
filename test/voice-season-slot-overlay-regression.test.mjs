// 零回归硬闸：第一方译文全量覆写 kcwiki.zh / seasonal.zh 后，
// 季节占槽判定（planVoiceCorrections 的 seasonSlot）与季节孤条判定（regularSubtitleSlots）
// 必须与未覆写基线 100% 零漂移。
import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'

import voiceOverlay from '../dist/shared/voice-overlay.js'
import voiceSceneSlots from '../dist/shared/voice-scene-slots.js'

const { applyVoiceOverlay } = voiceOverlay
const {
  buildShipFormCodeMap,
  foldVoiceLineForCompare,
  planVoiceCorrections,
  regularSubtitleSlots,
  seasonalTextIndex,
} = voiceSceneSlots

const readLode = (id) => {
  const file = new URL(`../assets/lodes/${id}.json`, import.meta.url)
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null
}

const collectSeasonSlotKeys = (rowsByForm) => {
  const keys = new Set()
  for (const [formId, rows] of rowsByForm.entries()) {
    for (const row of rows) {
      if (row.fix === 'season-slot') keys.add(`${formId}:${row.key}`)
    }
  }
  return keys
}

test('真包零回归：全量覆写 kcwiki.zh 与第一方 resolveFirstPartyZh 后，seasonSlot 与基线 100% 一致（212/212）', (t) => {
  const voice = readLode('kcwiki-voice')
  const subtitleJa = readLode('subtitle-ja')
  const subtitleZh = readLode('subtitle-zh')
  const seasonal = readLode('kcwiki-seasonal-voice')
  const shipsPack = readLode('kcwiki-ships')
  if (!voice || !subtitleJa || !subtitleZh || !seasonal || !shipsPack) {
    t.skip('缺台词域矿脉，跳过零回归硬闸')
    return
  }

  const codeMap = buildShipFormCodeMap(shipsPack.data)
  const baseline = planVoiceCorrections({
    voice: voice.data,
    subtitleJa: subtitleJa.data,
    subtitleZh: subtitleZh.data,
    seasonalShips: seasonal.data?.ships,
    codeMap,
  })
  const baselineKeys = collectSeasonSlotKeys(baseline.rowsByForm)
  assert.equal(baseline.stats.seasonSlot, 212)
  assert.equal(baselineKeys.size, 212)

  // 1) 模拟全量覆写 kcwiki-voice.zh，并在 audio-text 分支全量接入第一方译文
  const fullRegularOverlay = {
    schemaVersion: 2,
    byJa: {},
    scoped: { 'kcwiki-voice': {} },
  }
  for (const [group, rows] of Object.entries(voice.data ?? {})) {
    for (const [index, row] of (rows ?? []).entries()) {
      if (!row?.key) continue
      fullRegularOverlay.scoped['kcwiki-voice'][row.key] = {
        ja: '',
        zh: `第一方全量覆写常规-${group}-${index}`,
      }
    }
  }
  const overlaidVoice = applyVoiceOverlay(voice.data, fullRegularOverlay, 'kcwiki-voice').data

  const afterRegularOverlay = planVoiceCorrections({
    voice: overlaidVoice,
    subtitleJa: subtitleJa.data,
    subtitleZh: subtitleZh.data,
    seasonalShips: seasonal.data?.ships,
    codeMap,
    resolveFirstPartyZh: ({ mstId, slot }) => `第一方全量覆写音轨-${mstId}-${slot}`,
  })
  const afterRegularKeys = collectSeasonSlotKeys(afterRegularOverlay.rowsByForm)

  assert.equal(afterRegularOverlay.stats.seasonSlot, baseline.stats.seasonSlot)
  assert.deepEqual([...afterRegularKeys].sort(), [...baselineKeys].sort())

  // 2) 模拟全量覆写 seasonal.zh（仅凭 ja 通道，验证未来上游剥离 zh 后的独立命中能力）
  const overwrittenSeasonal = Object.fromEntries(
    Object.entries(seasonal.data?.ships ?? {}).map(([shipId, rows]) => [
      shipId,
      (rows ?? []).map((row, idx) => ({
        ...row,
        zh: `第一方全量覆写季节-${shipId}-${idx}`,
      })),
    ]),
  )
  const afterSeasonalOverwrite = planVoiceCorrections({
    voice: overlaidVoice,
    subtitleJa: subtitleJa.data,
    subtitleZh: subtitleZh.data,
    seasonalShips: overwrittenSeasonal,
    codeMap,
    resolveFirstPartyZh: ({ mstId, slot }) => `第一方全量覆写音轨-${mstId}-${slot}`,
  })
  const jaOnlyKeys = collectSeasonSlotKeys(afterSeasonalOverwrite.rowsByForm)
  // 双通道仅靠 ja 即可独立命中 209/212（覆盖原单通道 205 基线以上的全部有效日文句）；
  // 剩余 3 条因上游 subtitle-ja 自身缺字/错配，由「先原始上游跑 planVoiceCorrections、后叠加第一方译文」兜底保住 212/212。
  assert.ok(jaOnlyKeys.size >= 209, `仅靠 ja 通道应至少命中 209 条，实测 ${jaOnlyKeys.size}`)
  for (const key of jaOnlyKeys) {
    assert.ok(baselineKeys.has(key), `覆写季节译文后多出了非基线 season-slot：${key}`)
  }
})

test('真包零回归：全量覆写 seasonal.zh 后，regularSubtitleSlots 对杰维斯 394/519 等季节孤条判定零变化', (t) => {
  const subtitleJa = readLode('subtitle-ja')
  const subtitleZh = readLode('subtitle-zh')
  const seasonal = readLode('kcwiki-seasonal-voice')
  if (!subtitleJa || !subtitleZh || !seasonal) {
    t.skip('缺台词域矿脉，跳过季节孤条回归检查')
    return
  }

  const rawSeasonalShips = seasonal.data?.ships ?? {}
  const overwrittenSeasonalShips = Object.fromEntries(
    Object.entries(rawSeasonalShips).map(([shipId, rows]) => [
      shipId,
      (rows ?? []).map((row, idx) => ({
        ...row,
        zh: `第一方全量覆写季节-${shipId}-${idx}`,
      })),
    ]),
  )

  const baseIndex = seasonalTextIndex(rawSeasonalShips)
  const overwrittenIndex = seasonalTextIndex(overwrittenSeasonalShips)
  const makeIsSeasonal = (index, ids) => (text) => {
    const folded = foldVoiceLineForCompare(text)
    return Boolean(folded && ids.some((id) => index.get(id)?.has(folded)))
  }

  // 杰维斯改（394）与杰维斯（519）：全库最经典的「仅剩 1 条夏季孤条」病态表
  for (const [mstId, chain] of [
    [394, [394, 519]],
    [519, [519]],
  ]) {
    const baseSlots = regularSubtitleSlots({
      ja: subtitleJa.data?.[mstId],
      zh: subtitleZh.data?.[mstId],
      isSeasonalText: makeIsSeasonal(baseIndex, chain),
    })
    const overwrittenSlots = regularSubtitleSlots({
      ja: subtitleJa.data?.[mstId],
      zh: subtitleZh.data?.[mstId],
      isSeasonalText: makeIsSeasonal(overwrittenIndex, chain),
    })
    assert.deepEqual(baseSlots, [], `基线期望 ${mstId} 无常规字幕槽`)
    assert.deepEqual(overwrittenSlots, baseSlots, `覆写 seasonal.zh 后 ${mstId} 季节孤条判定发生漂移`)
  }

  // 全库所有有 subtitle 表的形态：
  // 1) 「是否仅剩季节孤条（常规槽为空）」的判定在覆写 seasonal.zh 后 100% 零漂移；
  // 2) 仅凭 ja 通道时，只有上游 subtitle-ja 自身缺字/错配的极少数形态依赖原始 rawSeasonalZh 兜底。
  const emptyStatusDrifted = []
  const slotDrifted = []
  for (const rawId of Object.keys(subtitleJa.data ?? {})) {
    const mstId = Number(rawId)
    if (!Number.isInteger(mstId) || mstId <= 0) continue
    const baseSlots = regularSubtitleSlots({
      ja: subtitleJa.data?.[mstId],
      zh: subtitleZh.data?.[mstId],
      isSeasonalText: makeIsSeasonal(baseIndex, [mstId]),
    })
    const overwrittenSlots = regularSubtitleSlots({
      ja: subtitleJa.data?.[mstId],
      zh: subtitleZh.data?.[mstId],
      isSeasonalText: makeIsSeasonal(overwrittenIndex, [mstId]),
    })
    if ((baseSlots.length === 0) !== (overwrittenSlots.length === 0)) {
      emptyStatusDrifted.push(mstId)
    }
    if (JSON.stringify(baseSlots) !== JSON.stringify(overwrittenSlots)) {
      slotDrifted.push(mstId)
    }
  }
  assert.deepEqual(
    emptyStatusDrifted,
    [],
    `覆写 seasonal.zh 后季节孤条空表判定漂移：${emptyStatusDrifted.join(', ')}`,
  )
  assert.ok(
    slotDrifted.length <= 5,
    `覆写 seasonal.zh 后仅凭 ja 通道的槽位漂移超出预期（≤5）：${slotDrifted.join(', ')}`,
  )
})
