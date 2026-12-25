// 资料缺口统计（维护者 2026-12-02：「再去统计一次我们缺失的资料，比如新改型或者新船的数值，任务的统计和要求等」）。
//
// 拿游戏主数据（api_start2 快照）当名册，逐项对随包 / 用户目录里的资料包，列出「游戏里有、我们这边没有」的：
//   舰娘：档案——CV、画师、初期装备（kcwiki-ships，停收的形态由 wikiwiki-ship-profile 补；耐久火力这些主数据自带）、回避 / 对潜 / 索敌（ship-stats）、
//         中文名（kcwiki-localization，查不到退 kcwiki-ships 的中文名，与运行时同口径）、语音台词（字幕、kcwiki 语音、自译包、wikiwiki 底本）、
//         改造的表外素材（kcwiki-ships 改造栏 / remodel-facts；wikiwiki-remodel 只用来提示「重新生成第一方表即可」）
//   装备：中文名；改修配方（equip-improve）、逐星数值（kcwiki 明石工厂）、装备加成（kcwiki 加上第一方补充表 fit-bonus-supplement）各按收到的最大编号之后算缺
//   深海：数值推定（abyssal-stats）、中文名
//   道具、远征、常规海域的掉落与敌编成
//   任务（给了账本副本才查）：见过的任务里，任务库没有的、没有精确要求的、没有追踪器的
// 零网络；主数据快照、资料包、账本副本都只读。账本请传副本（--ledger），别直接指着运行中的 mg.sqlite。
//
// 用法：node scripts/data-gap-audit.mjs [--master <api_start2.json>] [--ledger <mg.sqlite 副本>] [--since <天数，默认 60>] [--out <报告.md>]
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { FIT_BONUS_SUPPLEMENT } from '../src/shared/fit-bonus-supplement.ts'
import { loadLode, masterRawOf } from './lib/quest-engine.mjs'

const args = process.argv.slice(2)
const opt = (name, fallback = null) => {
  const at = args.indexOf(`--${name}`)
  return at >= 0 && args[at + 1] && !args[at + 1].startsWith('--') ? args[at + 1] : fallback
}
const APPDATA = process.env.APPDATA ? path.join(process.env.APPDATA, 'kuma') : null
const masterPath = opt('master', APPDATA ? path.join(APPDATA, 'snapshots', 'kcsapi_api_start2_getData.json') : null)
if (!masterPath || !fs.existsSync(masterPath)) throw new Error('缺少主数据快照：用 --master 指定 api_start2 JSON')
const masterStat = fs.statSync(masterPath)
const master = masterRawOf(JSON.parse(fs.readFileSync(masterPath, 'utf8'))) ?? JSON.parse(fs.readFileSync(masterPath, 'utf8'))
const ledgerPath = opt('ledger')
const sinceDays = Number(opt('since', '60'))
const outPath = opt('out')

const lode = (id) => {
  const pack = loadLode(id)
  return pack ? { data: pack.data ?? pack, meta: pack.meta ?? {}, raw: pack } : { data: {}, meta: {}, raw: null }
}
const fetched = (pack) => (pack.meta.fetchedAt ?? pack.meta.compiledAt ?? pack.data?.compiledAt ?? '').slice(0, 10) || '—'
const maxKey = (obj, pick = (k) => Number(k)) => Math.max(0, ...Object.keys(obj ?? {}).map(pick).filter(Number.isFinite))

const lines = []
const out = (s = '') => lines.push(s)
const list = (items, fmt, cap = 80) => {
  for (const item of items.slice(0, cap)) out(`- ${fmt(item)}`)
  if (items.length > cap) out(`- …另 ${items.length - cap} 条`)
}

