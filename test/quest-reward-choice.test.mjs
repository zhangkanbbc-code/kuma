// 任务奖励区的「选一」解析（2026-08-28 用户截图：B95 的固定奖励区碎成了
// 「从下列奖励中选择:「」「」「强风改×1」「」…」一串残渣）。
//
// 病灶有两层：
//   ① 任务库写「选一」有三种写法，解析只认「以下奖励N选一」一种。另两种
//      （「从下列奖励中选择：」在前、「以上二者选择其一」在**后**）整段落进
//      固定奖励，提示语和落单的引号被完备性兜底当成认不出的奖励补成了芯片；
//   ② 兜底出来的原文没人收拾：只剩引号的残渣照样成芯片（那个空芯片），
//      名字两头的引号也照样带着。
//
// 这份护栏钉的是**面板上摆出来的东西**：几组、每组几项、每项是哪件东西、
// 数量多少、有没有空芯片。解析住在 shared/quest-reward（纯文本 + 注入的名字表），
// 渲染仍在钦——这里连真任务库与真译名表一起跑，避免拿自己编的串自证。
import retiredPack from './fixtures/quests-scn-retired-20261223.json' with { type: 'json' }
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

import { buildSync } from 'esbuild'

import reward from '../dist/shared/quest-reward.js'
import upgrade from '../dist/shared/kcwiki-upgrade.js'
import useitemStock from '../dist/shared/useitem-stock.js'

const {
  parseQuestRewardItems,
  questFixedRewardText,
  questRewardChoiceGroups,
  splitQuestReward,
} = reward

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const readLode = (id) => {
  const file = path.join(root, 'assets', 'lodes', `${id}.json`)
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).data : null
}
const quests = readLode('quests-scn')
const l10n = readLode('kcwiki-localization')

// 归一化住在渲染层（索引也在那儿），单独编一份出来喂给解析
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kuma-quest-reward-'))
const bundled = path.join(tempDir, 'task-entity-match.cjs')
buildSync({
  entryPoints: [fileURLToPath(new URL('../src/renderer/task-entity-match.ts', import.meta.url))],
  outfile: bundled,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  logLevel: 'silent',
})
const { normalizeTaskEntityText: normalize } = createRequire(import.meta.url)(bundled)
test.after(() => fs.rmSync(tempDir, { recursive: true, force: true }))

const memoOf = (code) => {
  const hit = Object.values(quests).find((quest) => quest.code === code)
  assert.ok(hit, `任务库里没有 ${code}`)
  return hit.memo
}

// 运行时的实体索引来自 master（api_mst_slotitem/useitem）+ 译名表；离线用译名表
// 顶替：日文名与运行时的 api_name 同源，简中名就是 entityNamePlain 给出的那个。
const aliasById = (table) => {
  const map = new Map()
  for (const [cn, id] of Object.entries(table)) {
    const list = map.get(id)
    if (list) list.push(cn)
    else map.set(id, [cn])
  }
  return map
}
const aliases = (entry, extra) =>
  [...new Set([entry.ja, entry.zh || entry.ja, ...extra].map(normalize).filter(Boolean))]
    .sort((left, right) => right.length - left.length)

const context = () => {
  const equipExtra = aliasById(upgrade.KCWIKI_EQUIP_ALIAS)
  const itemExtra = aliasById(upgrade.KCWIKI_ITEM_ALIAS)
  return {
    equips: Object.entries(l10n.entities.equip).map(([id, entry]) => ({
      id: Number(id),
      name: entry.ja,
      aliases: aliases(entry, equipExtra.get(Number(id)) ?? []),
      stock: 0,
    })),
    useitems: Object.entries(l10n.entities.item)
      .filter(([id]) => !useitemStock.isResourceMirrorUseitem(Number(id)))
      .map(([id, entry]) => ({
        id: Number(id),
        name: entry.ja,
        aliases: aliases(entry, itemExtra.get(Number(id)) ?? []),
        stock: 0,
      })),
    materialStock: () => 0,
    normalize,
  }
}

/** 芯片的可读形态，与 rewardCandidateHtml 一一对应（种类:id:名称★+星×数量） */
const chip = (item) =>
  item.kind === 'raw'
    ? `raw「${item.name}」`
    : `${item.kind}:${item.id}:${item.name}${item.star ? `★+${item.star}` : ''}×${item.amount}`

