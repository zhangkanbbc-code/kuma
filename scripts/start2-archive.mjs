// 官方更新追踪：拿历代主数据（api_start2）前后两版对比，看一次更新改了什么。维护者侧，不随包。
//
//   node scripts/start2-archive.mjs list [--limit=20]              最近几版的日期
//   node scripts/start2-archive.mjs diff                           存档最新一版 vs 前一版
//   node scripts/start2-archive.mjs diff --to=local                本机快照 vs 存档最新一版
//   node scripts/start2-archive.mjs diff --from=2026-11-24 --to=2026-12-18 [--all]
//   node scripts/start2-archive.mjs event-bgm --area=61            取一期往期活动的配曲
//
// 历代主数据来自 https://github.com/Tibowl/api_start2 （2014-06 起，每次更新后存一版）。
// ⚠️ 它不能替代本机快照：比登录游戏慢（2026-12-23 那版的圣诞礼物箱说明还是去年的），中间也有空档
//（2026-07-18 到 09-16 之间没有存）。查「现在是什么」用 --to=local，查「哪天变的」才用它。
// 仓库没有声明许可证：只摘事实，取回来的文件缓存在系统临时目录，不进仓库、不随包。
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { diffStart2, eventBgmRows, formatStart2Diff } from './lib/start2-diff.mjs'
import { start2Candidates } from './lib/start2.mjs'

const REPO = 'Tibowl/api_start2'
const HEADERS = { 'User-Agent': 'kuma-lodes' }
const CACHE = path.join(os.tmpdir(), 'kuma-start2-archive')
const PARALLEL = 6

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const [command = 'help', ...rest] = process.argv.slice(2)
const KNOWN_OPTIONS = { list: ['limit'], diff: ['from', 'to', 'all'], 'event-bgm': ['area'] }
const options = Object.fromEntries(rest.map((arg) => {
  const [, key, value] = /^--([\w-]+)(?:=(.*))?$/.exec(arg) ?? []
  // 拼错的参数要当场说，不然会静默按默认的两版去比
  if (!key || !KNOWN_OPTIONS[command]?.includes(key)) throw new Error(`${command} 不认识参数 ${arg}`)
  return [key, value ?? true]
}))

const getText = async (url) => {
  const response = await fetch(url, { headers: HEADERS })
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`)
  return response.text()
}

/** 提交列表，新的在前。日期取提交说明里的那个（作者补交旧版本时，提交日期不是游戏更新日期） */
const listVersions = async () => {
  const out = []
  for (let page = 1; ; page++) {
    const rows = JSON.parse(await getText(`https://api.github.com/repos/${REPO}/commits?per_page=100&page=${page}`))
    for (const row of rows) {
      const date = /^Update (\d{4}-\d{2}-\d{2})/.exec(row.commit.message)?.[1]
      if (date) out.push({ sha: row.sha, date })
    }
    if (rows.length < 100) return out
  }
}

/** 某一版里的一个文件；提交内容不会变，取过一次就留在缓存里 */
const loadFile = async (version, file) => {
  const cached = path.join(CACHE, `${version.sha}-${path.basename(file)}`)
  if (existsSync(cached)) return JSON.parse(readFileSync(cached, 'utf8'))
  const text = await getText(`https://raw.githubusercontent.com/${REPO}/${version.sha}/${file}`)
  const parsed = JSON.parse(text)
  mkdirSync(CACHE, { recursive: true })
  writeFileSync(cached, text)
  return parsed
}

const loadArchived = async (version) => {
  const raw = await loadFile(version, 'start2.json')
  return { label: `存档 ${version.date}（${version.sha.slice(0, 8)}）`, data: raw.api_data ?? raw }
}

const loadLocal = () => {
  const file = start2Candidates(root).find((candidate) => existsSync(candidate))
  if (!file) throw new Error('本机没有主数据快照：跑一次 kuma 并登录游戏后才有')
  const raw = JSON.parse(readFileSync(file, 'utf8'))
  const body = raw.body ?? raw
  const when = raw.ts ? new Date(raw.ts).toLocaleString('zh-CN', { hour12: false }) : path.basename(file)
  return { label: `本机快照（${when}）`, data: body.api_data ?? body }
}

/** 日期取当天最后一版；也认提交号开头几位 */
const pick = (versions, wanted) => {
  const found = versions.find((version) => version.date === wanted || (/^[0-9a-f]{7,40}$/.test(wanted) && version.sha.startsWith(wanted)))
  if (!found) throw new Error(`存档里没有 ${wanted} 这一版，用 list 看有哪些`)
  return found
}

if (command === 'list') {
  const limit = Number(options.limit ?? 20)
  const versions = await listVersions()
  for (const { sha, date } of versions.slice(0, limit)) console.log(`${date}  ${sha.slice(0, 8)}`)
  console.log(`共 ${versions.length} 版，最早 ${versions.at(-1)?.date}`)
} else if (command === 'diff') {
  const versions = await listVersions()
  const toLocal = options.to === 'local'
  const toVersion = toLocal ? null : options.to ? pick(versions, options.to) : versions[0]
  const fromVersion = options.from ? pick(versions, options.from) : toLocal ? versions[0] : versions[versions.indexOf(toVersion) + 1]
  if (!fromVersion) throw new Error('这已经是存档里最早的一版，没有更早的可比')
  const [from, to] = await Promise.all([loadArchived(fromVersion), toLocal ? loadLocal() : loadArchived(toVersion)])
  console.log(`${from.label} → ${to.label}\n`)
  console.log(formatStart2Diff(diffStart2(from.data, to.data), to.data, { all: options.all === true }))
} else if (command === 'event-bgm') {
  const area = Number(options.area)
  if (!(area > 7)) throw new Error('要写 --area=<活动区号>，例如 --area=61')
  const versions = (await listVersions()).reverse()
  const loaded = []
  for (let i = 0; i < versions.length; i += PARALLEL) {
    loaded.push(...await Promise.all(versions.slice(i, i + PARALLEL).map(async (version) => ({
      date: version.date,
      // 取不到就整个失败：缺了后面几版会把占位行当成真的，缺了前面几版会漏掉占位行的提示
      mapbgm: await loadFile(version, 'parsed/api_mst_mapbgm.json'),
    }))))
  }
  const result = eventBgmRows(loaded, area)
  if (!result) throw new Error(`存档里没有 ${area} 区`)
  console.log(`${area} 区，取自 ${result.capturedAt}\n`)
  for (const { id, cells, history, fresh } of result.maps) {
    console.log(`    [${id % 10}, ${cells.join(', ')}],${fresh.length ? '' : '  ← 没有新曲号，可能是占位行，要另找来源核'}`)
    for (const { date, from } of history) console.log(`      ${date} 起换成上面这行，此前是 ${from.join('/')}`)
  }
} else {
  console.log('用法：list | diff [--from=日期] [--to=日期|local] [--all] | event-bgm --area=区号')
  if (command !== 'help') process.exitCode = 1
}
