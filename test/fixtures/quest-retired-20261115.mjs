import retiredPack from './quests-scn-retired-20261115.json' with { type: 'json' }
import laterPack from './quests-scn-retired-20261223.json' with { type: 'json' }

// 维护者裁决 2026-11-15：退场任务用 HEAD 固定正文，保留原规则覆盖。
// 只保留这组回归所需的旧认领候选，避免随季节新增条目改变历史场景。
// B218 已于 2026-12-23 定号 1053，这里仍按当时的未定号形态给。
export const historicalQuestPack = live => {
  const data = { ...live.data, ...retiredPack.data }
  delete data[1053]
  return { ...live, data, unnumbered: { B218: laterPack.unnumbered.B218 } }
}
