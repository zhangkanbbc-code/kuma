// 季节收集企划检测——海图活动之外的「攒道具换东西」型企划（万圣节南瓜、
// 秋刀魚祭、节分の豆……）的公共地基。铎在活动图撤场后据此切换到企划视图。
//
// 口径（数据诚实）：
// - 收集道具**常驻** api_mst_useitem（南瓜一年四季都在主数据里），所以
//   「主数据里有」不构成企划开闭信号。进行中的证据是实测的两条：现役任务
//   列表里有任务点名该道具（游戏原文 title/detail 为准，中文目录文本为辅），
//   或持有数>0。后者也算数，因为道具不跨企划保留——活动结束服务器全量清零
//   （维护者实测口径，2026-08-10）；持有>0 只可能是企划仍在进行（例如当期任务
//   已全部做完领完），或本地镜像尚未同步到清零，同步到的那一刻自然退场。
// - 注册表按**精确日文名**对主数据解析 id，绝不硬编码 id；解析不到就整条
//   跳过（比照 kuma-quest-rules 的实体解析纪律）。
// - 兑换目录来源：游戏内兑换菜单，2026-10-14；2026 南瓜目录有效至
//   2027-01-01 00:00 JST。企划截止日期仍以游戏内公告为准。
import { questAnnualMonth, questPeriodFromCode } from './quest-period'

import type { QuestPeriodKind } from './quest-period'

export interface SeasonalItemSpec {
  key: string
  jpName: string // api_mst_useitem 精确名，用于解析 id
  zhLabel: string
  seasonNote: string // 历届出现的时节，仅作提示；不写死日期
  textAliases: string[] // 任务文本（日文原文/中文目录）里可能出现的写法
  excludeAliases?: string[] // 匹配前先从文本剔除的复合词（如秋刀魚の缶詰是另一个道具）
}

// 历届收集企划的道具（api_mst_useitem usetype=4 里人工圈定；勲章/司令部要員
// 这类同 usetype 的非企划道具不收）。新企划上线若用了新道具，在这里加一行。
export const SEASONAL_ITEMS: SeasonalItemSpec[] = [
  { key: 'pumpkin', jpName: '南瓜', zhLabel: '南瓜', seasonNote: '万圣节前后', textAliases: [] },
  // 祭典名里的「秋刀魚」不是道具：预热期的「秋刀魚祭り準備演習」（2611Cw2）只带祭典名，
  // 不涉及秋刀鱼本身，曾被算进本体企划的任务（2026-11-26 他报）。长的写在前面先剔。
  { key: 'sanma', jpName: '秋刀魚', zhLabel: '秋刀鱼', seasonNote: '秋季渔期', textAliases: ['秋刀鱼'],
    excludeAliases: ['秋刀魚の缶詰', '秋刀魚缶詰', '秋刀鱼罐头', '秋刀魚「蒲焼」缶詰', '秋刀魚祭り', '秋刀魚祭', '秋刀鱼祭典', '秋刀鱼祭'] },
  { key: 'iwashi', jpName: '鰯', zhLabel: '沙丁鱼', seasonNote: '秋季渔期', textAliases: ['沙丁鱼'] },
  { key: 'setsubun', jpName: '節分の豆', zhLabel: '节分豆', seasonNote: '节分（2 月初）', textAliases: ['节分の豆', '节分豆'] },
  { key: 'choco', jpName: '艦娘からのチョコ', zhLabel: '舰娘巧克力', seasonNote: '情人节', textAliases: ['チョコ', '巧克力'] },
  { key: 'hishimochi', jpName: '菱餅', zhLabel: '菱饼', seasonNote: '雏祭（3 月初）', textAliases: ['菱饼'] },
  { key: 'umeboshi', jpName: '梅干', zhLabel: '梅干', seasonNote: '初夏', textAliases: [] },
  { key: 'rice', jpName: 'お米', zhLabel: '米', seasonNote: '初夏', textAliases: [] },
  { key: 'nori', jpName: '海苔', zhLabel: '海苔', seasonNote: '初夏', textAliases: [] },
  { key: 'tea', jpName: 'お茶', zhLabel: '茶', seasonNote: '初夏', textAliases: [] },
  { key: 'teruteru', jpName: 'てるてる坊主', zhLabel: '晴天娃娃', seasonNote: '梅雨', textAliases: ['晴天娃娃'] },
  { key: 'kazari', jpName: 'お飾り材料', zhLabel: '门松装饰材料', seasonNote: '正月', textAliases: ['飾り材料'] },
  { key: 'ribbon', jpName: '海色リボン', zhLabel: '海色缎带', seasonNote: '周年庆', textAliases: ['海色缎带'] },
  { key: 'tasuki', jpName: '白たすき', zhLabel: '白襷', seasonNote: '周年庆', textAliases: ['白襷'] },
]

