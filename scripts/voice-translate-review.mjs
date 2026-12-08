// 台词自补层的**审稿单**：逐形态、逐行的「场合 | 日文 | 译文 | 状态」四列对照。
//
// ---- 为什么它只落 assets/review/ ----
// 日文原文本身 2026-08-22 起已经随包（`kuma-voice` 有 `ja` 列），所以这份材料不再是
// 「日文的唯一去处」；它留在 review 里的理由换成了**它是给人读的整理稿**：
// 逐形态分节、带抽检建议、带待复核清单与颜表情发放面，这些都不该塞进运行时的数据包。
// `assets/review/` 既在 .gitignore 里，也在打包排除清单里，两道都挡着。
//
// ---- 它是「重跑得出来」的，不是一次性产物 ----
// 日中两列都取自 `assets/lodes/kuma-voice.json`（入仓、随包）。改完包重跑一次，
// 审稿单就跟着新了。所以逐句订正的流程是：改包 → 重跑这个脚本 → 拿新审稿单再过一遍。
//
//   node scripts/voice-translate-review.mjs
//
// ---- 与底本的对账不在这里 ----
// 「包里的 ja 是不是与本机底本 `wikiwiki-voice` 逐行对得上」由
// `test/voice-attribution.test.mjs` 独立跑一遍——**配错的样子和配对的一模一样**，
// 只有比对底本才看得出来，那属于护栏该管的事。这份材料只负责把包里的两列摆出来给人读。

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { VOICE_EMOTICON_PERSONA, VOICE_TRANSLATE_NOTES } from './lib/voice-translate-notes.mjs'
import { normalizeVoiceLine } from '../src/shared/voice-lineage.ts'
import { isUntranslatedVoiceText } from '../src/shared/voice-text.ts'

/** 颜表情的译注一律以这个词开头（`voice-translate-notes` 里生成时钉死的口径）。 */
const EMOTICON_NOTE_PREFIX = '颜表情：'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const lodeDir = path.join(root, 'assets', 'lodes')
const reviewDir = path.join(root, 'assets', 'review')

const readPack = (id, required) => {
  const file = path.join(lodeDir, `${id}.json`)
  if (!existsSync(file)) {
    if (required) throw new Error(`找不到 assets/lodes/${id}.json——审稿单就是照着它生成的。`)
    return {}
  }
  return JSON.parse(readFileSync(file, 'utf8'))
}

const kumaPack = readPack('kuma-voice', true)
const kuma = kumaPack.data?.ships ?? {}
const overlayPack = readPack('kuma-voice-zh', true)
const overlay = overlayPack.data ?? {}
const abyssPack = readPack('kuma-abyss-voice', true)
const abyss = abyssPack.data?.ships ?? {}
const abyssSource = JSON.parse(
  readFileSync(path.join(root, 'scripts', 'abyss-voice-zh.json'), 'utf8'),
)
const abyssWiki = readPack('wikiwiki-abyss-voice', true).data ?? {}
const regularPack = readPack('kcwiki-voice', true)
const seasonalPack = readPack('kcwiki-seasonal-voice', true)
const localization = readPack('kcwiki-localization', false).data?.entities?.ship ?? {}
const shipName = (mstId) => localization?.[`${mstId}`]?.zh || `#${mstId}`

const escapeCell = (value) =>
  `${value ?? ''}`.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ⏎ ').trim()

const forms = Object.keys(kuma)
  .map(Number)
  .sort((left, right) => left - right)

/**
 * 这个形态属于哪一个角色（底本的一页 = 一个角色的全部形态）。
 * 反查表直接从人设表自己的 `forms` 建——这样审稿单只靠「随包的自译包 + 那张表」就能生成，
 * 不依赖不随包的底本。
 */
const pageByForm = new Map()
for (const [page, entry] of Object.entries(VOICE_EMOTICON_PERSONA)) {
  for (const formId of entry.forms ?? []) pageByForm.set(formId, page)
}
const pageOf = (mstId) => pageByForm.get(Number(mstId)) ?? ''

let totalRows = 0
let draftRows = 0
let unmatched = 0
let emoticonRows = 0
const sections = []
const draftIndex = []
const personaRoster = []

