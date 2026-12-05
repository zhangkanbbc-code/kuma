// 制空动画（维护者 2026-11-30 定）：
//   「加一个制空动画，如果空丧会有一次模拟轰炸，空劣会有一次模拟机枪扫射，空均不会有变化，空优会有飞机从左飞到右，空确会有更多飞机」
// 同日两次改定空劣、空丧：先是「空劣和空丧改成敌方飞机在我方领空击落了少量/大量飞机并有部分敌机趁机投弹（这个仅空丧有）」，
// 再改成「空劣空丧改成那种跟空确一样，只不过是两边各只迎击一队，只是我方这边被打下来的多少区别而已」（投弹随之拿掉）。
// 出击中一战的航空战结果（api_disp_seiku）决定编队列表上演哪一出：
// - 空确（制空権確保）：我方三队（V 字）从左飞到右；
// - 空优（航空優勢）：我方一队从左飞到右；
// - 空均（航空均衡）：原定不演，同日改定「加入两方各掉一部分的空均」——敌我各一队对穿，两边各被打下一架；
// - 空劣（航空劣勢）、空丧（制空権喪失）：我方一队从左、敌方一队从右迎面对穿，敌机交错前朝对面开火，
//   打下我方一架（空劣）或两架（空丧）：中弹一闪，打着转往下掉、越来越小，拖一串黑烟淡出，影子收拢到机身下。
// 同日又定「如果某边没有CV系包括可以搭载舰战的BBV等的话就播放水侦的贴图」：每一边各判一次（airCraftOf），没有就画成水侦；
// 再定「如果我方是水侦的空确空优就飞几架就行了」：我方是水侦时空确只飞一队三架、空优一对两架（空劣空丧照旧一队对一队）。
// 再加陆航（他问「看看能不能加入陆航」）：报文里每一波陆航的四个中队各算一架（陆攻画成双发大飞机），按那一波打完游戏弹的横幅（未归还多数／被害甚大／全灭）
// 打下几架，有敌方迎击机时敌机迎上来、没有时是对空炮火打下的。原先按他选的「先陆航后舰队」「错开叠着飞」一波波排着演，
// 后来他定「把整个航空判定流程压缩成一次动画 然后设定单画面飞机上限，如果种类很多就随机选择」：陆航、舰队航空战、友军航空合成同一趟（onePass），
// 我方、敌机各有上限（ALLY_CAP、FOE_CAP），超出时从这几样的飞机里随机抽（同一战每次看都一样，种子按这一战取）。
// 剪影跟我方实际派出的飞机（planeSpriteOf）：Me163B、秋水、Ho229 画飞镖，B-25 画双垂尾，其余按大类（战斗机、攻击机、水上机、双发陆基机、四发重轰、喷气机）。
// 再加白天战斗开场的几样（他问「看看地图实际作战地图交互元素还有什么是可以加进编队的」，从候选里勾了；
// 当中的烟幕、阻塞气球做出来后他定「气球和烟雾不画吧」，撤掉了）：
// 对空 CI（打出对空连击的那一行里连打几发短曳光、炸开小团炮烟，像游戏里那样只在自己那一行）、支援舰队（航空支援一队飞机掠过上方；
// 炮击支援按他改定「跟游戏里面很像的从我方上方打向敌人的弹道」，炮弹从列表左上方外面进来、划一道往右下落的弧线打向右边的敌人），
// 友军舰队的航空攻击并进航空战那一趟。
// 夜战开场（同一批勾的）：进夜战时列表暗下来，我方打照明弹的那一行把照明弹往右上抛出列表右边缘、一片泛光从右边漏进来；敌方照明弹从右边缘外丢进来、在我方上空炸开（12-02 他改）；
// 我方夜侦触接时一架夜侦慢慢掠过上方；友军舰队到场（友军航空一队飞机、友军炮击同支援的弹道）、夜战支援同样。
// MVP（同一批勾的）：结算到了，MVP 那一行一道金光从左扫到右，名字一带蹦出几颗星；
// 星按 MVP 那艘的国籍换成各国的「奖励星」（他定「MVP根据每个国家的设计不一样的“奖励星”，比如美国的是战斗之星」，mvpEmblemOf）。
// 地图节点（同一批勾的）：涡潮（列表中间卷过几圈漩涡、丢的资源「−N」飘起来；各舰的油弹要等下一次舰队刷新才到，当场掉不了）、
// 洋上补给（补给舰那一行沿左缘往被补给的几行送小点、到了冒一个圈，油弹条照常回升）、资源点（拿到的资源道具一枚枚从右边飘进旗舰那一行）、
// 扬陆（带运输装备的几行各放一个物资箱往右飘走）、战斗粮食（吃了饭的那几行冒出一个小饭团）。这几样不压住重画，演在重画后的列表上。
// 窄框取舍（实测最重那档在 420 宽同时 28 架、每万平方像素 2.3 架，是 1040 宽的两倍多；他选「减量加缩小」）：
// 编队列表不到 COMPACT_STAGE_WIDTH 宽时，空确三队改两队，同一趟的上限降到我方 COMPACT_ALLY_CAP、敌机 COMPACT_FOE_CAP（原先「陆航只演首尾两波、每波两个中队」那套由上限取代）；
// 飞机、影子、曳光弹在样式表里缩到八成（画法那一层给整层挂 .compact）。
// 俯视：飞机在列表上方掠过，影子落在下面；往下掉就是越变越小。
// 这里只排「谁、从哪到哪、什么时候」，坐标都是列表里的像素；画法在 renderer/air-raid（只动 transform 与 opacity）。纯逻辑层。

import { isCarrierStype } from './kcs-domain'

export type AirTier = 'supremacy' | 'superiority' | 'parity' | 'denial' | 'incapability'

/** api_disp_seiku：0 均衡 1 确保 2 优势 3 劣势 4 丧失；没有航空战（null）不演 */
export const airTierOf = (seiku: number | null | undefined): AirTier | null =>
  seiku === 1 ? 'supremacy' : seiku === 2 ? 'superiority' : seiku === 0 ? 'parity' : seiku === 3 ? 'denial' : seiku === 4 ? 'incapability' : null

export type AirActorKind = 'ally' | 'ally-downed' | 'foe' | 'foe-downed' | 'shadow' | 'puff' | 'tracer' | 'spark' | 'shell' | 'night-veil' | 'flare' | 'flare-glow' | 'flare-leak' | 'mvp-sweep' | 'star' | 'swirl' | 'chip' | 'supply-dot' | 'pop' | 'crate' | 'onigiri'

/** 一边飞的是舰载机还是水侦：定架数（我方水侦时空确空优少飞），也是没有逐架剪影时的默认贴图 */
export type AirCraft = 'carrier' | 'seaplane'
export type AirSide = 'ally' | 'foe'

/** 小牌子上的图标：资源（id 是资源下标 1～8）或道具（api_mst_useitem 的 id） */
export interface AirIcon {
  readonly kind: 'material' | 'item'
  readonly id: number
}