// ---- 名册 ----
const ships = (master.api_mst_ship ?? []).filter((s) => s.api_id < 1500 && (s.api_sortno ?? 0) > 0)
const abyss = (master.api_mst_ship ?? []).filter((s) => s.api_id >= 1501)
const equips = (master.api_mst_slotitem ?? []).filter((e) => e.api_id < 1500)
const abyssEquips = (master.api_mst_slotitem ?? []).filter((e) => e.api_id >= 1501)
const items = master.api_mst_useitem ?? []
const missions = master.api_mst_mission ?? []
const maps = master.api_mst_mapinfo ?? []
const shipName = new Map((master.api_mst_ship ?? []).map((s) => [s.api_id, s.api_name]))
const equipName = new Map((master.api_mst_slotitem ?? []).map((e) => [e.api_id, e.api_name]))
const nameOf = (id) => `${shipName.get(id) ?? '?'}（${id}）`

out(`# 资料缺口统计`)
out()
out(`主数据快照：${new Date(masterStat.mtimeMs).toLocaleString('zh-CN', { hour12: false })}　舰娘 ${ships.length} 形态 · 装备 ${equips.length} · 深海舰 ${abyss.length} · 深海装备 ${abyssEquips.length} · 道具 ${items.length} · 远征 ${missions.length} · 海域 ${maps.length}`)
out()

// ---- 舰娘 ----
const kcShips = lode('kcwiki-ships')
const wwProfile = lode('wikiwiki-ship-profile')
const shipStats = lode('ship-stats')
const loc = lode('kcwiki-localization')
const locOf = (kind, id) => loc.data.entities?.[kind]?.[id]
const subZh = lode('subtitle-zh')
const subJa = lode('subtitle-ja')
const kcVoice = lode('kcwiki-voice')
const wwVoice = lode('wikiwiki-voice')
const kumaVoice = lode('kuma-voice')
const wwRemodel = lode('wikiwiki-remodel')
const remodelFacts = lode('remodel-facts')

// kcwiki-ships 按图鉴号存（同一图鉴号下的改造形态各占一条），条目里的 ID 才是舰船编号
const kcShipById = new Map(Object.values(kcShips.data).map((entry) => [entry.ID, entry]))
const shipGaps = []
for (const s of ships) {
  const id = s.api_id
  const miss = []
  if (!kcShipById.get(id) && !wwProfile.data[id]) miss.push('档案')
  const form = shipStats.data.forms?.[id]
  if (!form || form.evasion?.max == null || form.asw?.max == null || form.los?.max == null) miss.push('回避/对潜/索敌')
  // 运行时译名包查不到就退 kcwiki-ships 的中文名（renderer/localization 的补缺，4af5d2cd）
  const l = locOf('ship', id) || kcShipById.get(id)?.['中文名']
  if (!l) miss.push('中文名')
  if (!subZh.data[id] && !subJa.data[id] && !kcVoice.data[id] && !kumaVoice.data.ships?.[id] && !wwVoice.data[id]) miss.push('语音台词')
  if (miss.length) shipGaps.push({ id, miss })
}
// 改造：主数据里每一条「这一形态 → 下一形态」。玩家看到的表外素材（图纸、试制甲板……）来自随包 kcwiki-ships 的「改造」栏
//（等级写 0 的是上游占位，等于不知道），随包第一方素材表 remodel-facts 在上面补初回 / 2 回目分档；
// 两边都没有才算缺。wikiwiki 改造表不随包，只在本机用来重新生成第一方表
// wikiwiki 改造表按目标形态记，但一个目标可能有好几条来路（748→411 与 286→411），提示要按整条边对
const remodelEdgesLocal = new Set(Object.values(wwRemodel.data).map((r) => `${r.fromShipId}→${r.targetShipId}`))
const factEdges = new Set([
  ...Object.keys(remodelFacts.data),
  ...Object.values(remodelFacts.meta.evidence ?? {}).map((e) => e?.edge).filter(Boolean),
].map((k) => k.replace(/\s/g, '')))
const remodelGaps = []
for (const s of ships) {
  const to = Number(s.api_aftershipid)
  if (!(to > 0)) continue
  if (factEdges.has(`${s.api_id}→${to}`)) continue
  if (Number(kcShipById.get(Number(s.api_id))?.改造?.等级) > 0) continue
  remodelGaps.push({ from: s.api_id, to, lv: s.api_afterlv, local: remodelEdgesLocal.has(`${s.api_id}→${to}`) })
}
const newestKnown = Math.max(0, ...kcShipById.keys())
out(`## 舰娘（玩家可得 ${ships.length} 形态）`)
out()
out(`资料包：档案 kcwiki-ships ${fetched(kcShips)}（最大编号 ${newestKnown}）/ wikiwiki 舰页补缺 ${fetched(wwProfile)} · ship-stats ${fetched(shipStats)} · 汉化 ${fetched(loc)} · 语音 subtitle ${fetched(subZh)} / kcwiki-voice ${fetched(kcVoice)} / wikiwiki-voice ${fetched(wwVoice)} · 改造 wikiwiki ${fetched(wwRemodel)} / 第一方 ${fetched(remodelFacts)}`)
out()
const byMiss = (key) => shipGaps.filter((g) => g.miss.includes(key))
for (const key of ['档案', '回避/对潜/索敌', '中文名', '语音台词']) {
  const hit = byMiss(key)
  out(`### 缺${key === '档案' ? '档案（CV、画师、初期装备）' : key}：${hit.length} 形态`)
  list(hit, (g) => `${nameOf(g.id)}${g.id > newestKnown ? ' · 新' : ''}`)
  out()
}
out(`### 改造缺表外素材：${remodelGaps.length} 条（kcwiki 改造栏与第一方素材表都没有，玩家只看得到等级与资源）`)
list(remodelGaps, (r) => `${nameOf(r.from)} → ${nameOf(r.to)}（Lv${r.lv}）${r.local ? ' · 本机 wikiwiki 改造表已有，重新生成第一方表即可' : ''}`)
out()