for (const mstId of forms) {
  const rows = kuma[`${mstId}`] ?? []
  const lines = []
  let emoticonHere = 0
  for (const row of rows) {
    totalRows += 1
    // 日文直接取包里的那一列（2026-08-22 起它就住在包里）。
    // 它与底本对不对得上是护栏的事，不是这份材料的事——见文件头。
    const ja = `${row.ja ?? ''}`
    if (!ja) unmatched += 1
    const flags = []
    if (row.draft) {
      draftRows += 1
      flags.push('**待复核**')
      const note = VOICE_TRANSLATE_NOTES[row.key]
      if (note) flags.push(note)
      if (note?.startsWith(EMOTICON_NOTE_PREFIX)) {
        emoticonHere += 1
        emoticonRows += 1
      }
      draftIndex.push({ mstId, row, note: note ?? '' })
    }
    if (row.basis === 'ambiguous') flags.push('同槽多候选 · 不给播放钮')
    if (row.basis === 'divergent') flags.push('与音轨对不上 · 不给播放钮')
    if (!ja) flags.push('⚠ 上游没有日文原文')
    lines.push(
      `| ${escapeCell(row.scene)} | ${escapeCell(ja)} | ${escapeCell(row.zh)} | ${
        escapeCell(flags.join('；')) || '—'
      } |`,
    )
  }
  const persona = VOICE_EMOTICON_PERSONA[pageOf(mstId)]
  const personaLabel = persona?.persona ?? '未定性'
  const emoticonLabel = emoticonHere
    ? `启用 ${emoticonHere} 处`
    : persona?.enabled
      ? '本形态 0 处（人设可发放，但没有合适的句子）'
      : '未启用（人设）'
  personaRoster.push({ mstId, personaLabel, emoticonLabel, count: emoticonHere })
  sections.push(
    [
      `### ${shipName(mstId)} · \`${mstId}\`（${rows.length} 条）`,
      '',
      `人设：${personaLabel} · 颜表情：${emoticonLabel}`,
      '',
      '| 场合 | 日文原文 | 中文译文 | 状态 |',
      '|---|---|---|---|',
      ...lines,
      '',
    ].join('\n'),
  )
}

const head = [
  '# 台词自补层 · 审稿单',
  '',
  '> **这份文件只在维护者本机存在**：不入仓、不随分发物。',
  '> 它是给人读的整理稿——日中两列都取自随包的 `kuma-voice`，另加抽检建议、待复核清单、',
  '> 颜表情发放面。日文原文本身 2026-08-22 起已随包（包里有 `ja` 列）。',
  '> 由 `node scripts/voice-translate-review.mjs` 生成，改完包重跑一次即可刷新。',
  '',
  `- 包版本：\`${kumaPack.meta?.version ?? '?'}\`（编译于 ${kumaPack.data?.compiledAt ?? '?'}）`,
  `- 覆盖形态：**${forms.length}**；译文行：**${totalRows}**`,
  `- 待复核（\`draft\`）：**${draftRows}** 行，占 ${((draftRows / Math.max(1, totalRows)) * 100).toFixed(1)}%`,
  `- 没有日文原文的行：**${unmatched}**${unmatched ? '（上游那一页只填了中文；照实留空，不据中文回译）' : ''}`,
  `- 颜表情：**${emoticonRows}** 行，分布在 ${
    new Set(personaRoster.filter((entry) => entry.count).map((entry) => entry.mstId)).size
  } 个形态；发放面见下方「颜表情发放面」`,
  '',
  '## 怎么抽检',
  '',
  '1. **先看下面那张「待复核」清单**——那是译者自己拿不准的行，问题密度最高；',
  '   加了颜表情的行也在里面（表情是从文本推断的语气，我们听不到音频）。',
  '2. 再挑几个自己熟的角色，整节读一遍：看**语癖**在不在（口头禅、自称、腔调），',
  '   看**场合**对不对得上（时报的点数、入渠/补给/编成这些固定戏份）。',
  '3. 哪一句不顺口，把「形态 + 场合」丢回来即可——包里逐行独立，改一句不动别的。',
  '',
  '## 标点体例（两条，机器保证）',
  '',
  '> ① **行尾不写句号**（`？！～` 保留，行内分句的句号也保留，只删最末那一个）；',
  '> ② **`……。` 是病句**——中文语境里省略号与句号同级，任何位置见一个改一个。',
  '>',
  '> 这两条由 `src/shared/voice-text.ts` 逐行强制：包落盘前过一道、显示时再过一道，',
  '> 护栏 `test/voice-text.test.mjs` 盯着包里不许有不合体例的行。',
  '> 手工改完包跑 `npm run voice:punct` 就地归一，再跑 `npm run voice:review` 刷新本表。',
  '',
  '## 颜表情发放面（单位是角色，不是句子）',
  '',
  '> 严肃军人系 / 威严大姐系 / 冷淡系一律零发放，哪怕某句情绪再强；',
  '> 元气系 / 撒娇系 / 小动物系才逐句判断，且只点一两处。平叙句、严肃句、时报报时一律不加。',
  '',
  '| 形态 | 人设 | 颜表情 |',
  '|---|---|---|',
  ...personaRoster.map(
    (entry) =>
      `| ${escapeCell(shipName(entry.mstId))} | ${escapeCell(entry.personaLabel)} | ${escapeCell(
        entry.emoticonLabel,
      )} |`,
  ),
  '',
  '## 待复核清单（译者自己标的）',
  '',
  '| 形态 | 场合 | 译文 | 为什么标 |',
  '|---|---|---|---|',
  ...draftIndex.map(
    (entry) =>
      `| ${escapeCell(shipName(entry.mstId))} | ${escapeCell(entry.row.scene)} | ${escapeCell(
        entry.row.zh,
      )} | ${escapeCell(entry.note) || '—'} |`,
  ),
  '',
  '## 逐形态对照',
  '',
]

