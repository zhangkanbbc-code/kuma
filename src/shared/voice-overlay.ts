import { buildVoiceTranslationIndex, normalizeVoiceLine } from './voice-lineage'
import { isUntranslatedVoiceText } from './voice-text'

export type VoiceOverlayPackId = 'kcwiki-voice' | 'kcwiki-seasonal-voice'
export type VoiceOverlayScopedPackId = VoiceOverlayPackId | 'subtitle'

export interface VoiceOverlayEntry {
  pack: VoiceOverlayPackId
  ja: string
  zh: string
}

export interface VoiceOverlayScopedEntry {
  /** 空串表示上游空 ja 行按 pack+key 锚定，跳过 ja 漂移校验 */
  ja: string
  zh: string
}

export interface VoiceOverlayScopedTables {
  'kcwiki-voice'?: Record<string, VoiceOverlayScopedEntry | undefined>
  'kcwiki-seasonal-voice'?: Record<string, VoiceOverlayScopedEntry | undefined>
  subtitle?: Record<string, VoiceOverlayScopedEntry | undefined>
}

export type VoiceOverlayByJa =
  | Record<string, string | undefined>
  | readonly { ja: string; zh: string }[]

export interface VoiceOverlayData {
  schemaVersion?: 1 | 2
  compiledAt?: string
  /** v1 兼容字段 */
  entries?: Record<string, VoiceOverlayEntry | undefined>
  /** v1 为 `{ ja, zh }[]`，v2 为 `Record<normalizedJa, zh>` */
  byJa?: VoiceOverlayByJa
  /** v2 按 pack 分桶的精确覆盖（跨族同句异译、空 ja 锚定行、精确槽位覆盖） */
  scoped?: VoiceOverlayScopedTables
  /** v2 深海独立译文表（键为 `normalizeVoiceLine(ja)`，严格不混入舰娘同句索引） */
  abyssByJa?: Record<string, string | undefined>
}

export interface VoiceOverlaySourceRow {
  key: string
  ja: string
  zh: string
}

export interface VoiceOverlayWarning {
  key: string
  pack: VoiceOverlayPackId
  upstreamJa: string
  overlayJa: string
}

export interface VoiceOverlayResult<Row extends VoiceOverlaySourceRow> {
  data: Record<string, Row[] | undefined>
  appliedKeys: string[]
  retiredKeys: string[]
  warnings: VoiceOverlayWarning[]
}

export interface ResolveFirstPartyVoiceContext {
  pack?: VoiceOverlayScopedPackId
  key?: string
  mstId?: number | string | null
  slot?: number | string | null
  ja?: string | null
}

const hasMisplacedJapaneseSource = (row: VoiceOverlaySourceRow): boolean =>
  row.ja.trim() === '' && (row.zh.match(/[ぁ-ゖァ-ヺ]/g)?.length ?? 0) >= 2

const byJaCache = new WeakMap<VoiceOverlayData, Map<string, string>>()
const fullJaCache = new WeakMap<VoiceOverlayData, Map<string, string>>()
const abyssJaCache = new WeakMap<VoiceOverlayData, Map<string, string>>()

const buildOverlayByJaOnlyIndex = (
  overlay: VoiceOverlayData | null | undefined,
): Map<string, string> => {
  if (!overlay) return new Map()
  const cached = byJaCache.get(overlay)
  if (cached) return cached
  const index = new Map<string, string>()
  const rawByJa = overlay.byJa
  if (Array.isArray(rawByJa)) {
    for (const entry of rawByJa) {
      if (!entry) continue
      const key = normalizeVoiceLine(entry.ja)
      const value = `${entry.zh ?? ''}`.trim()
      if (key && value) index.set(key, value)
    }
  } else if (rawByJa && typeof rawByJa === 'object') {
    for (const [rawKey, rawZh] of Object.entries(rawByJa)) {
      const key = normalizeVoiceLine(rawKey)
      const value = typeof rawZh === 'string' ? rawZh.trim() : ''
      if (key && value) index.set(key, value)
    }
  }
  byJaCache.set(overlay, index)
  return index
}

/**
 * 第一方译文优先叠加：同时兼容 v1 `entries` 与 v2 `scoped[pack]` + `byJa`（深海组走 `abyssByJa`）。
 * 只要第一方命中且非空 `ja` 未漂移即覆盖上游 `zh`；`ja` 漂移时跳过并记录 `warnings`；未命中时原样保留上游 `zh`。
 * 返回新行表，不改传入的上游对象。
 */