// ---- 装备 ----
const equipImprove = lode('equip-improve')
const akashi = lode('kcwiki-akashi-improve')
const fitBonus = lode('fit-bonus')
const kcFit = lode('kcwiki-fit-bonus')
// 玩家看到的都是随包的：改修配方（二号舰、星期、消耗）是第一方 equip-improve；逐星数值是 kcwiki 明石工厂；
// 装备加成是 kcwiki 加第一方补充表（EO 那份 fit-bonus 不随包）。各包都只收「有」的装备，编号以内没收的多半是本来就没有，只算编号之后的
const recipeMax = Math.max(0, ...Object.values(equipImprove.data).map((e) => Number(e?.eq_id) || 0))
const improveMax = maxKey(akashi.data.items)
const fitPackMax = maxKey(kcFit.data.equips)
const fitMax = Math.max(fitPackMax, ...FIT_BONUS_SUPPLEMENT.map((entry) => entry.equipId))
const equipNoZh = equips.filter((e) => !locOf('equip', e.api_id))
const equipAfterRecipe = equips.filter((e) => e.api_id > recipeMax)
const equipAfterImprove = equips.filter((e) => e.api_id > improveMax)
const equipAfterFit = equips.filter((e) => e.api_id > fitMax)
out(`## 装备（${equips.length} 件）`)
out()
out(`资料包：改修配方 equip-improve（第一方）${fetched(equipImprove)}（到编号 ${recipeMax}）· 逐星数值 kcwiki ${fetched(akashi)}（到编号 ${improveMax}）· 装备加成 kcwiki ${fetched(kcFit)}（到编号 ${fitPackMax}，补充表接到 ${fitMax}；EO 那份 ${fetched(fitBonus)} 不随包）`)
out()
out(`### 缺中文名：${equipNoZh.length} 件`)
list(equipNoZh, (e) => `${e.api_name}（${e.api_id}）`)
out()
out(`### 改修配方没登记：${equipAfterRecipe.length} 件（编号 ${recipeMax} 之后实装的；二号舰、星期、消耗要等游戏内实测或公告）`)
list(equipAfterRecipe, (e) => `${e.api_name}（${e.api_id}）`)
out()
out(`### 改修逐星数值没有：${equipAfterImprove.length} 件`)
list(equipAfterImprove, (e) => `${e.api_name}（${e.api_id}）`)
out()
out(`### 装备加成没有：${equipAfterFit.length} 件（编号 ${fitMax} 之后实装的）`)
list(equipAfterFit, (e) => `${e.api_name}（${e.api_id}）`)
out()