const regularShips = regularPack.data ?? {}
const seasonalShips = seasonalPack.data?.ships ?? {}
const subtitleJaPack = readPack('subtitle-ja', false).data ?? {}
const subtitleNpcPack = readPack('subtitle-npc', false).data ?? {}
const subtitleEnemiesPack = readPack('subtitle-enemies', false).data ?? {}

const isMisplacedJa = (row) =>
  `${row?.ja ?? ''}`.trim() === '' &&
  (`${row?.zh ?? ''}`.match(/[ぁ-ゖァ-ヺ]/g)?.length ?? 0) >= 2
const sourceJaOf = (row) => (isMisplacedJa(row) ? `${row?.zh ?? ''}` : `${row?.ja ?? ''}`)

// 统一兼容 kuma-voice-zh v2（byJa 对象 + scoped 三分桶 + abyssByJa）与 v1（entries + byJa 数组）
const overlayByJaMap = new Map()
if (Array.isArray(overlay.byJa)) {
  for (const entry of overlay.byJa) {
    const k = normalizeVoiceLine(entry?.ja)
    if (k && entry?.zh) overlayByJaMap.set(k, { ja: `${entry.ja}`, zh: `${entry.zh}` })
  }
} else if (overlay.byJa && typeof overlay.byJa === 'object') {
  for (const [jaKey, zh] of Object.entries(overlay.byJa)) {
    const k = normalizeVoiceLine(jaKey)
    if (k && zh) overlayByJaMap.set(k, { ja: jaKey, zh: `${zh}` })
  }
}

const overlayAbyssByJaMap = new Map()
if (overlay.abyssByJa && typeof overlay.abyssByJa === 'object') {
  for (const [jaKey, zh] of Object.entries(overlay.abyssByJa)) {
    const k = normalizeVoiceLine(jaKey)
    if (k && zh) overlayAbyssByJaMap.set(k, { ja: jaKey, zh: `${zh}` })
  }
}

const overlayScopedList = []
for (const [pack, bucket] of Object.entries(overlay.scoped ?? {})) {
  for (const [key, entry] of Object.entries(bucket ?? {})) {
    if (!entry) continue
    overlayScopedList.push({ pack, key, ja: `${entry.ja ?? ''}`, zh: `${entry.zh ?? ''}`, draft: entry.draft })
  }
}
for (const [key, entry] of Object.entries(overlay.entries ?? {})) {
  if (!entry) continue
  overlayScopedList.push({ pack: entry.pack, key, ja: `${entry.ja ?? ''}`, zh: `${entry.zh ?? ''}`, draft: entry.draft })
}

// 统计全库随包上游独立日文句与第一方（kuma-voice / kuma-abyss-voice / kuma-voice-zh）接管进度
const firstPartyShipJa = new Set(overlayByJaMap.keys())
for (const item of overlayScopedList) {
  const k = normalizeVoiceLine(item.ja)
  if (k) firstPartyShipJa.add(k)
}
for (const rows of Object.values(kuma)) {
  for (const row of rows ?? []) {
    const k = normalizeVoiceLine(row?.ja)
    if (k && !isUntranslatedVoiceText(row?.zh)) firstPartyShipJa.add(k)
  }
}
const firstPartyAbyssJa = new Set(overlayAbyssByJaMap.keys())
for (const rows of Object.values(abyss)) {
  for (const row of rows ?? []) {
    const k = normalizeVoiceLine(row?.ja)
    if (k && !isUntranslatedVoiceText(row?.zh)) firstPartyAbyssJa.add(k)
  }
}