// 任务周期：常设周期沿用 quest-period 的编码口径；kcwiki 给期间限定任务的
// 编码带年月数字前缀（如 2605B2）或 S 前缀；没有目录条目就如实说不知道。
export type CampaignQuestPeriod = QuestPeriodKind | 'limited' | 'once' | 'unknown'

export const campaignQuestPeriod = (
  code: string | null | undefined,
  resetNote = '',
): CampaignQuestPeriod => {
  const text = `${code ?? ''}`
  if (!text) return 'unknown'
  if (/^\d/.test(text) || text.startsWith('S')) return 'limited'
  return questPeriodFromCode(text, resetNote) ?? (questAnnualMonth(resetNote) ? 'annual' : 'once')
}

export interface SeasonalUseitemMst {
  id: number
  name: string
}

export interface SeasonalQuestSource {
  no: number
  title?: string
  detail?: string
}

export interface SeasonalCatalogEntry {
  code?: string
  text?: string // 目录里的中文正文/奖励段拼串，作为原文之外的补充匹配面
  resetNote?: string // memo2（年常月份线索）
}

export interface CampaignQuest {
  no: number
  period: CampaignQuestPeriod
}

export interface SeasonalExchangeReward {
  kind: 'useitem' | 'slotitem'
  id: number
  count: number
  level?: number
}

export interface SeasonalExchangeRecipe {
  key: string
  jpName: string
  exchangeType?: number
  cost: number
  limit: number | null
  choices: SeasonalExchangeReward[][]
}

export interface SeasonalExchange {
  season: number
  startsAt: number
  expiresAt: number
  recipes: SeasonalExchangeRecipe[]
}

type SeasonalExchangeRecipeSpec = Omit<SeasonalExchangeRecipe, 'choices'> & {
  choices: { kind: SeasonalExchangeReward['kind']; jpName: string; count: number; level?: number }[][]
}