// ---- 深海 ----
const abyssStats = lode('abyssal-stats')
const abyssNoStats = abyss.filter((s) => !abyssStats.data[s.api_id])
const abyssNoZh = abyss.filter((s) => !locOf('abyssShip', s.api_id))
const abyssEquipNoZh = abyssEquips.filter((e) => !locOf('abyssEquip', e.api_id))
out(`## 深海（舰 ${abyss.length} · 装备 ${abyssEquips.length}）`)
out()
out(`资料包：abyssal-stats ${fetched(abyssStats)}（KC3 推定值，最大编号 ${maxKey(abyssStats.data)}）· 汉化 ${fetched(loc)}`)
out()
out(`### 缺数值推定：${abyssNoStats.length} 艘`)
list(abyssNoStats, (s) => `${s.api_name}${s.api_yomi && s.api_yomi !== '-' ? `（${s.api_yomi}）` : ''}（${s.api_id}）`, 120)
out()
out(`### 缺中文名：舰 ${abyssNoZh.length} 艘 · 装备 ${abyssEquipNoZh.length} 件`)
list(abyssNoZh, (s) => `${s.api_name}（${s.api_id}）`, 40)
list(abyssEquipNoZh, (e) => `${e.api_name}（${e.api_id}）`, 40)
out()

// ---- 道具、远征、海域 ----
const itemFacts = lode('item-facts')
const itemsNoZh = items.filter((i) => i.api_name && i.api_name !== '' && !locOf('item', i.api_id) && i.api_usetype !== 0)
const kcExp = lode('kcwiki-expedition')
const wwExp = lode('wikiwiki-expedition')
// 第一方远征登记表（expedition-facts）只收有编成条件的远征，没收的不算缺；这里只看社区资料两家都没有的
// 两家都按显示编号存：1–46 是数字，月常与后加的是「A1」「B6」这类
const expKey = (m) => (m.api_id >= 100 ? String(m.api_disp_no ?? m.api_id) : String(m.api_id))
const kcExpIds = new Set(missions.filter((m) => kcExp.data[expKey(m)]).map((m) => m.api_id))
const wwExpIds = new Set(missions.filter((m) => wwExp.data[expKey(m)]).map((m) => m.api_id))
const missionGaps = missions.filter((m) => !kcExpIds.has(m.api_id) || !wwExpIds.has(m.api_id))
const drops = lode('map-drops')
const comps = lode('map-enemy-comps')
const normalMaps = maps.filter((m) => m.api_maparea_id <= 7)
const codeOf = (m) => `${m.api_maparea_id}-${m.api_no}`
const mapsNoDrops = normalMaps.filter((m) => !drops.data.maps?.[codeOf(m)])
const mapsNoComps = normalMaps.filter((m) => !comps.data.maps?.[codeOf(m)])
out(`## 道具、远征、常规海域`)
out()
out(`### 道具缺中文名：${itemsNoZh.length} 种（不算没有名字的空号）`)
list(itemsNoZh, (i) => `${i.api_name}（${i.api_id}）`)
out()
out(`### 远征：${missionGaps.length} 条社区资料不全（kcwiki ${fetched(kcExp)} / wikiwiki ${fetched(wwExp)}）`)
list(missionGaps, (m) => `${m.api_disp_no ?? m.api_id} ${m.api_name}（${m.api_id}）：${kcExpIds.has(m.api_id) ? '' : 'kcwiki 没有 '}${wwExpIds.has(m.api_id) ? '' : 'wikiwiki 没有'}`)
out()
out(`### 常规海域（${normalMaps.length} 张）：缺掉落 ${mapsNoDrops.length} 张 · 缺敌编成 ${mapsNoComps.length} 张（掉落 ${fetched(drops)} / 敌编成 ${fetched(comps)}）`)
list([...new Set([...mapsNoDrops, ...mapsNoComps])], (m) => `${codeOf(m)} ${m.api_name}：${mapsNoDrops.includes(m) ? '掉落 ' : ''}${mapsNoComps.includes(m) ? '敌编成' : ''}`)
out()