const skip = { skip: quests && l10n ? false : '缺 quests-scn / kcwiki-localization，跳过' }

/** 开引号 → 闭引号 / 闭引号 → 开引号，判「这个引号有没有对手」用 */
const OPENERS = { '「': '」', '『': '』', '（': '）', '(': ')', '【': '】', '[': ']', '“': '”' }
const CLOSERS = Object.fromEntries(Object.entries(OPENERS).map(([open, close]) => [close, open]))

// ---- 切段：三种写法，选项在标记的哪一侧不一样 ----

test('「以下奖励N选一」：选项在标记之后，项数自报', skip, () => {
  const split = splitQuestReward(memoOf('B216'))
  assert.deepEqual(split.fixedParts, [])
  assert.equal(split.groups.length, 2)
  assert.deepEqual(split.groups.map((group) => group.declared), [3, 3])
  // 舰娘百科 2026-11-21 起奖励栏统一排版，繁体字随之改成简体
  assert.ok(split.groups[0].text.startsWith('补强增设×1'))
})

// 「从下列奖励中选择」「以上N者选择其一」两种旧写法：舰娘百科 2026-11-21 批量排版后，
// 随包任务库里已统一为「以下奖励N选一」。解析器对旧写法的支持保留，这两条改用
// 排版前的原文作夹具（B95、B101 当时的 memo 原样照抄），不再从随包任务库取。
const LEGACY_B95_MEMO = '奖励:改修资材×4  从下列奖励中选择： 「强风改」  「舰本新设计 增设装甲板(中型舰)」'
const LEGACY_B101_MEMO = '奖励:勋章×1 新型火炮兵装资材×1 「零式舰战63型(爆战)」×1  以上三者选择其一 改修资材×4'

test('「从下列奖励中选择」：选项在标记之后，项数没自报', skip, () => {
  const split = splitQuestReward(LEGACY_B95_MEMO)
  // 提示语本身不许留在任何一段里——它进了固定段就会被当成一项奖励摆出来
  assert.deepEqual(split.fixedParts, ['改修资材×4'])
  assert.equal(split.groups.length, 1)
  assert.equal(split.groups[0].declared, 0)
  assert.equal(split.groups[0].text, '「强风改」  「舰本新设计 增设装甲板(中型舰)」')
})

test('「以上二者选择其一」：选项在标记之**前**，后面那截才是固定奖励', skip, () => {
  const split = splitQuestReward(LEGACY_B101_MEMO)
  assert.deepEqual(split.fixedParts, ['改修资材×4'])
  assert.equal(split.groups.length, 1)
  assert.equal(split.groups[0].declared, 3)
  assert.equal(split.groups[0].text, '勋章×1 新型火炮兵装资材×1 「零式舰战63型(爆战)」×1')
})

test('没有选一的任务：整串还是固定奖励，一个字不动', skip, () => {
  // B96 在舰娘百科 2026-11-21 排版里改正为二选一，固定两项的样本换成 B73
  for (const code of ['A1', 'B73', 'B31']) {
    const memo = memoOf(code)
    const split = splitQuestReward(memo)
    assert.deepEqual(split.groups, [], code)
    assert.equal(split.fixedParts.join(' / '), memo.replace(/^奖励[:：]?\s*/, '').trim(), code)
    assert.equal(questFixedRewardText(memo), memo.replace(/^奖励[:：]?\s*/, '').trim(), code)
  }
})

// ---- 面板上摆出来的东西 ----

const sections = (code, ctx) => {
  const memo = memoOf(code)
  return {
    fixed: parseQuestRewardItems(questFixedRewardText(memo), 0, ctx)
      .filter((item) => item.kind !== 'material')
      .map(chip),
    groups: questRewardChoiceGroups(memo, ctx).map((group) => group.map(chip)),
  }
}

test('B95 用户报的那条：固定一项 + 两个选项各成完整芯片，没有碎片', skip, () => {
  const ctx = context()
  assert.deepEqual(sections('B95', ctx), {
    fixed: ['useitem:4:改修資材×4'],
    groups: [['equip:217:強風改×1', 'equip:203:艦本新設計 増設バルジ(中型艦)×1']],
  })
})