export const applyVoiceOverlay = <Row extends VoiceOverlaySourceRow>(
  rowsByGroup: Readonly<Record<string, readonly Row[] | undefined>> | null | undefined,
  overlay: VoiceOverlayData | null | undefined,
  pack: VoiceOverlayPackId,
): VoiceOverlayResult<Row> => {
  const scopedBucket = overlay?.scoped?.[pack]
  const legacyEntries = overlay?.entries
  const byJaIndex = buildOverlayByJaOnlyIndex(overlay)
  const abyssIndex = pack === 'kcwiki-voice' ? voiceOverlayAbyssJaIndex(overlay) : null
  const appliedKeys: string[] = []
  const retiredKeys: string[] = []
  const warnings: VoiceOverlayWarning[] = []
  const data: Record<string, Row[] | undefined> = {}

  for (const [group, rows] of Object.entries(rowsByGroup ?? {})) {
    if (!Array.isArray(rows)) {
      data[group] = undefined
      continue
    }
    const isAbyssGroup = pack === 'kcwiki-voice' && Number(group) >= 1_500
    data[group] = rows.map((row) => {
      // kcwiki 偶有把日文原文误填进 zh、ja 留空的行。只在 ja 为空且 zh 至少含
      // 两个假名时，把那一列当作本行的日文锚点；已有 ja 的正常中文译文不受影响。
      const misplacedJapaneseSource = hasMisplacedJapaneseSource(row)
      const upstreamJa = misplacedJapaneseSource ? row.zh : row.ja
      const normUpstreamJa = normalizeVoiceLine(upstreamJa)

      const scopedEntry = scopedBucket?.[row.key]
      const legacyEntry = legacyEntries?.[row.key]
      const keyedEntry = scopedEntry ?? (legacyEntry?.pack === pack ? legacyEntry : undefined)

      if (keyedEntry) {
        const normOverlayJa = normalizeVoiceLine(keyedEntry.ja)
        if (normOverlayJa && normUpstreamJa !== normOverlayJa) {
          warnings.push({
            key: row.key,
            pack,
            upstreamJa,
            overlayJa: keyedEntry.ja,
          })
          return { ...row }
        }
        const zh = `${keyedEntry.zh ?? ''}`.trim()
        if (!zh) return { ...row }
        appliedKeys.push(row.key)
        return { ...row, zh }
      }

      if (normUpstreamJa) {
        const matchedZh = isAbyssGroup
          ? abyssIndex?.get(normUpstreamJa)
          : byJaIndex.get(normUpstreamJa)
        if (matchedZh) {
          appliedKeys.push(row.key)
          return { ...row, zh: matchedZh }
        }
      }

      return { ...row }
    })
  }

  return { data, appliedKeys, retiredKeys, warnings }
}

export const supplementVoiceZhByJa = (
  index: Map<string, string>,
  lines: { ja?: unknown; zh?: unknown }[] | null | undefined,
): void => {
  for (const line of lines ?? []) {
    const key = normalizeVoiceLine(line?.ja)
    const value = `${line?.zh ?? ''}`.trim()
    if (!key || !value || isUntranslatedVoiceText(value) || index.has(key)) continue
    index.set(key, value)
  }
}

/**
 * overlay 舰娘（非深海）日文原文 → 中文译文索引。
 * `byJa` 优先，v1 `entries` 与 v2 `scoped` 仅补空；严格不混入 `abyssByJa`。
 */
export const voiceOverlayJaIndex = (
  overlay: VoiceOverlayData | null | undefined,
): Map<string, string> => {
  if (!overlay) return new Map()
  const cached = fullJaCache.get(overlay)
  if (cached) return new Map(cached)

  const index = new Map(buildOverlayByJaOnlyIndex(overlay))
  for (const entry of Object.values(overlay.entries ?? {})) {
    if (!entry) continue
    const key = normalizeVoiceLine(entry.ja)
    const value = `${entry.zh ?? ''}`.trim()
    if (key && value && !index.has(key)) index.set(key, value)
  }
  for (const bucket of [
    overlay.scoped?.['kcwiki-voice'],
    overlay.scoped?.['kcwiki-seasonal-voice'],
    overlay.scoped?.subtitle,
  ]) {
    for (const entry of Object.values(bucket ?? {})) {
      if (!entry) continue
      const key = normalizeVoiceLine(entry.ja)
      const value = `${entry.zh ?? ''}`.trim()
      if (key && value && !index.has(key)) index.set(key, value)
    }
  }
  fullJaCache.set(overlay, index)
  return new Map(index)
}