const collectUniqueJa = (sets) => {
  const all = new Set()
  for (const s of sets) for (const k of s) all.add(k)
  return all
}
const countCovered = (allSet, coveredSet) => {
  let hit = 0
  for (const k of allSet) if (coveredSet.has(k)) hit += 1
  return hit
}

const regularUpstreamJa = new Set()
const abyssUpstreamJa = new Set()
for (const [mstId, rows] of Object.entries(regularShips)) {
  const isAbyss = Number(mstId) >= 1500
  for (const row of rows ?? []) {
    const k = normalizeVoiceLine(sourceJaOf(row))
    if (k) (isAbyss ? abyssUpstreamJa : regularUpstreamJa).add(k)
  }
}
for (const table of Object.values(subtitleJaPack)) {
  for (const line of Object.values(table ?? {})) {
    const k = normalizeVoiceLine(line)
    if (k && k !== '...') regularUpstreamJa.add(k)
  }
}
const seasonalUpstreamJa = new Set()
for (const rows of Object.values(seasonalShips)) {
  for (const row of rows ?? []) {
    const k = normalizeVoiceLine(sourceJaOf(row))
    if (k) seasonalUpstreamJa.add(k)
  }
}
for (const entry of Object.values(subtitleEnemiesPack)) {
  const k = normalizeVoiceLine(entry?.ja ?? entry?.jp)
  if (k) abyssUpstreamJa.add(k)
}
const npcUpstreamJa = new Set()
for (const entry of Object.values(subtitleNpcPack)) {
  if (typeof entry === 'string') {
    const k = normalizeVoiceLine(entry)
    if (k) npcUpstreamJa.add(k)
  } else if (entry && typeof entry === 'object') {
    for (const item of Object.values(entry)) {
      const k = normalizeVoiceLine(item?.ja ?? item?.jp ?? item)
      if (k) npcUpstreamJa.add(k)
    }
  }
}

const regularCovered = countCovered(regularUpstreamJa, firstPartyShipJa)
const seasonalCovered = countCovered(seasonalUpstreamJa, firstPartyShipJa)
const abyssCovered = countCovered(abyssUpstreamJa, firstPartyAbyssJa)
const npcCovered = countCovered(npcUpstreamJa, firstPartyShipJa)
const allShipJa = collectUniqueJa([regularUpstreamJa, seasonalUpstreamJa, npcUpstreamJa])
const allShipCovered = countCovered(allShipJa, firstPartyShipJa)
const pct = (n, total) => `${((n / Math.max(1, total)) * 100).toFixed(2)}%`

const byJaEntries = [...overlayByJaMap.values()]
const overlaySections = [
  '## 第一方优先译文层（kuma-voice-zh）',
  '',
  `- schemaVersion：**${overlay.schemaVersion ?? 1}**（编译于 ${overlay.compiledAt ?? '?'}）`,
  `- \`byJa\`：**${overlayByJaMap.size}** 句｜\`scoped\`：**${overlayScopedList.length}** 条｜\`abyssByJa\`：**${overlayAbyssByJaMap.size}** 句`,
  `- 待复核（\`draft\`）：**${overlayScopedList.filter((entry) => entry?.draft).length}**`,
  '',
  '### 全库第一方接管进度（按独立日文句计，含 kuma-voice / kuma-abyss-voice / kuma-voice-zh）',
  '',
  '| 维度 | 已接管 | 上游独立句 | 占比 |',
  '|---|---:|---:|---:|',
  `| 舰娘常规台词 | ${regularCovered} | ${regularUpstreamJa.size} | ${pct(regularCovered, regularUpstreamJa.size)} |`,
  `| 舰娘季节台词 | ${seasonalCovered} | ${seasonalUpstreamJa.size} | ${pct(seasonalCovered, seasonalUpstreamJa.size)} |`,
  `| 界面 NPC 台词 | ${npcCovered} | ${npcUpstreamJa.size} | ${pct(npcCovered, npcUpstreamJa.size)} |`,
  `| 舰娘 + 季节 + NPC 合并去重 | ${allShipCovered} | ${allShipJa.size} | ${pct(allShipCovered, allShipJa.size)} |`,
  `| 深海台词（随包上游） | ${abyssCovered} | ${abyssUpstreamJa.size} | ${pct(abyssCovered, abyssUpstreamJa.size)} |`,
  '',
  ...(overlayScopedList.length
    ? [
        '### scoped 精确覆盖条目',
        '',
        '| 包 | key | 日文原文 | 中文译文 | 状态 |',
        '|---|---|---|---|---|',
        ...overlayScopedList.map(
          (entry) =>
            `| ${escapeCell(entry.pack)} | \`${escapeCell(entry.key)}\` | ${escapeCell(entry.ja)} | ${escapeCell(entry.zh)} | ${entry.draft ? '**待复核**' : '可用'} |`,
        ),
        '',
      ]
    : []),
  `### byJa 第一方译文（${byJaEntries.length} 句）`,
  '',
  '| 日文原文 | 中文译文 | 状态 |',
  '|---|---|---|',
  ...byJaEntries.map(
    (entry) => `| ${escapeCell(entry.ja)} | ${escapeCell(entry.zh)} | 可用 |`,
  ),
  '',
]