// 按企划、年份追加目录；奖励只存精确日文名，运行时对主数据解析。
// 南瓜来源：游戏内兑换菜单，2026-10-14。
export const SEASONAL_EXCHANGES: {
  campaignKey: string
  season: number
  startsAt: number
  expiresAt: number
  recipes: SeasonalExchangeRecipeSpec[]
}[] = [{
  campaignKey: 'pumpkin',
  season: 2026,
  // 样本最早领奖为 10-14 21:41 JST；取当天 00:00，覆盖维护结束后的全部记录。
  // 这是账本统计下界，不作为维护结束时刻的断言。
  startsAt: Date.parse('2026-10-14T00:00:00+09:00'),
  expiresAt: Date.parse('2027-01-01T00:00:00+09:00'),
  recipes: [
    {
      key: 'yokan', jpName: '南瓜羊羹', exchangeType: 110, cost: 3, limit: null,
      choices: [[
        { kind: 'useitem', jpName: '改修資材', count: 4 },
        { kind: 'useitem', jpName: '開発資材', count: 6 },
      ]],
    },
    {
      // exchange_type 依据：维护者账本 2026-10-17 实录。
      key: 'party', jpName: 'Halloween Party 2026', exchangeType: 101, cost: 14, limit: 1,
      choices: [
        [{ kind: 'useitem', jpName: '改装設計図', count: 4 }],
        [
          { kind: 'slotitem', jpName: '二式大艇', count: 1 },
          { kind: 'slotitem', jpName: '二式陸上偵察機(熟練)', count: 2 },
        ],
        [{ kind: 'slotitem', jpName: '熟練甲板要員+航空整備員', count: 1 }],
      ],
    },
  ],
}, {
  // 维护者裁决 2026-11-25：配方及选项顺序据游戏内菜单；蒲焼的罐头在道具框。
  // 次数据舰娘百科「季节性/2026年秋刀鱼祭典」兑换说明表（2026-11-25 版）。
  // 第四道名称据运营公告 04（2026-11-24）https://x.com/KanColle_STAFF/status/2125186655267021084
  campaignKey: 'sanma',
  season: 2026,
  // 当天零点作账本统计下界；目录停显与道具实际消灭分开登记。
  startsAt: Date.parse('2026-11-24T00:00:00+09:00'),
  expiresAt: Date.parse('2027-01-01T00:00:00+09:00'),
  recipes: [
    {
      key: 'sashimi', jpName: '刺身', cost: 3, limit: null,
      choices: [
        [
          { kind: 'useitem', jpName: '弾薬', count: 300 },
          { kind: 'useitem', jpName: '鋼材', count: 150 },
        ],
      ],
    },
    {
      key: 'shioyaki', jpName: '塩焼', cost: 5, limit: null,
      choices: [
        [
          { kind: 'useitem', jpName: '改修資材', count: 1 },
          { kind: 'useitem', jpName: '開発資材', count: 3 },
        ],
      ],
    },
    {
      key: 'kabayaki', jpName: '蒲焼', cost: 7, limit: 2,
      choices: [
        [
          { kind: 'useitem', jpName: '秋刀魚の缶詰', count: 1 },
          { kind: 'useitem', jpName: '高速修復材', count: 3 },
        ],
        [
          { kind: 'useitem', jpName: '高速建造材', count: 25 },
        ],
      ],
    },
    {
      key: 'curry', jpName: '秋刀魚カレー改二偵', cost: 27, limit: 1,
      choices: [
        [
          { kind: 'useitem', jpName: '工廠資源', count: 6 },
          { kind: 'slotitem', jpName: '12.7cm連装砲D型改三', count: 1 },
        ],
        [
          { kind: 'useitem', jpName: '格納庫増設', count: 6 },
          { kind: 'slotitem', jpName: '熟練見張員', count: 4, level: 10 },
        ],
      ],
    },
  ],
}]

// 按企划、年份登记作战结束时刻；兑换期限仍由兑换目录单独管理。
// 来源：运营官方推文 https://x.com/KanColle_STAFF/status/2117869806686962024，
// 2026-11-04 14:41 JST：11/11 13:00 进入维护即南瓜祭结束。
export const SEASONAL_CAMPAIGN_ENDS: {
  campaignKey: string
  season: number
  endsAt: number
  itemRemovedAt?: number
  remainingUsableUntilMaintenance?: boolean
}[] = [{
  campaignKey: 'pumpkin',
  season: 2026,
  endsAt: Date.parse('2026-11-11T13:00:00+09:00'),
  // 运营公告 01（2026-11-11）：剩余南瓜在下次维护开始时消失。
  // https://x.com/KanColle_STAFF/status/2120445361861058757
  remainingUsableUntilMaintenance: true,
  // 运营公告（2026-11-23）：11/24 11:00 JST 进入维护时南瓜消灭。
  // https://x.com/KanColle_STAFF/status/2124851363784093742
  // 运营公告 17（2026-11-24）：确认剩余南瓜已消灭。
  // https://x.com/KanColle_STAFF/status/2125189433733554629
  itemRemovedAt: Date.parse('2026-11-24T11:00:00+09:00'),
}, {
  campaignKey: 'sanma',
  season: 2026,
  // 运营公告（2026-12-17）：12/18 11:00 JST 进入维护时秋刀鱼祭全部作战结束。
  // https://x.com/KanColle_STAFF/status/2133398358618411314
  endsAt: Date.parse('2026-12-18T11:00:00+09:00'),
  // 运营公告 02（2026-12-18）：维护后确认剩余秋刀鱼已消灭。
  // https://x.com/KanColle_STAFF/status/2133892391702835609
  itemRemovedAt: Date.parse('2026-12-18T11:00:00+09:00'),
}]