test('另两种写法的选一，同样各成完整芯片', skip, () => {
  const ctx = context()
  // 「从下列奖励中选择」三项版
  assert.deepEqual(sections('B109', ctx), {
    fixed: ['useitem:4:改修資材×4'],
    groups: [[
      'equip:266:12.7cm連装砲C型改二×1',
      'equip:68:大発動艇×1',
      'equip:28:22号対水上電探×2',
    ]],
  })
  // 「以上二者选择其一」：选项在前、固定奖励在后
  assert.deepEqual(sections('F54', ctx), {
    fixed: ['useitem:3:開発資材×2'],
    groups: [['useitem:57:勲章×1', 'useitem:75:新型砲熕兵装資材×1']],
  })
})

test('星级数字不许把邻项名字的开头吞掉', skip, () => {
  // B161 第二组：「…Mk.30改★+4」后面紧跟「22号对水上电探改四」，
  // ★ 曾读成 +422，跨度盖住那个 22，把整条 22 号电探挤出了面板
  const [, second] = sections('B161', context()).groups
  assert.deepEqual(second, [
    'equip:313:5inch単装砲 Mk.30改★+4×1',
    'equip:240:22号対水上電探改四(後期調整型)★+4×1',
    'equip:286:61cm四連装(酸素)魚雷後期型★+4×1',
  ])
})

test('数量只算自家的：不抢邻项的，也不吞邻项名字开头的数字', skip, () => {
  const ctx = context()
  // Bq8「熟练瞭望员 熟练搭乘员 洋上补给×4」：前两项各 ×1，×4 只属于洋上补给
  //（2026-08-12 之前在名字后 24 字符窗口里乱捞，前两项都被标成 ×4）
  assert.deepEqual(sections('Bq8', ctx).groups, [[
    'equip:129:熟練見張員×1',
    'useitem:70:熟練搭乗員×1',
    'equip:146:洋上補給×4',
  ]])
  // B143「高速修复材×6 25mm三连装机枪×2」：归一化抹掉空白后是「×625mm…」，
  // ×6 曾把邻项口径的 25 吞成 ×625，还剩一块「mm三连装机铳」残渣
  assert.deepEqual(sections('B143', ctx).groups[0], [
    'equip:146:洋上補給×2',
    'useitem:1:高速修復材×6',
    'equip:40:25mm三連装機銃×2',
  ])
  // F142「「二式爆雷」★+4×1」：星级夹在名字与 ×N 之间，两个数都要读对
  assert.deepEqual(sections('F142', ctx).groups[0][1], 'equip:227:二式爆雷★+4×1')
})

test('固定奖励两项连写：不许在中间挤出一个空芯片', skip, () => {
  // 原样本 B96 在舰娘百科 2026-11-21 排版里改正为二选一；B73 是「「探照灯」 「大发动艇」」两项固定连写
  assert.deepEqual(sections('B73', context()).fixed, [
    'equip:74:探照灯×1',
    'equip:68:大発動艇×1',
  ])
})