/**
 * 一架飞机的剪影（他定「让飞机的剪影也匹配上我方这边实际派出的飞机类型，不过不需要细分，只用做基础的一些区别，
 * 比如飞镖状的几个Me德系攻击机，B25堡垒轰炸机这种明显特点的，其他的就用大类来区分就行了」）：
 * 战斗机、攻击机（舰爆、舰攻）、水上机、双发陆基机、四发重轰、B-25（双垂尾）、喷气机、飞镖（Me163B、秋水、Ho229）
 */
export type PlaneSprite = 'fighter' | 'attacker' | 'seaplane' | 'land' | 'heavy' | 'b25' | 'jet' | 'dart'

/** 有明显外形、单独画的几件（主数据装备 id，2026-11-30 核）：Me163B 350、试製 秋水 351、秋水 352、Ho229 561 画飞镖，B-25 459 画双垂尾，Me 262 A-1a/R1 516 画喷气机 */
const DART_PLANES = new Set([350, 351, 352, 561])
const B25_PLANES = new Set([459])
const JET_PLANES = new Set([516])

/** 按装备种别（api_type[2]）与装备 id 定剪影：几件有明显外形的单独画，其余按大类 */
export const planeSpriteOf = (type2: number, mstId: number): PlaneSprite =>
  DART_PLANES.has(mstId)
    ? 'dart'
    : B25_PLANES.has(mstId)
      ? 'b25'
      : JET_PLANES.has(mstId) || type2 === 56 || type2 === 57 || type2 === 58
        ? 'jet'
        : type2 === 53
          ? 'heavy'
          : type2 === 47 || type2 === 49 || type2 === 41
            ? 'land'
            : type2 === 10 || type2 === 11 || type2 === 45
              ? 'seaplane'
              : type2 === 6 || type2 === 48
                ? 'fighter'
                : 'attacker'

/** 舰队航空战里会飞出去的机种：舰战、舰爆、舰攻、水侦、水爆、水战、喷气机（舰侦、观测机、联络机、飞行艇不算） */
const FLEET_FLYING_TYPES = new Set([6, 7, 8, 10, 11, 45, 56, 57, 58])

/** 我方舰队实际带出去的一类飞机：剪影与架数 */
export interface FleetPlane {
  readonly sprite: PlaneSprite
  readonly count: number
}

/** 把我方舰队身上的飞机（装备 id、种别、搭载架数）按剪影归成几类，只算会飞出去的机种 */
export const fleetPlanesOf = (items: readonly { mstId: number; type2: number; count: number }[]): FleetPlane[] => {
  const by = new Map<PlaneSprite, number>()
  for (const { mstId, type2, count } of items) {
    if (!FLEET_FLYING_TYPES.has(type2) || !(count > 0)) continue
    const sprite = planeSpriteOf(type2, mstId)
    by.set(sprite, (by.get(sprite) ?? 0) + count)
  }
  return [...by].map(([sprite, count]) => ({ sprite, count }))
}

/** n 架飞机各画什么：按各类架数的比例分（最大余数法），多的那类排前面（长机、头一队）；没有就不指定（按那一边的默认贴图） */
export const fleetSpritesOf = (planes: readonly FleetPlane[], n: number): (PlaneSprite | undefined)[] => {
  const total = planes.reduce((sum, p) => sum + p.count, 0)
  if (!(total > 0) || n <= 0) return Array.from({ length: Math.max(0, n) }, () => undefined)
  const sorted = [...planes].sort((a, b) => b.count - a.count)
  const quota = sorted.map((p) => (p.count / total) * n)
  const seats = quota.map(Math.floor)
  const order = quota.map((q, i) => [q - Math.floor(q), i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1])
  for (let k = 0, left = n - seats.reduce((a, b) => a + b, 0); k < left; k++) seats[order[k][1]] += 1
  return sorted.flatMap((p, i) => Array.from({ length: seats[i] }, () => p.sprite))
}

export interface AirSideShip {
  readonly stype: number
  /** 主数据说能装舰战（MasterShip.fighterCapable） */
  readonly fighterCapable: boolean
  /** 实际带着的装备的种别（api_type[2]） */
  readonly equipTypes: readonly number[]
}

/** 舰载机的装备种别：舰战、舰爆、舰攻、喷气战斗机、喷气战斗轰炸机、喷气攻击机 */
const CARRIER_PLANE_TYPES = new Set([6, 7, 8, 56, 57, 58])

/**
 * 这一边飞舰载机还是水侦：有空母系、有能装舰战的舰（伊势改二、秋津丸这类，主数据说了算），
 * 或者实际带着舰载机（深海レ级这类，主数据里装不了舰战、报文里却带着），就是舰载机；都没有就画成水侦
 */
export const airCraftOf = (ships: readonly AirSideShip[]): AirCraft =>
  ships.some((s) => isCarrierStype(s.stype) || s.fighterCapable || s.equipTypes.some((t) => CARRIER_PLANE_TYPES.has(t))) ? 'carrier' : 'seaplane'

/** 陆航一波（战斗报文 api_air_base_attack / api_air_base_injection 的一项） */
export interface AirBaseWave {
  /** 各中队的剪影（planeSpriteOf），最多四个 */
  readonly squadrons: readonly PlaneSprite[]
  /** 我方参战架数（stage1）与被打下的架数（stage1＋stage2） */
  readonly count: number
  readonly lost: number
  /** 敌方迎击机架数与被打下的架数（stage1） */
  readonly interceptors: number
  readonly interceptorsLost: number
}

/** 陆航一波最多几个中队 */
const MAX_SQUADRONS = 4

/**
 * 陆航那一波打完游戏弹的横幅（wikiwiki「基地航空隊」）：按全部中队算生存率（舰战、侦察机也算），
 * 不到 40% 弹「攻撃機未帰還機多数!」、不到 25%「攻撃隊被害甚大!」、0%「攻撃隊全滅!」，40% 以上不弹。
 * 横幅文字不在报文里，是游戏拿这一波的架数自己算的；这里用同一份数：起飞架数（stage1 f_count，与四个中队的架数之和对得上）
 * 减去空战（stage1）与对空炮火（stage2）打下的。wiki 没写对空炮火算不算，按「没回来的就不算生存」算进去
 */
export type AirBaseBanner = 'none' | 'missing' | 'severe' | 'annihilated'
export const airBaseBannerOf = (count: number, lost: number): AirBaseBanner => {
  if (!(count > 0)) return 'none'
  const survival = (count - lost) / count
  return survival <= 0 ? 'annihilated' : survival < 0.25 ? 'severe' : survival < 0.4 ? 'missing' : 'none'
}
/** 各档横幅打下几成中队：不弹横幅不打下，未归还多数一半，被害甚大四分之三，全灭全部 */
const BANNER_DOWNED_SHARE: Record<AirBaseBanner, number> = { none: 0, missing: 0.5, severe: 0.75, annihilated: 1 }

/**
 * 陆航一波怎么演：按游戏那一波打完弹的横幅（airBaseBannerOf）打下几个中队（先打殿后的，再下、上、长机）——
 * 他定「那个基地航空队被害甚大这些kuma可以收到吗？可以收到的话可以用这个来定基地航空队的战损」；
 * 有敌方迎击机时敌机迎面上来（至少两架），被打下的都由对面那架打下，敌机自己有损失就被我方没中弹的那架打下一架；
 * 没有迎击机时损失只能是对空炮火打的，中弹处炸开几团高射炮烟
 */