// ---- 任务（给了账本副本才查） ----
if (ledgerPath) {
  const scn = lode('quests-scn')
  const req = lode('kcwiki-quest-req')
  const goal = lode('poi-quest-goal')
  const db = new DatabaseSync(ledgerPath, { readOnly: true })
  const since = Date.now() - sinceDays * 86400_000
  // 只看任务列表里的记录（kind = seen）；认领记录不带标题
  const seen = db
    .prepare("SELECT quest_no, MAX(last_seen) AS last, (SELECT title FROM quest_observations o WHERE o.quest_no = q.quest_no AND o.kind = 'seen' ORDER BY last_seen DESC LIMIT 1) AS title FROM quest_observations q WHERE kind = 'seen' GROUP BY quest_no ORDER BY quest_no")
    .all()
    .filter((q) => Number(q.last) >= since)
  db.close()
  // 「现在还在列表里」：最近一次看任务列表时它还在（与最新那次相差不到两天），其余算已下架或已完成
  const newest = Math.max(0, ...seen.map((q) => Number(q.last)))
  const live = (q) => newest - Number(q.last) < 2 * 86400_000
  const tag = (q) => (live(q) ? '' : `（最后见到 ${new Date(Number(q.last)).toLocaleDateString('zh-CN')}）`)
  const unknown = seen.filter((q) => !scn.data[q.quest_no])
  const noReq = seen.filter((q) => scn.data[q.quest_no] && !req.data[q.quest_no] && !goal.data[q.quest_no])
  out(`## 任务（近 ${sinceDays} 天在任务列表里见过 ${seen.length} 条）`)
  out()
  out(`资料包：任务库 quests-scn ${fetched(scn)} · 精确要求 kcwiki-quest-req ${fetched(req)} / poi-quest-goal ${fetched(goal)}`)
  out()
  out(`### 任务库没有（没有中文名、说明与前置）：${unknown.length} 条，现在还在列表里的 ${unknown.filter(live).length} 条`)
  list([...unknown.filter(live), ...unknown.filter((q) => !live(q))], (q) => `#${q.quest_no} ${q.title ?? ''}${tag(q)}`)
  out()
  out(`### 任务库有、上游没给精确要求（靠 kuma 自研规则或中文正文推导）：${noReq.length} 条，现在还在列表里的 ${noReq.filter(live).length} 条`)
  list([...noReq.filter(live), ...noReq.filter((q) => !live(q))], (q) => `#${q.quest_no} ${scn.data[q.quest_no]?.code ?? ''} ${scn.data[q.quest_no]?.name ?? q.title ?? ''}${tag(q)}`)
  out()
  out('追踪器与编成门的覆盖另看 `npm run quest:gate-audit` 末尾「缺追踪器或编成门」')
  out()
}

const text = lines.join('\n')
if (outPath) {
  fs.mkdirSync(path.dirname(outPath), { recursive: true })
  fs.writeFileSync(outPath, text)
  console.log(`写入 ${outPath}`)
} else console.log(text)
