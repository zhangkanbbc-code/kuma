import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import voiceLineage from '../dist/shared/voice-lineage.js'
import voiceText from '../dist/shared/voice-text.js'

const { normalizeVoiceLine } = voiceLineage
const { isVoiceTextNormalized, normalizeVoiceText } = voiceText

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const SHARD_ROOT = path.join(ROOT, 'scripts', 'voice-zh')
const LODE_ROOT = new URL('../assets/lodes/', import.meta.url)
const readLode = (id) => JSON.parse(fs.readFileSync(new URL(`${id}.json`, LODE_ROOT), 'utf8'))

const overlayPack = readLode('kuma-voice-zh')
const overlay = overlayPack.data
const regular = readLode('kcwiki-voice').data
const seasonalData = readLode('kcwiki-seasonal-voice').data
const seasonal = seasonalData.ships
const seasonalSkits = seasonalData.skits
const subtitleJa = readLode('subtitle-ja').data
const subtitleEnemies = readLode('subtitle-enemies').data
const subtitleNpc = readLode('subtitle-npc').data
const kumaVoice = readLode('kuma-voice').data.ships

// kcwiki 偶有把日文原文误填进 zh、ja 留空的行（与生成器、运行时同一判据）
const sourceJaOf = (row) =>
  `${row?.ja ?? ''}`.trim() === '' && (`${row?.zh ?? ''}`.match(/[ぁ-ゖァ-ヺ]/g)?.length ?? 0) >= 2
    ? row.zh
    : row?.ja

const listJsonFiles = (dir) => {
  const files = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) files.push(...listJsonFiles(full))
    else if (entry.isFile() && entry.name.endsWith('.json')) files.push(full)
  }
  return files.sort()
}

const collectShards = () => {
  const byJa = new Map()
  const abyssByJa = new Map()
  const scoped = {
    'kcwiki-voice': new Map(),
    'kcwiki-seasonal-voice': new Map(),
    subtitle: new Map(),
  }
  const conflicts = []
  const files = listJsonFiles(SHARD_ROOT)

  for (const file of files) {
    const rel = path.relative(ROOT, file).replace(/\\/g, '/')
    const doc = JSON.parse(fs.readFileSync(file, 'utf8'))
    const category = doc?.meta?.category ?? ''

    if (Array.isArray(doc.entries)) {
      const target = category === 'abyss' ? abyssByJa : byJa
      for (const [idx, entry] of doc.entries.entries()) {
        const key = normalizeVoiceLine(entry?.ja)
        const zh = normalizeVoiceText(entry?.zh ?? '')
        if (!key || !zh) {
          conflicts.push(`${rel}#entries[${idx}] 缺少有效 ja/zh`)
          continue
        }
        if (target.has(key)) {
          conflicts.push(`跨片重复 ja (${rel}): ${key.slice(0, 32)}`)
          continue
        }
        target.set(key, zh)
      }
    }

    if (doc.scoped && typeof doc.scoped === 'object') {
      for (const [pack, list] of Object.entries(doc.scoped)) {
        const bucket = scoped[pack]
        assert.ok(bucket, `${rel} 含未知 scoped 分桶：${pack}`)
        for (const [idx, entry] of (list ?? []).entries()) {
          const key = `${entry?.key ?? ''}`.trim()
          const ja = `${entry?.ja ?? ''}`
          const zh = normalizeVoiceText(entry?.zh ?? '')
          if (!key || !zh) {
            conflicts.push(`${rel}#scoped.${pack}[${idx}] 缺少有效 key/zh`)
            continue
          }
          if (bucket.has(key)) {
            conflicts.push(`scoped 重复 key (${rel}): ${pack}/${key}`)
            continue
          }
          const compiled = { ja, zh }
          if (entry.draft === true) compiled.draft = true
          bucket.set(key, compiled)
        }
      }
    }
  }

  return { files, byJa, abyssByJa, scoped, conflicts }
}

const upstreamRowsByPack = {
  'kcwiki-voice': new Map(),
  'kcwiki-seasonal-voice': new Map(),
}
for (const [pack, groups] of Object.entries({
  'kcwiki-voice': regular,
  'kcwiki-seasonal-voice': seasonal,
})) {
  for (const rows of Object.values(groups ?? {})) {
    for (const row of rows ?? []) {
      if (row?.key && !upstreamRowsByPack[pack].has(row.key)) {
        upstreamRowsByPack[pack].set(row.key, row)
      }
    }
  }
}

const shipUpstreamJaSet = new Set()
const abyssUpstreamJaSet = new Set()