export const airBaseWavePlan = (wave: AirBaseWave): { downed: number[]; foeSlots: number[]; foeDowned: number[] } => {
  const n = Math.min(MAX_SQUADRONS, wave.squadrons.length)
  const share = BANNER_DOWNED_SHARE[airBaseBannerOf(wave.count, wave.lost)]
  const downed = [3, 2, 1, 0].filter((i) => i < n).slice(0, Math.round(n * share))
  if (wave.interceptors <= 0) return { downed, foeSlots: [], foeDowned: [] }
  const foeSlots = [...new Set([...downed, ...[1, 2, 0, 3].filter((i) => i < n)])].slice(0, Math.min(n, Math.max(2, downed.length)))
  const shooter = wave.interceptorsLost > 0 ? foeSlots.find((i) => !downed.includes(i)) : undefined
  return { downed, foeSlots, foeDowned: shooter == null ? [] : [shooter] }
}

export interface AirFrame {
  readonly offset: number
  readonly x: number
  readonly y: number
  /** 朝向（deg，0＝机头朝右） */
  readonly rotate: number
  readonly scale: number
  readonly opacity: number
}

export interface AirActor {
  readonly kind: AirActorKind
  /** 飞机与它的影子属于哪一边（按那一边的贴图画）；曳光弹、火星、烟没有 */
  readonly side?: AirSide
  /** 这一架自己的剪影（陆航按中队、我方舰队按实际带的飞机）；不写就按它那一边的默认贴图 */
  readonly sprite?: PlaneSprite
  /** MVP 的奖励星画哪一国的（star） */
  readonly emblem?: MvpEmblem
  /** 小牌子（chip）上的图标与文字：资源或道具图标、「+N」「−N」 */
  readonly icon?: AirIcon
  readonly text?: string
  /** 从动画开始算起几时出场（ms） */
  readonly delay: number
  readonly duration: number
  readonly frames: readonly AirFrame[]
}

export interface AirRaidPlan {
  /** 舰队航空战那一档；只有陆航、舰队没有航空战时为 null */
  readonly tier: AirTier | null
  readonly actors: readonly AirActor[]
  /** 最后一个演员退场的时刻（ms）：到点撤掉整层 */
  readonly totalMs: number
}

export interface AirStage {
  /** 列表宽、高（px） */
  readonly width: number
  readonly height: number
}

type Slots = readonly (readonly [number, number])[]

const frame = (offset: number, x: number, y: number, rotate = 0, scale = 1, opacity = 1): AirFrame => ({ offset, x, y, rotate, scale, opacity })
const own = (sprite?: PlaneSprite) => (sprite ? { sprite } : {})
const MARGIN = 60
/** 影子落在飞机右下多远（px，按屏幕方向，不跟机身转） */
const SHADOW_DX = 7
const SHADOW_DY = 11
/** 一队飞过整块列表要多久（ms） */
const FLIGHT_MS = 1450
/** V 字编队的槽位：[比长机靠后几 px, 上下错几 px]；敌我共用，敌方朝左飞，「靠后」就是靠右。僚机比长机晚 40ms 出场 */
const V_SLOTS: Slots = [
  [0, 0],
  [30, -18],
  [30, 18],
]
const SLOT_LAG_MS = 40

/** 一架飞机直线掠过：机头朝运动方向，进出场淡入淡出，中途轻轻上下浮 */
const pass = (kind: AirSide, delay: number, duration: number, x0: number, y0: number, x1: number, y1: number, bob = 2.5, sprite?: PlaneSprite): AirActor => {
  const rotate = (Math.atan2(y1 - y0, x1 - x0) * 180) / Math.PI
  const at = (k: number, dy = 0, opacity = 1) => frame(k, x0 + (x1 - x0) * k, y0 + (y1 - y0) * k + dy, rotate, 1, opacity)
  return { kind, side: kind, ...own(sprite), delay, duration, frames: [at(0, 0, 0), at(0.1, -bob), at(0.5, bob), at(0.9, -bob), at(1, 0, 0)] }
}

/** 一架飞机连同它的影子（影子先排，画在飞机下面）：影子同一条航线，按屏幕方向错到右下、淡一些 */
const planePass = (kind: AirSide, delay: number, duration: number, x0: number, y0: number, x1: number, y1: number, bob?: number, sprite?: PlaneSprite): AirActor[] => {
  const plane = pass(kind, delay, duration, x0, y0, x1, y1, bob, sprite)
  const shadow: AirActor = {
    kind: 'shadow',
    side: kind,
    ...own(sprite),
    delay,
    duration,
    frames: plane.frames.map((f) => frame(f.offset, f.x + SHADOW_DX, f.y + SHADOW_DY, f.rotate, 0.92, f.opacity)),
  }
  return [shadow, plane]
}

/** 我方一队（V 字，size 架：长机、上僚机、下僚机依次取）从左往右飞过；sprites：各架的剪影 */
const allyFlight = (stage: AirStage, y: number, delay: number, duration: number, size: number, sprites: readonly (PlaneSprite | undefined)[]): AirActor[] =>
  V_SLOTS.slice(0, size).flatMap(([back, dy], i) =>
    planePass('ally', delay + i * SLOT_LAG_MS, duration, -MARGIN - back, y + dy, stage.width + MARGIN - back, y + dy, undefined, sprites[i]),
  )

/** 敌队比我队往下错半个间距：两队对穿时从彼此的缝里穿过去 */
const FOE_LANE_OFFSET = 9
/** 最后一发打中时两机还隔多远（px）：在交错之前 */
const HIT_GAP = 36
/** 三发曳光弹的间隔与每发飞多久（ms）：最后一发落到就是中弹那一刻 */
const TRACER_GAP_MS = 40
const TRACER_MS = 120
/** 中弹后掉多久（ms） */
const FALL_MS = 720

type PathPoint = [offset: number, x: number, y: number, rotate: number, scale: number, opacity: number]

/**
 * 被打下的一架：从 x0 出场、朝 dir（1 往右、-1 往左）直飞，tHit 那一刻在 hitX 中弹一闪；
 * 之后惯性往前、越来越慢，打着转往下掉、越变越小，拖一串黑烟淡出；影子随高度掉下来收拢到机身下
 */