test('照原文兜底的项：不留空芯片、不留裸引号、提示语不算奖励', skip, () => {
  const ctx = context()
  const bad = []
  for (const quest of Object.values(quests)) {
    const memo = quest.memo ?? ''
    const items = [
      ...parseQuestRewardItems(questFixedRewardText(memo), 0, ctx),
      ...questRewardChoiceGroups(memo, ctx).flat(),
    ]
    for (const item of items) {
      if (item.kind !== 'raw') continue
      const naked = item.name.replace(/[「」『』（）()【】[\]"“”'’:：、，,;；。．・…\-—+*×x\s]/gi, '')
      if (naked.length < 2) bad.push(`${quest.code} 空芯片 ${JSON.stringify(item.name)}`)
      // 落单的引号才算裸引号：名字**里面**成对的引号（「明石的改修工厂」开启）是正文
      const first = item.name[0]
      const last = item.name[item.name.length - 1]
      const dangling =
        CLOSERS[first] || OPENERS[last] ||
        (OPENERS[first] && !item.name.slice(1).includes(OPENERS[first])) ||
        (CLOSERS[last] && !item.name.slice(0, -1).includes(CLOSERS[last]))
      if (dangling) bad.push(`${quest.code} 裸引号 ${JSON.stringify(item.name)}`)
      if (/选一|选择其一|从下列奖励中选择/.test(item.name)) {
        bad.push(`${quest.code} 提示语当成了奖励 ${JSON.stringify(item.name)}`)
      }
    }
  }
  assert.deepEqual(bad, [])
})

test('同一件东西写两遍，仍然只算一项（数量取写着的那处）', skip, () => {
  const ctx = context()
  // A83「战斗粮食（特别饭团）「战斗粮食(特制饭团)」×2」是一项，不是两项；
  // 落点若挪到后一处，前一处会被短名「战斗粮食」再抠出一项来，二选一列出三项
  assert.deepEqual(sections('A83', ctx).groups, [[
    'useitem:52:特注家具職人×1',
    'equip:241:戦闘糧食(特別なおにぎり)×2',
  ]])
  // Bq5 同病：「12.7cm连装炮C型改二「12.7cm连装炮C型改二」★3×1」曾额外冒出 12.7cm连装炮
  assert.deepEqual(sections('Bq5', ctx).groups, [[
    'equip:266:12.7cm連装砲C型改二★+3×1',
    'useitem:52:特注家具職人×1',
    'useitem:57:勲章×1',
  ]])
})

test('自报几项就该摆出几项：全库没有哪一组比自报的少', skip, () => {
  const ctx = context()
  const short = []
  for (const quest of Object.values(quests)) {
    const split = splitQuestReward(quest.memo ?? '')
    split.groups.forEach((group, index) => {
      if (!group.declared) return
      const items = parseQuestRewardItems(group.text, group.declared, ctx)
      if (items.length < group.declared) {
        short.push(`${quest.code} 第${index + 1}组 自报${group.declared} 实得${items.length}`)
      }
    })
  }
  assert.deepEqual(short, [])
})

test('全库选一组：原文项不含同组已认出的同一实体名', skip, () => {
  const ctx = context()
  const entityAliases = new Map([
    ...ctx.equips.map((entity) => [`equip:${entity.id}`, entity.aliases]),
    ...ctx.useitems.map((entity) => [`useitem:${entity.id}`, entity.aliases]),
  ])
  const bad = []
  for (const quest of Object.values(quests)) {
    splitQuestReward(quest.memo ?? '').groups.forEach((group, index) => {
      const items = parseQuestRewardItems(group.text, group.declared, ctx)
      const recognized = items.filter((item) => item.kind !== 'raw')
      for (const raw of items.filter((item) => item.kind === 'raw')) {
        const name = normalize(raw.name)
        for (const item of recognized) {
          const names = entityAliases.get(`${item.kind}:${item.id}`) ?? [normalize(item.name)]
          if (names.some((alias) => alias.length >= 2 && name.includes(alias))) {
            bad.push(`${quest.code} 第${index + 1}组 ${chip(raw)} 含 ${chip(item)}`)
          }
        }
      }
    })
  }
  assert.deepEqual(bad, [])
})

test('没有选一的普通任务，奖励区还是老样子（对照）', skip, () => {
  const ctx = context()
  assert.deepEqual(sections('B32', ctx), {
    fixed: ['useitem:3:開発資材×2', 'equip:116:一式徹甲弾×1'],
    groups: [],
  })
  assert.deepEqual(sections('C77', ctx), {
    fixed: [],
    groups: [
      ['equip:328:35.6cm連装砲改×1', 'useitem:75:新型砲熕兵装資材×2', 'useitem:3:開発資材×30'],
      // 同一件装备两处各带数量，分别识别为选项，各自保留数量与改修星级
      ['equip:328:35.6cm連装砲改×2', 'equip:328:35.6cm連装砲改★+6×1', 'useitem:58:改装設計図×1'],
    ],
  })
})

// ---- 选一组里的舰娘（维护者 2026-11-25 截图：#866 两组里的「昭南」「明石」只剩灰色原文芯片） ----
// 舰娘百科奖励栏用「」包舰娘名。解析要认出舰娘：芯片种类为 ship、带舰娘 id 与数量，
// 不再落成 raw。舰娘的持有数由调用方按谱系算好注入（与装备、道具同一个 stock 口子）。
const shipContext = () => ({
  ...context(),
  ships: Object.entries(l10n.entities.ship).map(([id, entry]) => ({
    id: Number(id),
    name: entry.ja,
    aliases: aliases(entry, []),
    stock: 0,
  })),
})

test('#866 两组选一里的舰娘认成 ship 芯片，不落原文', skip, () => {
  // 2611B1 已随秋刀鱼祭退场，奖励原文取自退场夹具
  const groups = questRewardChoiceGroups(retiredPack.data[866].memo, shipContext()).map((group) => group.map(chip))
  assert.equal(groups.length, 2)
  assert.ok(groups[0].includes('ship:895:昭南×1'), JSON.stringify(groups[0]))
  assert.ok(groups[1].includes('ship:182:明石×1'), JSON.stringify(groups[1]))
  assert.ok(!groups.flat().some((item) => item.startsWith('raw')), JSON.stringify(groups))
  assert.deepEqual(groups.map((group) => group.length), [3, 3])
})

// ---- 家具名里的舰名（维护者 2026-12-03：B168 奖励里冒出「矢矧」，实为家具【矢矧の掛け軸】） ----
// 家具不是舰娘也不是装备，「家具：【…】」整段不参与实体匹配，按原文列出。
test('家具名里带舰名的六条：不认成舰娘芯片，家具整段按原文列出', skip, () => {
  for (const [code, furniture] of [
    ['B168', '矢矧の掛け軸'], ['B138', '羽黒の護り'], ['B128', '「比叡」の掛け軸'],
    ['C20', '択捉型海防艦'], ['C46', '加賀岬'], ['B122', '摩耶の盾'],
  ]) {
    const ctx = shipContext()
    const { fixed, groups } = sections(code, ctx)
    const all = [...fixed, ...groups.flat()]
    assert.ok(!all.some((item) => item.startsWith('ship')), `${code} 把家具名里的舰名认成了舰娘：${JSON.stringify(all)}`)
    // 家具名整段是一块原文芯片，不许切碎（改之前是「家具:」「の挂け轴」两块残渣）
    const pieces = all.filter((item) => item.startsWith('raw'))
    assert.equal(pieces.length, 1, `${code} 原文芯片不是一块：${JSON.stringify(all)}`)
    assert.ok(pieces[0].includes('家具') && pieces[0].includes(ctx.normalize(furniture)), `${code} 家具没按原文整段列出：${JSON.stringify(all)}`)
  }
  // 家具段外的东西照认：B168 的「15.2cm连装炮改二」★+2 仍是装备芯片
  assert.ok(sections('B168', shipContext()).fixed.some((item) => item.startsWith('equip')), 'B168 的装备奖励丢了')
})

test('家具段的边界：括号家具后面的奖励照认，「」写法同样遮，家具名里的资源字不算资源，无括号写法不吞后面的奖励', skip, () => {
  const ctx = shipContext()
  const parse = (text) => parseQuestRewardItems(text, 0, ctx).map(chip)
  // 括号家具后面紧跟的奖励（归一化后中间没有空白）照认
  const after = parse('家具：【矢矧の掛け軸】 高速修复材×3')
  assert.ok(!after.some((item) => item.startsWith('ship')), JSON.stringify(after))
  assert.ok(after.some((item) => item.startsWith('useitem') && item.includes('×3')), `家具后面的高速修复材丢了：${JSON.stringify(after)}`)
  // 「新家具「…」」这种写法同样整段遮
  const quoted = parse('新家具「矢矧の掛け軸」')
  assert.ok(!quoted.some((item) => item.startsWith('ship')), JSON.stringify(quoted))
  // 家具名里的资源字不当资源奖励
  const fuel = parse('家具：【燃料タンクの床】')
  assert.ok(!fuel.some((item) => item.startsWith('material')), `家具名里的「燃料」被认成了资源：${JSON.stringify(fuel)}`)
  // 资源匹配只取第一处：第一处落在家具名里时，后面真正的资源奖励不许跟着丢
  const fuelAfter = parse('家具：【燃料タンクの床】 燃料×500')
  assert.ok(fuelAfter.some((item) => item.startsWith('material') && item.includes('×500')), `家具后面的燃料×500 丢了：${JSON.stringify(fuelAfter)}`)
  // 无括号写法不遮：后面的奖励不许被吞进家具名
  const bare = parse('家具：二五式大渔旗 高速修复材×3')
  assert.ok(bare.some((item) => item.startsWith('useitem') && item.includes('×3')), `无括号家具把后面的奖励吞了：${JSON.stringify(bare)}`)
})