for (const [group, rows] of Object.entries(regular ?? {})) {
  const target = Number(group) >= 1_500 ? abyssUpstreamJaSet : shipUpstreamJaSet
  for (const row of rows ?? []) {
    const key = normalizeVoiceLine(sourceJaOf(row))
    if (key) target.add(key)
  }
}
for (const rows of Object.values(seasonal ?? {})) {
  for (const row of rows ?? []) {
    const key = normalizeVoiceLine(sourceJaOf(row))
    if (key) shipUpstreamJaSet.add(key)
  }
}
for (const skit of Object.values(seasonalSkits ?? {})) {
  const key = normalizeVoiceLine(skit?.ja)
  if (key) shipUpstreamJaSet.add(key)
}
for (const table of Object.values(subtitleJa ?? {})) {
  if (!table || typeof table !== 'object') continue
  for (const line of Object.values(table)) {
    const key = normalizeVoiceLine(line)
    if (key) shipUpstreamJaSet.add(key)
  }
}
for (const raw of Object.values(subtitleNpc ?? {})) {
  for (const entry of Array.isArray(raw) ? raw : [raw]) {
    const key = normalizeVoiceLine(entry?.jp)
    if (key) shipUpstreamJaSet.add(key)
  }
}
for (const raw of Object.values(subtitleEnemies ?? {})) {
  for (const entry of Array.isArray(raw) ? raw : [raw]) {
    const key = normalizeVoiceLine(entry?.jp)
    if (key) abyssUpstreamJaSet.add(key)
  }
}

// kuma-voice.json 自译过的句子，上游别的形态、季节、字幕用到同一句日文时，生成器直接取它的译文补进 byJa，
// 不另存副本（副本一改岔，同一句日文就会在不同形态上显示两种译文）
// 同一句日文可能在好几个形态各有一行（如雾岛改二 212-30 与 694-30），每一行的译文都收
const kumaVoiceZhVariants = new Map()
for (const rows of Object.values(kumaVoice ?? {})) {
  for (const row of rows ?? []) {
    const key = normalizeVoiceLine(row?.ja)
    if (!key) continue
    const variants = kumaVoiceZhVariants.get(key) ?? new Set()
    variants.add(normalizeVoiceText(row?.zh ?? ''))
    kumaVoiceZhVariants.set(key, variants)
  }
}