const downedPlane = (side: AirSide, delay: number, x0: number, y: number, dir: 1 | -1, tHit: number, v: number, sprite?: PlaneSprite): AirActor[] => {
  const hitX = x0 + dir * v * (tHit - delay)
  const dur = tHit - delay + FALL_MS
  const kHit = (tHit - delay) / dur
  const heading = dir > 0 ? 0 : 180
  // 中弹后第 k（0～1）段：往前的速度从 v 匀减到原来的两成，往下偏 26px
  const fall = (k: number): [number, number] => [hitX + dir * v * FALL_MS * (k - 0.4 * k * k), y + 26 * k]
  const after = (k: number, spin: number, scale: number, opacity: number): PathPoint => {
    const [x, yy] = fall(k)
    return [kHit + (1 - kHit) * k, x, yy, heading + dir * spin, scale, opacity]
  }
  const path: PathPoint[] = [
    [0, x0, y, heading, 1, 0],
    [kHit * 0.1, x0 + (hitX - x0) * 0.1, y, heading, 1, 1],
    [kHit, hitX, y, heading, 1, 1],
    after(0.35, 160, 0.75, 0.95),
    after(0.7, 330, 0.5, 0.7),
    after(1, 480, 0.3, 0),
  ]
  const lift = (k: number) => (k <= kHit ? 1 : Math.max(0, 1 - (k - kHit) / (1 - kHit)))
  const actors: AirActor[] = [
    { kind: 'shadow', side, ...own(sprite), delay, duration: dur, frames: path.map(([k, x, yy, r, sc, o]) => frame(k, x + SHADOW_DX * lift(k), yy + SHADOW_DY * lift(k), r, sc * 0.92, o * 0.9)) },
    // 被打下的那架不拖尾迹：打转时尾迹跟着转会甩出乱线，中弹后由黑烟接替
    { kind: side === 'ally' ? 'ally-downed' : 'foe-downed', side, ...own(sprite), delay, duration: dur, frames: path.map(([k, x, yy, r, sc, o]) => frame(k, x, yy, r, sc, o)) },
    { kind: 'spark', delay: tHit, duration: 300, frames: [frame(0, hitX, y, 0, 0.4, 1), frame(1, hitX + dir * 6, y, 0, 1.9, 0)] },
  ]
  for (let n = 0; n < 4; n++) {
    const k = 0.15 + n * 0.22
    const [x, yy] = fall(k)
    actors.push({ kind: 'puff', delay: tHit + FALL_MS * k, duration: 560, frames: [frame(0, x, yy, 0, 0.35, 0.75), frame(1, x - dir * 6, yy - 4, 0, 1.5, 0)] })
  }
  return actors
}

interface Encounter {
  /** 我方长机的航线与出场时刻 */
  readonly y: number
  readonly delay: number
  readonly slots: Slots
  /** 这几个槽位对面有一架敌机迎面飞来 */
  readonly foeSlots: readonly number[]
  /** 被打下的槽位：对面有敌机的由它打下，没有的是对空炮火打下 */
  readonly allyDowned: readonly number[]
  readonly foeDowned: readonly number[]
  /** 我方各槽的剪影；不给就按我方那一边的默认贴图 */
  readonly allySprites?: readonly (PlaneSprite | undefined)[]
}

/** 被对空炮火打下的那几架在哪中弹：列表右半边，几架错开 */
const FLAK_HIT_AT = [0.58, 0.68, 0.5, 0.76]

/**
 * 迎击：我方一队从左往右、敌方从右往左迎面对穿，同一槽位的两架相对。被打下的由对面那架在交错前连开三发打下（downedPlane）；
 * 我方那一槽对面没有敌机时，是飞到列表右半边被对空炮火打下：中弹前四周炸开两团高射炮烟
 */
const encounter = (stage: AirStage, e: Encounter): AirActor[] => {
  const { width: W } = stage
  const span = W + 2 * MARGIN
  const v = span / FLIGHT_MS
  const actors: AirActor[] = []
  let flak = 0
  e.slots.forEach(([back, dy], i) => {
    const delay = e.delay + i * SLOT_LAG_MS
    const ay = e.y + dy
    const fy = ay + FOE_LANE_OFFSET
    const xa0 = -MARGIN - back
    const xf0 = W + MARGIN + back
    const xa = (t: number) => xa0 + v * (t - delay)
    const xf = (t: number) => xf0 - v * (t - delay)
    // 两架同时出场、相向而飞，间距每毫秒缩 2v：缩到 HIT_GAP 时中弹
    const tHit = delay + (xf0 - xa0 - HIT_GAP) / (2 * v)
    const faced = e.foeSlots.includes(i)
    const lanes = [
      ...(faced ? [{ side: 'foe' as const, x0: xf0, y: fy, dir: -1 as const, at: xf, shooter: xa, shooterY: ay, sprite: undefined }] : []),
      { side: 'ally' as const, x0: xa0, y: ay, dir: 1 as const, at: xa, shooter: xf, shooterY: fy, sprite: e.allySprites?.[i] },
    ]
    for (const { side, x0, y, dir, at, shooter, shooterY, sprite } of lanes) {
      const shot = side === 'ally' ? e.allyDowned.includes(i) : e.foeDowned.includes(i)
      if (!shot) {
        actors.push(...planePass(side, delay, FLIGHT_MS, x0, y, x0 + dir * span, y, side === 'foe' ? 1 : undefined, sprite))
        continue
      }
      if (side === 'ally' && !faced) {
        // 对空炮火：飞到列表右半边中弹，中弹前四周炸开两团高射炮烟
        const hitX = W * FLAK_HIT_AT[flak++ % FLAK_HIT_AT.length]
        const tFlak = delay + (hitX - x0) / v
        actors.push(...downedPlane(side, delay, x0, y, dir, tFlak, v, sprite))
        for (const [dt, ox, oy] of [[-160, 16, -10], [-70, -8, 9]]) {
          actors.push({ kind: 'puff', delay: tFlak + dt, duration: 420, frames: [frame(0, hitX + ox, y + oy, 0, 0.4, 0.9), frame(1, hitX + ox, y + oy, 0, 1.6, 0)] })
        }
        continue
      }
      actors.push(...downedPlane(side, delay, x0, y, dir, tHit, v, sprite))
      // 对面那架连开三发：从它机头飞向这架落弹那一刻的机头
      const fireAt = tHit - TRACER_MS - 2 * TRACER_GAP_MS
      for (let n = 0; n < 3; n++) {
        const t = fireAt + n * TRACER_GAP_MS
        const fx = shooter(t) - dir * 13
        const tx = at(t + TRACER_MS) + dir * 4
        const rotate = (Math.atan2(y - shooterY, tx - fx) * 180) / Math.PI
        actors.push({ kind: 'tracer', delay: t, duration: TRACER_MS, frames: [frame(0, fx, shooterY, rotate, 1, 0.95), frame(1, tx, y, rotate, 1, 0.3)] })
      }
    }
  })
  return actors
}

/** 舰队那一出的迎击：敌我各一队 V 字三架对穿 */
const dogfight = (stage: AirStage, downed: { readonly ally: readonly number[]; readonly foe: readonly number[] }, sprites: readonly (PlaneSprite | undefined)[]): AirActor[] =>
  encounter(stage, { y: stage.height * 0.5, delay: 0, slots: V_SLOTS, foeSlots: [0, 1, 2], allyDowned: downed.ally, foeDowned: downed.foe, allySprites: sprites })

/** 单画面飞机上限（他定「设定单画面飞机上限，如果种类很多就随机选择」）：同一趟里我方、敌机各最多几架；窄框更少 */
export const ALLY_CAP = 9
export const FOE_CAP = 4
export const COMPACT_ALLY_CAP = 6
export const COMPACT_FOE_CAP = 3

