#!/usr/bin/env node
// 从 scripts/voice-zh/**/*.json 分片目录、kuma-voice.json 的同句自译与随包上游台词零网络编译第一方优先译文层 v2。
//
//   node scripts/build-voice-overlay.mjs          # 编译并写出 assets/lodes/kuma-voice-zh.json
//   node scripts/build-voice-overlay.mjs --check  # 只校验（冲突/漂移/孤儿/标点/空串/括注告警/与 kuma-voice 同句异译），不写盘

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { normalizeVoiceLine } from '../src/shared/voice-lineage.ts'
import { isVoiceTextNormalized, normalizeVoiceText } from '../src/shared/voice-text.ts'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const shardRoot = path.join(root, 'scripts', 'voice-zh')
const outFile = path.join(root, 'assets', 'lodes', 'kuma-voice-zh.json')
const checkOnly = process.argv.includes('--check')

const SCOPED_PACKS = ['kcwiki-voice', 'kcwiki-seasonal-voice', 'subtitle']
const CJK_RE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u
const RUBY_TEMPLATE_RE = /\{\{\s*ruby-zh\b/i
// 外语括号注告警：如 "Good morning（早安）"、"Grazie(谢谢)"
const FOREIGN_GLOSS_RE = /[A-Za-zÀ-ÿ]{2,}(?:[\s'’.-][A-Za-zÀ-ÿ]+)*\s*[（(][\u4e00-\u9fff][^）)]{0,24}[）)]/

const readOptionalPack = (id) => {
  const file = path.join(root, 'assets', 'lodes', `${id}.json`)
  if (!existsSync(file)) return null
  return JSON.parse(readFileSync(file, 'utf8'))
}

const isMisplacedJapaneseRow = (row) =>
  `${row?.ja ?? ''}`.trim() === '' &&
  (`${row?.zh ?? ''}`.match(/[ぁ-ゖァ-ヺ]/g)?.length ?? 0) >= 2

const sourceJaOf = (row) =>
  isMisplacedJapaneseRow(row) ? `${row?.zh ?? ''}` : `${row?.ja ?? ''}`

const listJsonFiles = (dir) => {
  if (!existsSync(dir)) return []
  const files = []
  const walk = (current) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (entry.isFile() && entry.name.endsWith('.json')) files.push(full)
    }
  }
  walk(dir)
  return files.sort((a, b) =>
    path.relative(dir, a).replace(/\\/g, '/').localeCompare(path.relative(dir, b).replace(/\\/g, '/')),
  )
}

/**
 * 收集随包上游台词的全部日文集合与按 pack+key 的行索引，供漂移与孤儿校验；
 * 另给一份不含 kuma 自译包的上游日文集合，供 kuma-voice 同句回填。
 */
const buildUpstreamIndexes = () => {
  const shipJaSet = new Set()
  const abyssJaSet = new Set()
  const rowsByPack = {
    'kcwiki-voice': new Map(),
    'kcwiki-seasonal-voice': new Map(),
    subtitle: new Map(),
  }

  const kcwikiVoice = readOptionalPack('kcwiki-voice')?.data ?? {}
  for (const [mstId, rows] of Object.entries(kcwikiVoice)) {
    const isAbyss = Number(mstId) >= 1500
    for (const row of rows ?? []) {
      const ja = sourceJaOf(row)
      const norm = normalizeVoiceLine(ja)
      if (norm) (isAbyss ? abyssJaSet : shipJaSet).add(norm)
      if (row?.key) {
        const list = rowsByPack['kcwiki-voice'].get(row.key) ?? []
        list.push(row)
        rowsByPack['kcwiki-voice'].set(row.key, list)
      }
    }
  }

  const kcwikiSeasonal = readOptionalPack('kcwiki-seasonal-voice')?.data ?? {}
  for (const rows of Object.values(kcwikiSeasonal.ships ?? {})) {
    for (const row of rows ?? []) {
      const ja = sourceJaOf(row)
      const norm = normalizeVoiceLine(ja)
      if (norm) shipJaSet.add(norm)
      if (row?.key) {
        const list = rowsByPack['kcwiki-seasonal-voice'].get(row.key) ?? []
        list.push(row)
        rowsByPack['kcwiki-seasonal-voice'].set(row.key, list)
      }
    }
  }
  for (const skit of Object.values(kcwikiSeasonal.skits ?? {})) {
    const norm = normalizeVoiceLine(skit?.ja)
    if (norm) shipJaSet.add(norm)
  }

  const subtitleJa = readOptionalPack('subtitle-ja')?.data ?? {}
  for (const [mstId, table] of Object.entries(subtitleJa)) {
    for (const [slot, line] of Object.entries(table ?? {})) {
      const norm = normalizeVoiceLine(line)
      if (norm) shipJaSet.add(norm)
      rowsByPack.subtitle.set(`${mstId}:${slot}`, [{ key: `${mstId}:${slot}`, ja: `${line ?? ''}`, zh: '' }])
    }
  }

  const subtitleNpc = readOptionalPack('subtitle-npc')?.data ?? {}
  for (const entry of Object.values(subtitleNpc)) {
    if (typeof entry === 'string') {
      const norm = normalizeVoiceLine(entry)
      if (norm) shipJaSet.add(norm)
    } else if (entry && typeof entry === 'object') {
      // 条目是单个 {zh,jp,en,name} 或它的数组；只取日文栏，zh / en / name 不算上游日文
      for (const item of Array.isArray(entry) ? entry : [entry]) {
        const norm = normalizeVoiceLine(typeof item === 'string' ? item : (item?.ja ?? item?.jp))
        if (norm) shipJaSet.add(norm)
      }
    }
  }

  const subtitleEnemies = readOptionalPack('subtitle-enemies')?.data ?? {}
  for (const entry of Object.values(subtitleEnemies)) {
    const norm = normalizeVoiceLine(entry?.ja ?? entry?.jp)
    if (norm) abyssJaSet.add(norm)
  }

  // 上游自己的日文集合，不含下面的 kuma 自译包：kuma-voice 同句回填只认上游真出现的句子
  const upstreamShipJaSet = new Set(shipJaSet)

  const kumaVoice = readOptionalPack('kuma-voice')?.data?.ships ?? {}
  for (const rows of Object.values(kumaVoice)) {
    for (const row of rows ?? []) {
      const norm = normalizeVoiceLine(row?.ja)
      if (norm) shipJaSet.add(norm)
    }
  }

  const kumaAbyss = readOptionalPack('kuma-abyss-voice')?.data?.ships ?? {}
  for (const rows of Object.values(kumaAbyss)) {
    for (const row of rows ?? []) {
      const norm = normalizeVoiceLine(row?.ja)
      if (norm) abyssJaSet.add(norm)
    }
  }

  return { shipJaSet, upstreamShipJaSet, abyssJaSet, rowsByPack, kumaVoice }
}

const files = listJsonFiles(shardRoot)
if (files.length === 0) {
  throw new Error(`找不到任何译文分片文件：${path.relative(root, shardRoot)}`)
}

const { shipJaSet, upstreamShipJaSet, abyssJaSet, rowsByPack, kumaVoice } = buildUpstreamIndexes()

const byJa = {}
const byJaOrigin = new Map()
const abyssByJa = {}
const abyssByJaOrigin = new Map()
const scoped = {
  'kcwiki-voice': {},
  'kcwiki-seasonal-voice': {},
  subtitle: {},
}
const scopedOrigin = new Map()

const errors = []
const warnings = []
const categoryCounts = new Map()

const checkTextQuality = (loc, rawZh, normalizedZh) => {
  if (!normalizedZh) {
    errors.push(`[空译文] ${loc}`)
    return
  }
  if (!CJK_RE.test(normalizedZh)) {
    errors.push(`[无 CJK 字符] ${loc}: ${normalizedZh}`)
  }
  if (RUBY_TEMPLATE_RE.test(normalizedZh)) {
    errors.push(`[模板残留] ${loc}: ${normalizedZh}`)
  }
  if (checkOnly && (!isVoiceTextNormalized(rawZh) || rawZh.endsWith('。'))) {
    errors.push(`[标点未归一] ${loc}: ${rawZh}`)
  }
  if (FOREIGN_GLOSS_RE.test(normalizedZh)) {
    warnings.push(`[外语括号注告警] ${loc}: ${normalizedZh}`)
  }
}

for (const file of files) {
  const rel = path.relative(shardRoot, file).replace(/\\/g, '/')
  const doc = JSON.parse(readFileSync(file, 'utf8'))
  const category = doc?.meta?.category || (rel.startsWith('abyss/') ? 'abyss' : 'regular')

  if (doc?.scoped && typeof doc.scoped === 'object') {
    for (const [pack, items] of Object.entries(doc.scoped)) {
      if (!SCOPED_PACKS.includes(pack)) {
        errors.push(`[非法 scoped 包名] ${rel}: ${pack}`)
        continue
      }
      const list = Array.isArray(items)
        ? items
        : Object.entries(items ?? {}).map(([key, value]) => ({ key, ...value }))
      for (const item of list) {
        const key = `${item?.key ?? ''}`.trim()
        const rawJa = `${item?.ja ?? ''}`
        const rawZh = `${item?.zh ?? ''}`
        const zh = normalizeVoiceText(rawZh)
        const loc = `${rel}::scoped.${pack}.${key || '(空key)'}`
        if (!key) {
          errors.push(`[空 scoped key] ${loc}`)
          continue
        }
        checkTextQuality(loc, rawZh, zh)

        const scopedKey = `${pack}::${key}`
        if (scopedOrigin.has(scopedKey)) {
          errors.push(`[scoped 重复 key] ${scopedKey}（${scopedOrigin.get(scopedKey)} 与 ${rel}）`)
          continue
        }
        scopedOrigin.set(scopedKey, rel)

        const upstreamRows = rowsByPack[pack].get(key) ?? []
        if (upstreamRows.length === 0) {
          errors.push(`[scoped 孤儿 key] ${loc} 在上游 ${pack} 中不存在`)
        } else if (rawJa.trim() !== '') {
          const expected = normalizeVoiceLine(rawJa)
          const matched = upstreamRows.some((row) => normalizeVoiceLine(sourceJaOf(row)) === expected)
          if (!matched) {
            errors.push(
              `[scoped 上游 ja 漂移] ${loc}: 期望=${rawJa} / 上游=${sourceJaOf(upstreamRows[0])}`,
            )
          }
        }

        scoped[pack][key] = {
          ja: rawJa,
          zh,
          ...(item?.draft === true ? { draft: true } : {}),
        }
        categoryCounts.set('scoped', (categoryCounts.get('scoped') ?? 0) + 1)
      }
    }
  }

  if (Array.isArray(doc?.entries)) {
    const isAbyss = category === 'abyss'
    const targetMap = isAbyss ? abyssByJa : byJa
    const originMap = isAbyss ? abyssByJaOrigin : byJaOrigin
    const upstreamJaSet = isAbyss ? abyssJaSet : shipJaSet

    for (const [index, item] of doc.entries.entries()) {
      const rawJa = `${item?.ja ?? ''}`
      const normJa = normalizeVoiceLine(rawJa)
      const rawZh = `${item?.zh ?? ''}`
      const zh = normalizeVoiceText(rawZh)
      const loc = `${rel}[${index}]${item?.key ? `(${item.key})` : ''}`

      if (!normJa) {
        errors.push(`[空 ja] ${loc}`)
        continue
      }
      checkTextQuality(loc, rawZh, zh)

      if (originMap.has(normJa)) {
        const prev = originMap.get(normJa)
        const conflictKind = targetMap[normJa] === zh ? '跨片重复 ja' : '跨片冲突 ja（译文不一致）'
        errors.push(`[${conflictKind}] ${loc} 与 ${prev.loc}：ja=${rawJa}`)
        continue
      }

      if (!upstreamJaSet.has(normJa)) {
        errors.push(`[孤儿 ja] ${loc} 在任何随包上游中均找不到匹配日文：${rawJa}`)
      }

      originMap.set(normJa, { loc, ja: rawJa })
      targetMap[normJa] = zh
      categoryCounts.set(category, (categoryCounts.get(category) ?? 0) + 1)
    }
  }
}

// kuma-voice.json 自译过的句子：上游别的形态、季节、字幕用到同一句日文，分片没写、scoped 也没锚定的，直接取 kuma-voice 的译文。
// 编包时现取，不另存副本——副本（曾经的 regular/kuma-voice-shared.json）一改岔，同一句日文就会在
// 高改形态上显示新译、在低改形态和季节、字幕上显示旧译，而且 byJa 优先级更高，旧译会一直压着
const kumaZhByJa = new Map()
for (const rows of Object.values(kumaVoice)) {
  for (const row of rows ?? []) {
    const normJa = normalizeVoiceLine(row?.ja)
    if (!normJa) continue
    const rawZh = `${row?.zh ?? ''}`
    const zh = normalizeVoiceText(rawZh)
    const seen = kumaZhByJa.get(normJa)
    if (!seen) kumaZhByJa.set(normJa, { key: `${row?.key ?? ''}`, ja: `${row?.ja ?? ''}`, rawZh, zh, conflictKeys: [] })
    else if (seen.zh !== zh) seen.conflictKeys.push(`${row?.key ?? ''}`)
  }
}
// kuma-voice 内部同句异译只在这句要进 byJa、或要拿来跟分片对照时才报：上游没有的句子不经 byJa 外流，
// 各形态显示各自那一行，不会分岔。每句日文最多经过这里一次（下面两个循环的句子互不重叠）
const kumaOf = (normJa) => {
  const kuma = kumaZhByJa.get(normJa)
  if (kuma?.conflictKeys.length) {
    errors.push(`[kuma-voice 同句异译] ${[kuma.key, ...kuma.conflictKeys].join(' / ')}：ja=${kuma.ja}`)
  }
  return kuma
}
// 分片里与 kuma-voice 同句的，译文必须一致：两边各译一版，同一句在不同形态上就是两种说法
for (const [normJa, zh] of Object.entries(byJa)) {
  const kuma = kumaZhByJa.has(normJa) ? kumaOf(normJa) : null
  if (kuma && kuma.zh !== zh) {
    errors.push(`[与 kuma-voice 同句异译] ${byJaOrigin.get(normJa)?.loc} 与 kuma-voice ${kuma.key}：ja=${kuma.ja}`)
  }
}
const scopedJa = new Set()
for (const bucket of Object.values(scoped)) {
  for (const entry of Object.values(bucket)) {
    const normJa = normalizeVoiceLine(entry?.ja)
    if (normJa) scopedJa.add(normJa)
  }
}
let kumaSharedCount = 0
for (const normJa of kumaZhByJa.keys()) {
  if (!upstreamShipJaSet.has(normJa) || Object.hasOwn(byJa, normJa) || scopedJa.has(normJa)) continue
  const kuma = kumaOf(normJa)
  const loc = `kuma-voice(${kuma.key})`
  checkTextQuality(loc, kuma.rawZh, kuma.zh)
  byJaOrigin.set(normJa, { loc, ja: kuma.ja })
  byJa[normJa] = kuma.zh
  kumaSharedCount += 1
}

const byJaCount = Object.keys(byJa).length
const abyssByJaCount = Object.keys(abyssByJa).length
const scopedCounts = Object.fromEntries(
  SCOPED_PACKS.map((pack) => [pack, Object.keys(scoped[pack]).length]),
)
const scopedTotal = Object.values(scopedCounts).reduce((sum, n) => sum + n, 0)
const totalCount = byJaCount + abyssByJaCount + scopedTotal

const summaryLine =
  `分片 ${files.length} 个｜byJa ${byJaCount} 条（含 kuma-voice 同句 ${kumaSharedCount} 条）｜scoped ${scopedTotal} 条` +
  `（regular=${scopedCounts['kcwiki-voice']}, seasonal=${scopedCounts['kcwiki-seasonal-voice']}, subtitle=${scopedCounts.subtitle}）` +
  `｜abyssByJa ${abyssByJaCount} 条｜总计 ${totalCount} 条`

if (warnings.length > 0) {
  console.warn(`[voice-overlay] 告警 ${warnings.length} 条：`)
  for (const w of warnings.slice(0, 20)) console.warn(`  - ${w}`)
  if (warnings.length > 20) console.warn(`  ... 其余 ${warnings.length - 20} 条已省略`)
}

if (errors.length > 0) {
  console.error(`[voice-overlay] 校验失败（${errors.length} 项错误）：`)
  for (const err of errors.slice(0, 30)) console.error(`  ✗ ${err}`)
  if (errors.length > 30) console.error(`  ... 其余 ${errors.length - 30} 项已省略`)
  process.exit(1)
}

if (checkOnly) {
  console.log(`[voice-overlay] --check 通过：${summaryLine}（告警 ${warnings.length} 条）`)
  process.exit(0)
}

const pack = {
  meta: {
    id: 'kuma-voice-zh',
    name: '台词第一方译文层（kuma 自行翻译）',
    version: '2026.12.07',
    source: 'kuma 第一方译文；日文底本为随包上游台词的原文列',
    fetchedAt: '2026-12-07T00:00:00.000Z',
    upstreamUpdatedAt: null,
    license: 'kuma 自行整理（第一方译文）',
    note: '第一方中文台词译文，已接管条目优先于上游译文，未接管条目自动回退上游',
    maintainerNote: [
      '2026-09-04 初版为缺译自补层；2026-12-07 升级为 schemaVersion=2 第一方优先译文层：已接管条目（scoped / byJa / abyssByJa）优先于上游中文译文，未接管条目无缝回退上游，支持分批持续接管全库台词',
      '源码按舰娘族/季节/深海/NPC/scoped 分片维护于 scripts/voice-zh/**/*.json，由 npm run lodes:voice-overlay 零网络编译为单一随包产物；node scripts/build-voice-overlay.mjs --check 校验跨片重复冲突、上游 ja 漂移、孤儿条目、标点体例与外语括注告警',
      'kuma-voice.json 自译过、上游别的形态 / 季节 / 字幕有同句而分片未写的句子，编包时直接取 kuma-voice 的译文，不另存副本；分片与 kuma-voice 同句的必须同译，kuma-voice 自己同句异译也报错',
      '深海译文独立存放于 abyssByJa，绝不混入舰娘同句索引；scoped 按 kcwiki-voice / kcwiki-seasonal-voice / subtitle 三分桶消除跨包 key 碰撞，仅承载跨族同句异译与上游空 ja / 错栏锚定行（如樫 993 的 593-DockMedDmg）',
    ],
  },
  data: {
    schemaVersion: 2,
    compiledAt: '2026-12-07',
    byJa,
    scoped,
    abyssByJa,
  },
}

writeFileSync(outFile, `${JSON.stringify(pack, null, 2)}\n`, 'utf8')
console.log(`已写出 ${path.relative(root, outFile)}（v2）：${summaryLine}`)