const abyssForms = new Set(Object.keys(abyss))
const abyssPageRows = new Map()
for (const [mstId, rows] of Object.entries(abyssWiki)) {
  if (!abyssForms.has(mstId)) continue
  for (const row of rows ?? []) {
    const key = normalizeVoiceLine(row.ja)
    if (!key || row.scene === 'CV' || `${row.ja ?? ''}`.startsWith('CV：') ||
        `${row.ja ?? ''}`.includes('イラストレーター')) continue
    const byPage = abyssPageRows.get(key) ?? new Map()
    const scenes = byPage.get(row.page) ?? new Set()
    scenes.add(row.scene)
    byPage.set(row.page, scenes)
    abyssPageRows.set(key, byPage)
  }
}

const abyssByPage = new Map()
for (const entry of abyssSource.byJa ?? []) {
  const byPage = abyssPageRows.get(normalizeVoiceLine(entry.ja))
  for (const [page, scenes] of byPage ?? []) {
    const rows = abyssByPage.get(page) ?? []
    rows.push({ entry, scenes: [...scenes] })
    abyssByPage.set(page, rows)
  }
}
const abyssRoleSections = [...abyssByPage]
  .sort(([left], [right]) => left.localeCompare(right, 'ja'))
  .map(([page, rows]) => {
    rows.sort(
      (left, right) =>
        Number(Boolean(right.entry.draft)) - Number(Boolean(left.entry.draft)) ||
        left.scenes.join('／').localeCompare(right.scenes.join('／'), 'ja'),
    )
    return [
      `### ${page}（${rows.length} 句）`,
      '',
      '| 场合 | 日文原文 | 中文译文 | 状态 |',
      '|---|---|---|---|',
      ...rows.map(({ entry, scenes }) => {
        const flags = []
        if (entry.draft) flags.push('**待复核**')
        if (entry.note) flags.push(entry.note)
        if (entry.skip) flags.push('跳过')
        return `| ${escapeCell(scenes.join('／'))} | ${escapeCell(entry.ja)} | ${escapeCell(entry.zh)} | ${escapeCell(flags.join('；')) || '可用'} |`
      }),
      '',
    ].join('\n')
  })
const abyssSections = [
  '## 深海台词自译层',
  '',
  `- 译文源：**${abyssSource.byJa?.length ?? 0}** 句；覆盖角色页：**${abyssByPage.size}**`,
  `- 待复核（\`draft\`）：**${(abyssSource.byJa ?? []).filter((entry) => entry?.draft).length}**`,
  '',
  ...abyssRoleSections,
]

mkdirSync(reviewDir, { recursive: true })
const outFile = path.join(reviewDir, 'voice-translate-review.md')
writeFileSync(outFile, [...head, ...sections, ...abyssSections, ...overlaySections].join('\n'))
console.log(
  `[review] 审稿单已写出：${path.relative(root, outFile)}` +
    `（${forms.length} 形态 / ${totalRows} 行 / 待复核 ${draftRows} 行` +
    `${unmatched ? ` / 无日文原文 ${unmatched} 行` : ''}` +
    ` / 深海自译 ${abyssSource.byJa?.length ?? 0} 句` +
    ` / 第一方译文层 v${overlay.schemaVersion ?? 1}：byJa ${overlayByJaMap.size} + scoped ${overlayScopedList.length} + abyssByJa ${overlayAbyssByJaMap.size}` +
    ` / 舰娘接管 ${allShipCovered}/${allShipJa.size} (${pct(allShipCovered, allShipJa.size)})）`,
)