/** overlay 深海独立日文原文 → 中文译文索引（仅来自 `abyssByJa`）。 */
export const voiceOverlayAbyssJaIndex = (
  overlay: VoiceOverlayData | null | undefined,
): Map<string, string> => {
  if (!overlay) return new Map()
  const cached = abyssJaCache.get(overlay)
  if (cached) return new Map(cached)

  const index = new Map<string, string>()
  for (const [rawKey, rawZh] of Object.entries(overlay.abyssByJa ?? {})) {
    const key = normalizeVoiceLine(rawKey)
    const value = typeof rawZh === 'string' ? rawZh.trim() : ''
    if (key && value) index.set(key, value)
  }
  abyssJaCache.set(overlay, index)
  return new Map(index)
}

/**
 * 统一解析第一方舰娘/NPC中文译文：
 * 1. 先查对应 pack 的 `scoped`（或 v1 `entries`），非空 `ja` 时校验原文未漂移；
 * 2. 未命中再按 `normalizeVoiceLine(ja)` 查非深海 `byJa`（及 v1 `entries` 兜底）。
 * 绝不读取 `abyssByJa`。
 */
export const resolveFirstPartyVoiceZh = (
  overlay: VoiceOverlayData | null | undefined,
  ctx: ResolveFirstPartyVoiceContext,
): string => {
  if (!overlay) return ''
  const normJa = normalizeVoiceLine(ctx.ja)

  let keyedEntry: VoiceOverlayScopedEntry | undefined
  if (ctx.pack === 'subtitle') {
    const scopedKey =
      ctx.key ?? (ctx.mstId != null && ctx.slot != null ? `${ctx.mstId}:${ctx.slot}` : '')
    if (scopedKey) keyedEntry = overlay.scoped?.subtitle?.[scopedKey]
  } else if (ctx.pack === 'kcwiki-voice' || ctx.pack === 'kcwiki-seasonal-voice') {
    if (ctx.key) {
      const scopedEntry = overlay.scoped?.[ctx.pack]?.[ctx.key]
      const legacyEntry = overlay.entries?.[ctx.key]
      keyedEntry = scopedEntry ?? (legacyEntry?.pack === ctx.pack ? legacyEntry : undefined)
    }
  } else if (ctx.mstId != null && ctx.slot != null) {
    keyedEntry = overlay.scoped?.subtitle?.[`${ctx.mstId}:${ctx.slot}`]
  }

  if (keyedEntry) {
    const normOverlayJa = normalizeVoiceLine(keyedEntry.ja)
    if (!normOverlayJa || normOverlayJa === normJa) {
      const zh = `${keyedEntry.zh ?? ''}`.trim()
      if (zh) return zh
    }
  }

  if (!normJa) return ''
  const byJaHit = buildOverlayByJaOnlyIndex(overlay).get(normJa)
  if (byJaHit) return byJaHit

  const fullIndex = fullJaCache.get(overlay) ?? voiceOverlayJaIndex(overlay)
  return fullIndex.get(normJa) ?? ''
}

/** 统一解析第一方深海中文译文（仅查 `abyssByJa`）。 */
export const resolveFirstPartyAbyssZh = (
  overlay: VoiceOverlayData | null | undefined,
  ja: string | null | undefined,
): string => {
  if (!overlay) return ''
  const normJa = normalizeVoiceLine(ja)
  if (!normJa) return ''
  const cached = abyssJaCache.get(overlay) ?? voiceOverlayAbyssJaIndex(overlay)
  return cached.get(normJa) ?? ''
}

/**
 * 舰娘同句译文（第一方优先，绝不混入深海）：
 * overlay（byJa + 非深海 entries/scoped）→ kuma-voice → subtitle → kcwiki（非深海），后源只补空。
 */
export const buildVoiceZhByJa = (
  subtitleJa: Parameters<typeof buildVoiceTranslationIndex>[0],
  subtitleZh: Parameters<typeof buildVoiceTranslationIndex>[1],
  kcwiki: Record<string, { ja?: unknown; zh?: unknown }[] | undefined>,
  overlay: VoiceOverlayData | null | undefined,
  kuma: Record<string, { ja?: unknown; zh?: unknown }[] | undefined>,
): Map<string, string> => {
  const index = voiceOverlayJaIndex(overlay)
  for (const lines of Object.values(kuma ?? {})) {
    supplementVoiceZhByJa(index, lines)
  }
  for (const [key, value] of buildVoiceTranslationIndex(subtitleJa, subtitleZh)) {
    if (!index.has(key)) index.set(key, value)
  }
  for (const [id, lines] of Object.entries(kcwiki ?? {})) {
    if (Number(id) < 1_500) supplementVoiceZhByJa(index, lines)
  }
  return index
}
