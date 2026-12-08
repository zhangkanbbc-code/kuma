// 台词中文译文的**标点体例归一**，就地改写入仓的自译包、译文分片源码与随包季节包。
//
//   node scripts/voice-normalize-packs.mjs          # 改写
//   node scripts/voice-normalize-packs.mjs --check  # 只检查，不合体例就非零退出
//
// 体例两条（判据与理由在 src/shared/voice-text.ts 的文件头）：
//   ① 行尾句号一律不写；② `……。` 是病句，任何位置都修。
//
// ---- 为什么要有这个脚本，而不是一次 sed 了事 ----
// 一次 sed 只治当下这些行。自译包与译文分片源码（scripts/voice-zh/）都由人维护，
// 季节台词包会被 `lodes:fetch` 整份重抓——三边都会有新行进来，而新行是人写/机器抓的，
// 不会自己记得这条体例。所以规则做成一个函数：
//   · 落盘前跑（季节包的抓取器在 buildSeasonalVoicePack 里、译文层在 build-voice-overlay 里都调了它）；
//   · 手工改完包或分片跑这个脚本；
//   · 护栏跑 `--check` 同一条路——三处共用一份判据，不会漂。
//
// kcwiki-voice 与 subtitle-zh **不在这里改**：它们是上游转写包，用户会整份重抓，
// 改文件等于把改动冲掉。那两层在**显示期**过同一个函数（renderer/modules/ji.ts）。

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { normalizeVoiceText } from '../src/shared/voice-text.ts'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const lodeDir = path.join(root, 'assets', 'lodes')
const voiceZhDir = path.join(root, 'scripts', 'voice-zh')
const check = process.argv.includes('--check')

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

/** 把 `pack.data` 里所有中文译文过一遍归一，返回改动条数。 */
const normalizePack = (id, walk, indent = 1) => {
  const file = path.join(lodeDir, `${id}.json`)
  let pack
  try {
    pack = JSON.parse(readFileSync(file, 'utf8'))
  } catch (error) {
    if (error?.code === 'ENOENT') return { id, missing: true, changed: 0 }
    throw error
  }
  let changed = 0
  const offenders = []
  walk(pack.data, (container, field) => {
    const before = `${container[field] ?? ''}`
    if (!before) return
    const after = normalizeVoiceText(before)
    if (after === before) return
    changed += 1
    if (offenders.length < 5) offenders.push(`${before.slice(-28)}  →  ${after.slice(-28)}`)
    container[field] = after
  })
  if (changed && !check) writeFileSync(file, `${JSON.stringify(pack, null, indent)}\n`, 'utf8')
  return { id, changed, offenders }
}

/** 遍历 scripts/voice-zh/ 下全部分片 JSON 源码，检查或就地归一全部译文。 */
const normalizeVoiceZhShards = () => {
  const files = listJsonFiles(voiceZhDir)
  if (!files.length) return { id: 'scripts/voice-zh', missing: true, changed: 0 }
  let changed = 0
  const offenders = []
  for (const file of files) {
    const doc = JSON.parse(readFileSync(file, 'utf8'))
    let fileChanged = 0
    const visit = (container, field) => {
      const before = `${container[field] ?? ''}`
      if (!before) return
      const after = normalizeVoiceText(before)
      if (after === before) return
      fileChanged += 1
      changed += 1
      if (offenders.length < 5) {
        const rel = path.relative(voiceZhDir, file).replace(/\\/g, '/')
        offenders.push(`${rel}: ${before.slice(-24)}  →  ${after.slice(-24)}`)
      }
      container[field] = after
    }
    for (const row of doc?.entries ?? []) visit(row, 'zh')
    for (const bucket of Object.values(doc?.scoped ?? {})) {
      if (Array.isArray(bucket)) {
        for (const row of bucket) visit(row, 'zh')
      } else if (bucket && typeof bucket === 'object') {
        for (const row of Object.values(bucket)) visit(row, 'zh')
      }
    }
    if (fileChanged && !check) writeFileSync(file, `${JSON.stringify(doc, null, 2)}\n`, 'utf8')
  }
  return { id: `scripts/voice-zh（${files.length} 片）`, changed, offenders }
}

const results = [
  normalizePack('kuma-voice', (data, visit) => {
    for (const rows of Object.values(data?.ships ?? {})) for (const row of rows) visit(row, 'zh')
  }),
  normalizePack('kuma-abyss-voice', (data, visit) => {
    for (const rows of Object.values(data?.ships ?? {})) for (const row of rows) visit(row, 'zh')
  }),
  normalizePack(
    'kuma-voice-zh',
    (data, visit) => {
      // 兼容 v1 entries 与 v1 byJa 数组
      for (const row of Object.values(data?.entries ?? {})) visit(row, 'zh')
      if (Array.isArray(data?.byJa)) {
        for (const row of data.byJa) visit(row, 'zh')
      } else if (data?.byJa && typeof data.byJa === 'object') {
        for (const key of Object.keys(data.byJa)) visit(data.byJa, key)
      }
      // v2 scoped 三分桶
      for (const bucket of Object.values(data?.scoped ?? {})) {
        for (const row of Object.values(bucket ?? {})) visit(row, 'zh')
      }
      // v2 abyssByJa 深海表
      if (data?.abyssByJa && typeof data.abyssByJa === 'object') {
        for (const key of Object.keys(data.abyssByJa)) visit(data.abyssByJa, key)
      }
    },
    2,
  ),
  normalizeVoiceZhShards(),
  normalizePack('kcwiki-seasonal-voice', (data, visit) => {
    for (const rows of Object.values(data?.ships ?? {})) for (const row of rows) visit(row, 'zh')
    for (const skit of Object.values(data?.skits ?? {})) visit(skit, 'zh')
  }),
]

let bad = 0
for (const result of results) {
  if (result.missing) {
    console.log(`[标点] ${result.id}：本机没有这个包，跳过`)
    continue
  }
  if (!result.changed) {
    console.log(`[标点] ${result.id}：已合体例`)
    continue
  }
  bad += result.changed
  console.log(`[标点] ${result.id}：${check ? '不合体例' : '已改写'} ${result.changed} 行`)
  for (const line of result.offenders) console.log(`         ${line}`)
}
if (check && bad) {
  console.error(
    `\n[标点] 共 ${bad} 行不合体例。跑 \`node scripts/voice-normalize-packs.mjs\` 就地改写。`,
  )
  process.exit(1)
}