/** 同一战每次看都一样的随机数（mulberry32） */
const seededRandom = (seed: number): (() => number) => {
  let a = seed >>> 0 || 1
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** 从 pool 里随机抽 n 个（不放回），留下的保持原来的先后 */
const sample = <T>(pool: readonly T[], n: number, random: () => number): T[] => {
  if (pool.length <= n) return [...pool]
  const idx = pool.map((_, i) => i)
  for (let i = idx.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[idx[i], idx[j]] = [idx[j], idx[i]]
  }
  return idx
    .slice(0, n)
    .sort((x, y) => x - y)
    .map((i) => pool[i])
}

/** 同一趟里的一架我方飞机：剪影、会不会被打下、被打下的话是敌机打的（否则是对空炮火） */
interface PassPlane {
  readonly sprite?: PlaneSprite
  readonly downed: boolean
  readonly byFighter: boolean
}

/** 上限内抽我方飞机：被打下的与没被打下的按比例各抽（有被打下的至少留一架）；种类多时谁出场是随机的 */
const capPlanes = (pool: readonly PassPlane[], cap: number, random: () => number): PassPlane[] => {
  if (pool.length <= cap) return [...pool]
  const downed = pool.filter((p) => p.downed)
  const alive = pool.filter((p) => !p.downed)
  const keep = downed.length ? Math.min(downed.length, cap, Math.max(1, Math.round((cap * downed.length) / pool.length))) : 0
  return [...sample(alive, cap - keep, random), ...sample(downed, keep, random)]
}

/** 同一趟的阵型：几架飞机排成 ⌈n/3⌉ 队 V 字，各队上下错开、往后错一点；槽位 [比长机靠后几 px, 相对列表中线上下错几 px] */
const passSlots = (stage: AirStage, n: number): (readonly [number, number])[] => {
  const lanes = Math.max(1, Math.ceil(n / 3))
  const gap = Math.min(56, stage.height * 0.25)
  return Array.from({ length: n }, (_, i) => {
    const lane = Math.floor(i / 3)
    const [back, dy] = V_SLOTS[i % 3]
    return [back + lane * 40, dy + (lane - (lanes - 1) / 2) * gap] as const
  })
}

/** 舰队那一出我方几架：空确九架（窄框六架、水侦三架），空优三架（水侦两架），对穿的三档一队三架 */
const fleetCountOf = (tier: AirTier | null, seaplane: boolean, allyCap: number): number =>
  tier === 'supremacy' ? (seaplane ? 3 : allyCap) : tier === 'superiority' ? (seaplane ? 2 : 3) : tier ? 3 : 0
/** 舰队那一出我方被打下几架：空劣一架、空丧两架、空均一架（空均另打下敌机一架） */
const fleetDownedOf = (tier: AirTier | null): number => (tier === 'incapability' ? 2 : tier === 'denial' || tier === 'parity' ? 1 : 0)

/**
 * 一次动画（他定「把整个航空判定流程压缩成一次动画」）：舰队那一出、陆航各波、友军航空的飞机合成同一趟一起从左飞过，
 * 敌机一起迎上来。我方：舰队按制空那一档出几架、打下几架（敌机打的），陆航每个中队一架、按横幅打下（有迎击机是敌机打的，没有是对空炮火），
 * 友军航空三架；超出 ALLY_CAP 时按比例随机抽。敌机：对穿的三档来三架、有迎击机的陆航再来两架，最多 FOE_CAP；
 * 被敌机打下的那几架各有一架迎面的，余下的随机分到别的槽；空均、陆航迎击机有损失时各打下一架敌机
 */
const onePass = (stage: AirStage, tier: AirTier | null, o: AirRaidOptions): AirActor[] => {
  const compact = isCompactStage(stage)
  const allyCap = compact ? COMPACT_ALLY_CAP : ALLY_CAP
  const foeCap = compact ? COMPACT_FOE_CAP : FOE_CAP
  const random = seededRandom(o.seed ?? 1)
  const waves = o.waves ?? []
  const fleetCount = fleetCountOf(tier, o.allyCraft === 'seaplane', allyCap)
  const fleetDowned = fleetDownedOf(tier)
  const pool: PassPlane[] = [
    ...fleetSpritesOf(o.allyPlanes ?? [], fleetCount).map((sprite, i) => ({ sprite, downed: i >= fleetCount - fleetDowned, byFighter: true })),
    ...waves.flatMap((wave) => {
      const { downed } = airBaseWavePlan(wave)
      return wave.squadrons.slice(0, MAX_SQUADRONS).map((sprite, i) => ({ sprite, downed: downed.includes(i), byFighter: wave.interceptors > 0 }))
    }),
    ...(o.friendlyAir ? Array.from({ length: 3 }, () => ({ downed: false, byFighter: false })) : []),
  ]
  const planes = capPlanes(pool, allyCap, random)
  // 被打下的放到僚机位（每队的二、三号），长机尽量是没中弹的
  const slots = passSlots(stage, planes.length)
  const downedQueue = planes.filter((p) => p.downed)
  const aliveQueue = planes.filter((p) => !p.downed)
  const placed = slots.map((_, i) => (i % 3 !== 0 && downedQueue.length) || !aliveQueue.length ? downedQueue.shift()! : aliveQueue.shift()!)
  const allyDowned = placed.flatMap((p, i) => (p.downed ? [i] : []))
  const dogfight = tier === 'parity' || tier === 'denial' || tier === 'incapability'
  const intercepted = waves.some((wave) => wave.interceptors > 0)
  const foeWanted = Math.min(foeCap, (dogfight ? 3 : 0) + (intercepted ? 2 : 0))
  const mustFace = placed.flatMap((p, i) => (p.downed && p.byFighter ? [i] : [])).slice(0, foeCap)
  const others = sample(placed.map((_, i) => i).filter((i) => !mustFace.includes(i)), Math.max(0, foeWanted - mustFace.length), random)
  const foeSlots = [...mustFace, ...others].sort((x, y) => x - y)
  const foeDownedWanted = (tier === 'parity' ? 1 : 0) + (waves.some((wave) => wave.interceptors > 0 && wave.interceptorsLost > 0) ? 1 : 0)
  const foeDowned = foeSlots.filter((i) => !placed[i].downed).slice(0, foeDownedWanted)
  return encounter(stage, { y: stage.height * 0.5, delay: 0, slots, foeSlots, allyDowned, foeDowned, allySprites: placed.map((p) => p.sprite) })
}

/**
 * 舰队那一出：空确、空优我方飞过，空均、空劣、空丧敌我对穿；我方是水侦时空确空优只飞几架。
 * 我方各架的剪影按实际带出去的飞机按比例分（fleetSpritesOf），多的那类当长机、排头一队
 */
/** 编队列表窄于这个宽度（px）就是窄框：减量、缩小 */
export const COMPACT_STAGE_WIDTH = 600
export const isCompactStage = (stage: AirStage): boolean => stage.width < COMPACT_STAGE_WIDTH
const fleetActors = (tier: AirTier | null, stage: AirStage, seaplane: boolean, planes: readonly FleetPlane[]): AirActor[] => {
  const H = stage.height
  const sprites = (n: number) => fleetSpritesOf(planes, n)
  if (tier === 'superiority') {
    const size = seaplane ? 2 : 3
    return allyFlight(stage, H * 0.5, 0, 1500, size, sprites(size))
  }
  if (tier === 'supremacy') {
    if (seaplane) return allyFlight(stage, H * 0.5, 0, FLIGHT_MS, 3, sprites(3))
    if (isCompactStage(stage)) {
      const c = sprites(6)
      return [...allyFlight(stage, H * 0.32, 0, FLIGHT_MS, 3, c.slice(0, 3)), ...allyFlight(stage, H * 0.62, 200, FLIGHT_MS, 3, c.slice(3, 6))]
    }
    const s = sprites(9)
    return [
      ...allyFlight(stage, H * 0.28, 0, FLIGHT_MS, 3, s.slice(0, 3)),
      ...allyFlight(stage, H * 0.66, 200, FLIGHT_MS, 3, s.slice(3, 6)),
      ...allyFlight(stage, H * 0.47, 420, FLIGHT_MS, 3, s.slice(6, 9)),
    ]
  }
  if (tier === 'denial') return dogfight(stage, { ally: [2], foe: [] }, sprites(3))
  if (tier === 'incapability') return dogfight(stage, { ally: [1, 2], foe: [] }, sprites(3))
  if (tier === 'parity') return dogfight(stage, { ally: [2], foe: [1] }, sprites(3))
  return []
}

/** 支援舰队打的是航空支援还是炮击（雷击）支援 */
export type SupportKind = 'air' | 'shelling'

/** 对空 CI 的曳光最高升多少（px，从行中线往上）、往右打多远：只在自己那一行里（行中线往上 24px 就到行顶） */
const AA_RISE_PX = [14, 20] as const
const AA_REACH_PX = 160

/**
 * 对空 CI（他定「对空ci只用像游戏里面的那样简单不超过或者仅超过少量自身格子就可以了」）：
 * 那一行（y）从左段朝右上连打五发短曳光，最高只升 14～20px、往右不出 AA_REACH_PX；每发打到头炸开一小团炮烟、一闪，最多比行顶高出几像素
 */
const aaCutinFlak = (stage: AirStage, y: number, start: number): AirActor[] => {
  const x0 = stage.width * 0.3
  const actors: AirActor[] = []
  for (let n = 0; n < 5; n++) {
    const tx = x0 + 36 + ((AA_REACH_PX - 36) * n) / 4
    const ty = y - AA_RISE_PX[n % 2]
    const t = start + n * 90
    const rotate = (Math.atan2(ty - y, tx - x0) * 180) / Math.PI
    actors.push({ kind: 'tracer', delay: t, duration: 160, frames: [frame(0, x0, y, rotate, 0.7, 0.95), frame(1, tx, ty, rotate, 0.7, 0.4)] })
    actors.push({ kind: 'puff', delay: t + 150, duration: 420, frames: [frame(0, tx, ty, 0, 0.4, 0.85), frame(1, tx + 2, ty - 2, 0, 1.2, 0)] })
    actors.push({ kind: 'spark', delay: t + 150, duration: 220, frames: [frame(0, tx, ty, 0, 0.4, 1), frame(1, tx, ty, 0, 1.2, 0)] })
  }
  return actors
}

/**
 * 炮击支援的一发（他定「改成跟游戏里面很像的从我方上方打向敌人的弹道」）：从列表左上方外面进来，先平着、再越来越陡地往右下落，
 * 打向右边列表外的敌人；机头（弹头）顺着弹道转，往下落时略缩（越低越小）。i 是第几发（0～5）：起点越往右、落点越往下
 */
const shellArc = (stage: AirStage, i: number, start: number): AirActor => {
  const { width: W, height: H } = stage
  const x0 = W * (0.04 + 0.05 * i)
  const y0 = -12
  const x1 = W + 24
  const y1 = H * (0.25 + 0.1 * i)
  const cx = W * 0.72
  const cy = y0 + 6
  const at = (k: number): AirFrame => {
    const u = 1 - k
    const x = u * u * x0 + 2 * u * k * cx + k * k * x1
    const y = u * u * y0 + 2 * u * k * cy + k * k * y1
    const dx = 2 * u * (cx - x0) + 2 * k * (x1 - cx)
    const dy = 2 * u * (cy - y0) + 2 * k * (y1 - cy)
    return frame(k, x, y, (Math.atan2(dy, dx) * 180) / Math.PI, 1 - 0.15 * k, k === 1 ? 0.6 : 1)
  }
  return { kind: 'shell', delay: start + i * 70, duration: 560, frames: [0, 0.25, 0.5, 0.75, 1].map(at) }
}

/** 支援舰队到场：航空支援一队三架快速掠过列表上方；炮击（雷击）支援六发炮弹沿弹道从左上方打向右边的敌人 */
const supportPass = (stage: AirStage, kind: SupportKind, start: number): AirActor[] => {
  if (kind === 'air') return allyFlight(stage, stage.height * 0.16, start, 1000, 3, [])
  return Array.from({ length: 6 }, (_, i) => shellArc(stage, i, start))
}

export interface AirRaidOptions {
  /** 我方舰队飞的是舰载机还是水侦（水侦时空确空优少飞几架）；默认舰载机 */
  readonly allyCraft?: AirCraft
  /** 我方舰队实际带出去的飞机（fleetPlanesOf）：定我方各架的剪影；不给就按默认贴图 */
  readonly allyPlanes?: readonly FleetPlane[]
  /** 这一战的陆航各波：与舰队那一出合成同一趟 */
  readonly waves?: readonly AirBaseWave[]
  /** 打出对空 CI 的那一行的中线（px，列表里）；没有就不打 */
  readonly aaCutinY?: number
  /** 支援舰队到场 */
  readonly support?: SupportKind
  /** 友军舰队的航空攻击（api_friendly_kouku）：并进同一趟 */
  readonly friendlyAir?: boolean
  /** 抽飞机用的种子：同一战每次看都一样 */
  readonly seed?: number
}

/** 舰队那一出开演后多久打对空 CI、多久支援舰队到场（ms）：对空 CI 迎着敌机打，支援跟在航空战后面 */
const AA_CUTIN_AFTER_MS = 250
const SUPPORT_AFTER_MS = 900

/**
 * 这一战开场在这块列表上演什么：有陆航或友军航空时与舰队那一出合成同一趟（onePass），只有舰队时照原来的编队（fleetActors）；
 * 对空 CI 跟着这一趟、支援舰队跟在后面（tier 为 null 且没有陆航、友军航空＝没有航空战，支援直接来）
 */
export const airRaidPlan = (tier: AirTier | null, stage: AirStage, options: AirRaidOptions = {}): AirRaidPlan => {
  const merged = (options.waves?.length ?? 0) > 0 || !!options.friendlyAir
  const air = merged ? onePass(stage, tier, options) : fleetActors(tier, stage, options.allyCraft === 'seaplane', options.allyPlanes ?? [])
  const flak = tier && options.aaCutinY != null ? aaCutinFlak(stage, options.aaCutinY, AA_CUTIN_AFTER_MS) : []
  const support = options.support ? supportPass(stage, options.support, tier || merged ? SUPPORT_AFTER_MS : 0) : []
  const actors = [...air, ...flak, ...support]
  const totalMs = actors.reduce((max, a) => Math.max(max, a.delay + a.duration), 0)
  return { tier, actors, totalMs }
}

export interface NightOpeningOptions {
  /** 我方打照明弹的那一行的中线（px，列表里）：从这里抛出去；没打就不抛 */
  readonly flareY?: number
  /** 敌方打了照明弹：从列表右边缘外丢进来 */
  readonly enemyFlare?: boolean
  /** 我方夜侦触接 */
  readonly contact?: boolean
  /** 友军舰队到场：友军航空＝air，友军炮击＝shelling */
  readonly friendly?: SupportKind
  /** 夜战支援 */
  readonly support?: SupportKind
}

/** 夜战开场至少演多久（ms）：什么都没有时也要看得出暗下来又亮回去 */
const NIGHT_MIN_MS = 1000
/** 暗下来与亮回去各用多久（ms） */
const VEIL_IN_MS = 250
const VEIL_OUT_MS = 300

/**
 * 敌方照明弹（维护者 2026-12-02：「敌方照明弹同理也是从框外丢过来的」）：从列表右边缘外丢进来，
 * 划一道往左的弧到我方上空（行宽 66%、列表高 20% 处，不过顶边）炸开一片光，再慢慢往下坠着淡出
 */
const flareIncoming = (width: number, height: number, delay: number): AirActor[] => {
  const ARRIVE = 0.4
  const DUR = 1300
  const bx = width * 0.66
  const by = Math.max(14, height * 0.2)
  const sx = width + 24
  const sy = Math.max(by + 20, height * 0.42)
  return [
    { kind: 'flare-glow', delay: delay + DUR * ARRIVE, duration: 900, frames: [frame(0, bx, by, 0, 0.3, 0), frame(0.25, bx, by + 2, 0, 1.2, 0.9), frame(0.7, bx, by + 6, 0, 1.6, 0.7), frame(1, bx, by + 10, 0, 1.7, 0)] },
    {
      kind: 'flare',
      delay,
      duration: DUR,
      frames: [
        frame(0, sx, sy, 0, 0.9, 1),
        frame(ARRIVE * 0.5, bx + (sx - bx) * 0.4, by - 8, 0, 1, 1),
        frame(ARRIVE, bx, by, 0, 1, 1),
        frame(0.8, bx - 2, by + 7, 0, 1, 1),
        frame(1, bx - 3, by + 12, 0, 0.8, 0),
      ],
    },
  ]
}

/** 我方照明弹往右上抛出去要多久、漏进来的泛光演多久（ms） */
const FLARE_THROW_MS = 620
const FLARE_LEAK_MS = 1100

/**
 * 我方照明弹（维护者 2026-12-02：「照明弹的动画改成目标舰投到画面右侧的外面，然后有一个漏进来的泛光特效」）：
 * 从打照明弹的那一行往右上抛出去，飞出列表右边缘（整层裁在列表里，飞出去就看不见了），最多比那一行高出 56px、不过顶边；
 * 在右边缘外炸开，一片泛光从右边缘漏进来，闪两下再淡掉
 */
const flareThrow = (x: number, y: number, width: number, delay: number): AirActor[] => {
  const peakY = Math.max(10, y - 56)
  const exitX = width + 24
  const exitY = peakY + 6
  return [
    {
      kind: 'flare',
      delay,
      duration: FLARE_THROW_MS,
      frames: [frame(0, x, y, 0, 0.6, 1), frame(0.55, x + (exitX - x) * 0.55, peakY, 0, 1, 1), frame(1, exitX, exitY, 0, 0.9, 1)],
    },
    {
      kind: 'flare-leak',
      delay: delay + FLARE_THROW_MS * 0.9,
      duration: FLARE_LEAK_MS,
      frames: [
        frame(0, exitX + 6, exitY, 0, 0.6, 0),
        frame(0.18, exitX + 6, exitY, 0, 1, 0.95),
        frame(0.38, exitX + 6, exitY + 2, 0, 1.04, 0.7),
        frame(0.55, exitX + 6, exitY + 3, 0, 1.08, 0.88),
        frame(1, exitX + 6, exitY + 6, 0, 1.15, 0),
      ],
    },
  ]
}

/**
 * 夜战开场：整块列表先暗下来（VEIL_IN_MS），各样东西演完再亮回去（VEIL_OUT_MS）；
 * 我方照明弹从那一行抛出列表右边缘、泛光从右边漏进来，敌方照明弹从右边缘外丢进来、在我方上空炸开，夜侦慢慢掠过上方，友军、夜战支援跟在后面
 */
export const nightOpeningPlan = (stage: AirStage, o: NightOpeningOptions = {}): AirRaidPlan => {
  const { width: W, height: H } = stage
  const parts: AirActor[] = []
  if (o.flareY != null) parts.push(...flareThrow(W * 0.3, o.flareY, W, 200))
  if (o.enemyFlare) parts.push(...flareIncoming(W, H, 350))
  if (o.contact) parts.push(...planePass('ally', 300, 1800, -MARGIN, H * 0.12, W + MARGIN, H * 0.12, 1.5, 'seaplane'))
  if (o.friendly) parts.push(...supportPass(stage, o.friendly, 700))
  if (o.support) parts.push(...supportPass(stage, o.support, o.friendly ? 1000 : 700))
  const total = Math.max(NIGHT_MIN_MS, parts.reduce((max, a) => Math.max(max, a.delay + a.duration), 0) + 200)
  const veil: AirActor = {
    kind: 'night-veil',
    delay: 0,
    duration: total,
    frames: [frame(0, 0, 0, 0, 1, 0), frame(VEIL_IN_MS / total, 0, 0, 0, 1, 1), frame(1 - VEIL_OUT_MS / total, 0, 0, 0, 1, 1), frame(1, 0, 0, 0, 1, 0)],
  }
  // 暗幕画在最底下，照明弹的光与飞机都在它上面
  return { tier: null, actors: [veil, ...parts], totalMs: total }
}

/** 两个 MVP（联合舰队主力、护卫各一个）前后错开多久（ms） */
const MVP_GAP_MS = 180

/**
 * MVP 的奖励星（他定「MVP根据每个国家的设计不一样的“奖励星”，比如美国的是战斗之星」），按国籍（shared/ship-nationality 的编号）：
 * 日本樱花（海军樱纹）、德国铁十字、意大利意大利之星、美国战斗之星（铜色五角星）、英国巴斯勋章八角星、法国荣誉军团五臂分叉星、
 * 苏联红星、泰国金色六角星、挪威战争十字、瑞典北极星（蓝底白星）、荷兰威廉勋章马耳他十字、澳大利亚联邦七角星；判不出国籍的是金色闪星
 */
export type MvpEmblem =
  | 'sakura'
  | 'iron-cross'
  | 'stella'
  | 'battle-star'
  | 'bath-star'
  | 'legion'
  | 'red-star'
  | 'thai-star'
  | 'war-cross'
  | 'polar-star'
  | 'william-cross'
  | 'commonwealth-star'
  | 'sparkle'
const EMBLEM_BY_NATION: Readonly<Record<number, MvpEmblem>> = {
  1: 'sakura',
  2: 'iron-cross',
  3: 'stella',
  4: 'battle-star',
  5: 'bath-star',
  6: 'legion',
  7: 'red-star',
  8: 'thai-star',
  9: 'war-cross',
  10: 'polar-star',
  11: 'william-cross',
  12: 'commonwealth-star',
}
export const mvpEmblemOf = (nationalityId: number): MvpEmblem => EMBLEM_BY_NATION[nationalityId] ?? 'sparkle'

/** MVP：rows 里每一行（中线 px）一道金光从左扫到右，名字一带（列表左段）蹦出四颗那一国的奖励星，微微转着（只转 30°，十字与星的样子认得出）变大再缩没 */
export const mvpPlan = (stage: AirStage, rows: readonly { readonly y: number; readonly emblem?: MvpEmblem }[]): AirRaidPlan => {
  const { width: W } = stage
  const actors: AirActor[] = rows.flatMap(({ y, emblem }, r) => {
    const t0 = r * MVP_GAP_MS
    const sweep: AirActor = { kind: 'mvp-sweep', delay: t0, duration: 900, frames: [frame(0, -80, y, 0, 1, 0), frame(0.15, W * 0.1, y, 0, 1, 1), frame(0.85, W * 0.9, y, 0, 1, 1), frame(1, W + 80, y, 0, 1, 0)] }
    const stars = [
      [0.12, -12],
      [0.2, 10],
      [0.27, -8],
      [0.34, 12],
    ].map(([kx, dy], i): AirActor => {
      const x = W * kx
      return { kind: 'star', emblem: emblem ?? 'sparkle', delay: t0 + 120 + i * 90, duration: 520, frames: [frame(0, x, y + dy, 0, 0.2, 0), frame(0.35, x, y + dy - 4, 15, 1.2, 1), frame(1, x, y + dy - 8, 30, 0.4, 0)] }
    })
    return [sweep, ...stars]
  })
  return { tier: null, actors, totalMs: actors.reduce((max, a) => Math.max(max, a.delay + a.duration), 0) }
}

const planOf = (actors: AirActor[]): AirRaidPlan => ({ tier: null, actors, totalMs: actors.reduce((max, a) => Math.max(max, a.delay + a.duration), 0) })

/** 涡潮：列表中间三圈漩涡转着缩进去，丢的那种资源「−N」从中间飘起淡出 */
export const whirlpoolPlan = (stage: AirStage, loss: { id: number; count: number }): AirRaidPlan => {
  const cx = stage.width * 0.5
  const cy = stage.height * 0.5
  const rings = [0, 1, 2].map((i): AirActor => ({
    kind: 'swirl',
    delay: i * 120,
    duration: 1100,
    frames: [frame(0, cx, cy, 0, 1.6 - i * 0.3, 0), frame(0.25, cx, cy, -150, 1.3 - i * 0.25, 0.8), frame(1, cx, cy, -540, 0.2, 0)],
  }))
  const chip: AirActor = {
    kind: 'chip',
    icon: { kind: 'material', id: loss.id },
    text: `−${loss.count}`,
    delay: 300,
    duration: 1400,
    frames: [frame(0, cx, cy, 0, 0.9, 0), frame(0.15, cx, cy - 8, 0, 1, 1), frame(0.75, cx, cy - 26, 0, 1, 1), frame(1, cx, cy - 32, 0, 1, 0)],
  }
  return planOf([...rings, chip])
}

/** 洋上补给沿哪条竖线送（px，列表左缘） */
const SUPPLY_X = 16

/** 洋上补给：补给舰那一行（fromY）沿左缘往每一艘被补给的舰那一行送三个小点，到了冒一个圈；补给舰自己那一行不送 */
export const supplyPlan = (stage: AirStage, fromY: number, toYs: readonly number[]): AirRaidPlan => {
  const actors: AirActor[] = []
  toYs
    .filter((y) => Math.abs(y - fromY) > 1)
    .forEach((y, j) => {
      const t0 = j * 90
      for (let k = 0; k < 3; k++) {
        actors.push({ kind: 'supply-dot', delay: t0 + k * 60, duration: 500, frames: [frame(0, SUPPLY_X, fromY, 0, 1, 0), frame(0.15, SUPPLY_X, fromY + (y - fromY) * 0.15, 0, 1, 1), frame(1, SUPPLY_X, y, 0, 1, 0.9)] })
      }
      actors.push({ kind: 'pop', delay: t0 + 2 * 60 + 500, duration: 420, frames: [frame(0, SUPPLY_X, y, 0, 0.4, 0.9), frame(1, SUPPLY_X, y, 0, 1.6, 0)] })
    })
  return planOf(actors)
}

/** 资源点：拿到的资源、道具一枚枚从右边飘进旗舰那一行（targetY），带「+N」，前后错开 0.16 秒 */
export const gainsPlan = (stage: AirStage, targetY: number, gains: readonly { kind: 'material' | 'item'; id: number; count: number }[]): AirRaidPlan => {
  const { width: W } = stage
  return planOf(
    gains.map((g, i): AirActor => ({
      kind: 'chip',
      icon: { kind: g.kind, id: g.id },
      text: `+${g.count}`,
      delay: i * 160,
      duration: 1100,
      frames: [frame(0, W + 30, targetY - 18, 0, 1, 0), frame(0.15, W * 0.86, targetY - 14, 0, 1, 1), frame(0.75, W * 0.4, targetY, 0, 1, 1), frame(1, W * 0.32, targetY, 0, 0.9, 0)],
    })),
  )
}

/** 扬陆：带运输装备的那几行（fromYs）各放出一个物资箱，往右边飘走，前后错开 0.12 秒 */
export const landingPlan = (stage: AirStage, fromYs: readonly number[]): AirRaidPlan => {
  const { width: W } = stage
  return planOf(
    fromYs.map((y, i): AirActor => ({
      kind: 'crate',
      delay: i * 120,
      duration: 1000,
      frames: [frame(0, W * 0.3, y, 0, 0.6, 0), frame(0.15, W * 0.36, y - 2, -4, 1, 1), frame(0.8, W * 0.92, y - 8, 6, 1, 1), frame(1, W + 30, y - 10, 8, 1, 0)],
    })),
  )
}

/** 战斗粮食：吃了饭的那几行（rowYs）冒出一个小饭团，弹一下往上飘着淡出，前后错开 0.1 秒 */
export const rationPlan = (stage: AirStage, rowYs: readonly number[]): AirRaidPlan => {
  const x = stage.width * 0.24
  return planOf(
    rowYs.map((y, i): AirActor => ({
      kind: 'onigiri',
      delay: i * 100,
      duration: 900,
      frames: [frame(0, x, y - 4, 0, 0.3, 0), frame(0.25, x, y - 10, 0, 1.2, 1), frame(0.45, x, y - 12, 0, 1, 1), frame(1, x, y - 22, 0, 1, 0)],
    })),
  )
}