const seasonalExchangeOf = (
  catalog: (typeof SEASONAL_EXCHANGES)[number] | undefined,
  useitemIdByName: Map<string, number>,
  slotitemIdByName: Map<string, number>,
): SeasonalExchange | undefined => {
  if (!catalog) return undefined
  const recipes: SeasonalExchangeRecipe[] = []
  for (const recipe of catalog.recipes) {
    const choices: SeasonalExchangeReward[][] = []
    let complete = true
    for (const choice of recipe.choices) {
      const rewards: SeasonalExchangeReward[] = []
      for (const reward of choice) {
        const id = (reward.kind === 'useitem' ? useitemIdByName : slotitemIdByName).get(reward.jpName)
        if (id == null) {
          complete = false
          break
        }
        rewards.push({ kind: reward.kind, id, count: reward.count, ...(reward.level == null ? {} : { level: reward.level }) })
      }
      choices.push(rewards)
    }
    if (complete) recipes.push({ ...recipe, choices })
  }
  return recipes.length ? { season: catalog.season, startsAt: catalog.startsAt, expiresAt: catalog.expiresAt, recipes } : undefined
}

export interface SeasonalCampaign {
  key: string
  itemId: number
  jpName: string
  zhLabel: string
  seasonNote: string
  stock: number // 道具随企划结束清零，持有>0 本身即进行中的证据
  quests: CampaignQuest[]
  exchange?: SeasonalExchange
  endsAt?: number
  remainingUsableUntilMaintenance?: boolean
}

// 返回的每一条都是进行中的企划：任一信号（任务点名 / 持有>0）成立才会发出。
export const detectSeasonalCampaigns = (input: {
  useitemMst: SeasonalUseitemMst[]
  slotitemMst?: { id: number; name: string }[]
  now?: number
  useitems: Record<number, number>
  quests: SeasonalQuestSource[]
  catalogOf?: (no: number) => SeasonalCatalogEntry | null
  recordedKeys?: string[] // 永久账本里尚未结账的企划；花光/领完后仍可查看本季记录
}): SeasonalCampaign[] => {
  const idByName = new Map(input.useitemMst.map((u) => [u.name, u.id]))
  const slotitemIdByName = new Map((input.slotitemMst ?? []).map((s) => [s.name, s.id]))
  const out: SeasonalCampaign[] = []
  for (const spec of SEASONAL_ITEMS) {
    const itemId = idByName.get(spec.jpName)
    if (itemId == null) continue
    const stock = Number(input.useitems[itemId]) || 0
    const needles = [spec.jpName, ...spec.textAliases]
    const quests: CampaignQuest[] = []
    for (const quest of input.quests) {
      if (!(quest.no > 0)) continue
      const catalog = input.catalogOf?.(quest.no) ?? null
      let hay = `${quest.title ?? ''}\n${quest.detail ?? ''}\n${catalog?.text ?? ''}`
      for (const excluded of spec.excludeAliases ?? []) hay = hay.split(excluded).join('')
      if (!needles.some((needle) => hay.includes(needle))) continue
      quests.push({ no: quest.no, period: campaignQuestPeriod(catalog?.code, catalog?.resetNote) })
    }
    if (stock <= 0 && quests.length === 0 && !input.recordedKeys?.includes(spec.key)) continue
    const catalog = input.now == null ? undefined : SEASONAL_EXCHANGES.find(
      (c) => c.campaignKey === spec.key && input.now! >= c.startsAt && input.now! < c.expiresAt,
    )
    const exchange = seasonalExchangeOf(catalog, idByName, slotitemIdByName)
    const ending = SEASONAL_CAMPAIGN_ENDS.find(c => c.campaignKey === spec.key && c.season === catalog?.season)
    out.push({
      key: spec.key,
      itemId,
      jpName: spec.jpName,
      zhLabel: spec.zhLabel,
      seasonNote: spec.seasonNote,
      stock,
      quests,
      ...(exchange ? { exchange } : {}),
      ...(ending ? { endsAt: ending.endsAt } : {}),
      ...(ending?.remainingUsableUntilMaintenance ? { remainingUsableUntilMaintenance: true } : {}),
    })
  }
  return out
}

// 「限时」与钦的时效标签同词；不用日语借形「期间限定」（渲染层护栏禁用）
export const CAMPAIGN_PERIOD_LABEL: Record<CampaignQuestPeriod, string> = {
  daily: '日常',
  weekly: '周常',
  monthly: '月常',
  quarterly: '季常',
  annual: '年常',
  limited: '限时',
  once: '单发',
  unknown: '目录未收录',
}