const FOREIGN_PAREN_NOTE = /[（(][^）)\p{Script=Han}]*[A-Za-zÀ-ÖØ-öø-ÿ]{3,}[^）)\p{Script=Han}]*[）)]/u
const TEMPLATE_RESIDUE = /\{\{\s*ruby(?:-zh)?\b|\{\{[^}]*\}\}/i

const allCompiledZhEntries = () => {
  const items = []
  for (const [key, zh] of Object.entries(overlay.byJa ?? {})) {
    items.push({ where: `byJa.${key.slice(0, 24)}`, zh })
  }
  for (const [key, zh] of Object.entries(overlay.abyssByJa ?? {})) {
    items.push({ where: `abyssByJa.${key.slice(0, 24)}`, zh })
  }
  for (const [pack, bucket] of Object.entries(overlay.scoped ?? {})) {
    for (const [key, entry] of Object.entries(bucket ?? {})) {
      items.push({ where: `scoped.${pack}.${key}`, zh: entry.zh, entry })
    }
  }
  return items
}

test('scripts/voice-zh 分片源零冲突且与编译产物 kuma-voice-zh.json v2 完全一致', () => {
  assert.equal(overlay.schemaVersion, 2)
  assert.equal(fs.existsSync(SHARD_ROOT), true)
  const { files, byJa, abyssByJa, scoped, conflicts } = collectShards()
  assert.ok(files.length > 0, 'scripts/voice-zh 不应为空')
  assert.deepEqual(conflicts, [], `分片源码存在冲突或非法条目：${conflicts.slice(0, 8).join('；')}`)

  // 分片没写、scoped 也没锚定的句子，kuma-voice 自译过且上游有同句的，由生成器现取补进来
  const scopedJa = new Set(
    Object.values(scoped)
      .flatMap((bucket) => [...bucket.values()])
      .map((entry) => normalizeVoiceLine(entry.ja))
      .filter(Boolean),
  )
  const expectedByJa = new Map(byJa)
  for (const [key, variants] of kumaVoiceZhVariants) {
    if (shipUpstreamJaSet.has(key) && !expectedByJa.has(key) && !scopedJa.has(key)) {
      expectedByJa.set(key, [...variants][0])
    }
  }
  assert.deepEqual(
    overlay.byJa,
    Object.fromEntries([...expectedByJa.entries()].sort(([a], [b]) => a.localeCompare(b))),
    'byJa 与分片源 + kuma-voice 同句不一致，请跑 npm run lodes:voice-overlay 重编',
  )
  assert.deepEqual(
    overlay.abyssByJa ?? {},
    Object.fromEntries([...abyssByJa.entries()].sort(([a], [b]) => a.localeCompare(b))),
  )
  for (const pack of ['kcwiki-voice', 'kcwiki-seasonal-voice', 'subtitle']) {
    assert.deepEqual(
      overlay.scoped?.[pack] ?? {},
      Object.fromEntries([...scoped[pack].entries()].sort(([a], [b]) => a.localeCompare(b))),
      `scoped.${pack} 与分片源不一致，请跑 npm run lodes:voice-overlay 重编`,
    )
  }
})

test('byJa 里与 kuma-voice.json 同句的译文必须和 kuma-voice 每一行都一致：自译改了要重编，分片也不许另译一版', () => {
  const mismatched = []
  for (const [key, zh] of Object.entries(overlay.byJa ?? {})) {
    const variants = kumaVoiceZhVariants.get(key)
    if (variants && (variants.size > 1 || !variants.has(zh))) mismatched.push(key.slice(0, 24))
  }
  assert.deepEqual(mismatched, [], `${mismatched.length} 句与 kuma-voice.json 译文不一致（或 kuma-voice 自己同句异译）`)
})

test('kuma-voice-zh v2 零孤儿、零上游日文漂移', () => {
  const orphanByJa = Object.keys(overlay.byJa ?? {}).filter((key) => !shipUpstreamJaSet.has(key))
  const orphanAbyss = Object.keys(overlay.abyssByJa ?? {}).filter(
    (key) => !abyssUpstreamJaSet.has(key),
  )
  const missingScoped = []
  const driftedScoped = []

  for (const [pack, bucket] of Object.entries(overlay.scoped ?? {})) {
    for (const [key, entry] of Object.entries(bucket ?? {})) {
      if (pack === 'subtitle') {
        const [mstId, slot] = key.split(':')
        const upstreamJa = subtitleJa?.[mstId]?.[slot]
        if (upstreamJa === undefined) {
          missingScoped.push(`${pack}/${key}`)
          continue
        }
        if (entry.ja && normalizeVoiceLine(upstreamJa) !== normalizeVoiceLine(entry.ja)) {
          driftedScoped.push(`${pack}/${key}`)
        }
        continue
      }
      const row = upstreamRowsByPack[pack]?.get(key)
      if (!row) {
        missingScoped.push(`${pack}/${key}`)
        continue
      }
      const misplacedJapaneseSource =
        `${row.ja ?? ''}`.trim() === '' &&
        (`${row.zh ?? ''}`.match(/[ぁ-ゖァ-ヺ]/g)?.length ?? 0) >= 2
      const upstreamJa = misplacedJapaneseSource ? row.zh : row.ja
      if (entry.ja && normalizeVoiceLine(upstreamJa) !== normalizeVoiceLine(entry.ja)) {
        driftedScoped.push(`${pack}/${key}`)
      }
    }
  }

  assert.deepEqual(orphanByJa, [], `byJa 存在孤儿日文：${orphanByJa.slice(0, 8).join('、')}`)
  assert.deepEqual(orphanAbyss, [], `abyssByJa 存在孤儿日文：${orphanAbyss.slice(0, 8).join('、')}`)
  assert.deepEqual(missingScoped, [], `scoped 存在上游已删 key：${missingScoped.slice(0, 8).join('、')}`)
  assert.deepEqual(driftedScoped, [], `scoped 上游日文原文已漂移：${driftedScoped.slice(0, 8).join('、')}`)
})

test('kuma-voice-zh v2 全条含 CJK、标点 100% 合规、零外语括号注与模板残留', () => {
  const noCjk = []
  const badPunct = []
  const foreignNote = []
  const templateResidue = []

  for (const { where, zh } of allCompiledZhEntries()) {
    if (!/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(zh)) {
      noCjk.push(where)
    }
    if (!isVoiceTextNormalized(zh) || zh.endsWith('。')) {
      badPunct.push(where)
    }
    if (FOREIGN_PAREN_NOTE.test(zh)) {
      foreignNote.push(`${where}: ${zh}`)
    }
    if (TEMPLATE_RESIDUE.test(zh)) {
      templateResidue.push(`${where}: ${zh}`)
    }
  }

  assert.deepEqual(noCjk, [], `译文缺少 CJK：${noCjk.slice(0, 8).join('、')}`)
  assert.deepEqual(badPunct, [], `译文标点不合规：${badPunct.slice(0, 8).join('、')}`)
  assert.deepEqual(foreignNote, [], `译文含外语括号注：${foreignNote.slice(0, 8).join('；')}`)
  assert.deepEqual(templateResidue, [], `译文含模板残留：${templateResidue.slice(0, 8).join('；')}`)
})

test('运行时包不带维护者 note，scoped.draft 只保留布尔 true', () => {
  for (const bucket of Object.values(overlay.scoped ?? {})) {
    for (const entry of Object.values(bucket ?? {})) {
      assert.equal(Object.hasOwn(entry, 'note'), false)
      assert.ok(entry.draft === undefined || entry.draft === true)
    }
  }
})
