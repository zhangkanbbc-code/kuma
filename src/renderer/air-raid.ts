// 制空动画的画法（编排在 shared/air-raid）：在编队列表上铺一层，按计划生成飞机、影子、曳光弹、中弹火星与黑烟，
// 每个只动 transform 与 opacity，演完整层撤掉。减少动态效果时不演。审片页也直接引这一份
import { airRaidPlan, gainsPlan, isCompactStage, landingPlan, mvpPlan, nightOpeningPlan, rationPlan, supplyPlan, whirlpoolPlan, type AirActor, type AirIcon, type AirBaseWave, type AirCraft, type AirRaidPlan, type AirSide, type AirStage, type AirTier, type FleetPlane, type MvpEmblem, type PlaneSprite, type SupportKind } from '../shared/air-raid'

// 俯视的飞机剪影：机头朝右，编排里按航向转过去（俯视外形上下对称，朝左飞不用翻）；影子是单独跟飞的一份。
// 只做大类上的区别（他定「不需要细分，只用做基础的一些区别」），几件外形特别的单独画：
const PATHS: Record<PlaneSprite, string> = {
  // 战斗机：机身短、梯形主翼靠前
  fighter: 'M4 8.3L18 8.1Q23 8.5 24.5 9Q23 9.5 18 9.9L4 9.7Z M11.5 9L14.5 1.8H16.5L17.5 9L16.5 16.2H14.5Z M4 9L5.5 5H7V13H5.5Z',
  // 攻击机（舰爆、舰攻）：机身长、后掠主翼（没有逐架剪影时的默认样子）
  attacker: 'M2 8.2L19 8Q25 8.4 26 9Q25 9.6 19 10L2 9.8Z M10.5 9L14 0.5H16.5V17.5H14Z M2.5 9L4 4H5.5V14H4Z',
  // 水上机：平直主翼（翼下浮筒另画一层）
  seaplane: 'M2 8.2L19 8Q25 8.4 26 9Q25 9.6 19 10L2 9.8Z M12.5 0.8H16.5V17.2H12.5Z M2.5 9L4 4.5H5.5V13.5H4Z',
  // 双发陆基机（陆攻、陆侦、飞行艇）：长机身、平直宽翼、翼上一对粗短的发动机（实心，和水侦半透明的细浮筒分得开）
  land: 'M1 10.8L27 10.6Q34.5 11.2 36 12Q34.5 12.8 27 13.4L1 13.2Z M14.5 0.6H19.5V23.4H14.5Z M12 4.3H22.5Q25.5 5.8 22.5 7.3H12Z M12 16.7H22.5Q25.5 18.2 22.5 19.7H12Z M1.5 12L4 5.5H6.5V18.5H4Z',
  // B-25：双发，机尾一条宽平尾两头各竖一片垂尾（俯视是「工」字尾）
  b25: 'M3 10.9L27 10.7Q34.5 11.3 36 12Q34.5 12.7 27 13.3L3 13.1Z M15 0.8H20V23.2H15Z M12.5 4.4H23Q26 5.8 23 7.2H12.5Z M12.5 16.8H23Q26 18.2 23 19.6H12.5Z M2.5 6H6.5V18H2.5Z M1 4.8H7.5V7.2H1Z M1 16.8H7.5V19.2H1Z',
  // 四发重轰（深山）：更大，翼上四台发动机
  heavy: 'M2 12.8L30 12.6Q38.5 13.2 40 14Q38.5 14.8 30 15.4L2 15.2Z M17 0.6H22.5V27.4H17Z M14.5 4H25Q27.5 5.2 25 6.4H14.5Z M14.5 9H25Q27.5 10.2 25 11.4H14.5Z M14.5 16.6H25Q27.5 17.8 25 19H14.5Z M14.5 21.6H25Q27.5 22.8 25 24H14.5Z M2.5 14L5 6.5H8V21.5H5Z',
  // 喷气机：大后掠主翼，翼下一对短吊舱
  jet: 'M2.5 8.3L19 8.1Q25 8.5 26 9Q25 9.5 19 9.9L2.5 9.7Z M17 9L10.5 1.2H8.5L11 9L8.5 16.8H10.5Z M11 4.2H16Q17.6 5 16 5.8H11Z M11 12.2H16Q17.6 13 16 13.8H11Z M2.5 9L4.5 4.5H6V13.5H4.5Z',
  // 飞镖（Me163B、秋水、Ho229）：大后掠、没有平尾，整个是一枚箭头
  dart: 'M26 9L18 7.6L5 0.8H3L8.5 8.2L2 8.4V9.6L8.5 9.8L3 17.2H5L18 10.4Z',
}
const VIEWBOX: Partial<Record<PlaneSprite, string>> = { land: '0 0 36 24', b25: '0 0 36 24', heavy: '0 0 40 28' }
/** 个头大一号、两号的剪影（样式表按这个类定尺寸） */
const SIZE_CLASS: Partial<Record<PlaneSprite, string>> = { land: 'land', b25: 'land', heavy: 'heavy' }
const FLOATS_PATH = 'M8.5 4.6H20.5Q23.5 5.3 20.5 6H8.5Z M8.5 12H20.5Q23.5 12.7 20.5 13.4H8.5Z'

const spriteSvg = (sprite: PlaneSprite): string =>
  `<svg viewBox="${VIEWBOX[sprite] ?? '0 0 26 18'}">${sprite === 'seaplane' ? `<path class="float" d="${FLOATS_PATH}"/>` : ''}<path d="${PATHS[sprite]}"/></svg>`

/** n 角星的顶点（24×24 里以 12,12 为心，尖朝上）：外半径 r、内半径 ri */
const starPoints = (n: number, r: number, ri: number): string =>
  Array.from({ length: n * 2 }, (_, i) => {
    const a = -Math.PI / 2 + (Math.PI * i) / n
    const rr = i % 2 ? ri : r
    return `${(12 + rr * Math.cos(a)).toFixed(2)},${(12 + rr * Math.sin(a)).toFixed(2)}`
  }).join(' ')

/** 荣誉军团那种五臂分叉星：每臂两个尖、臂间收窄 */
const legionPoints = (): string =>
  Array.from({ length: 5 }, (_, k) => {
    const a = -Math.PI / 2 + (2 * Math.PI * k) / 5
    const at = (da: number, r: number) => `${(12 + r * Math.cos(a + da)).toFixed(2)},${(12 + r * Math.sin(a + da)).toFixed(2)}`
    return [at(-0.62, 3.6), at(-0.2, 11), at(0, 8), at(0.2, 11)].join(' ')
  }).join(' ')

/** 十字（铁十字、战争十字）：四臂往外张开 */
const CROSS_PATH = 'M9 2h6l-1 7 7-1v6l-7-1 1 7H9l1-7-7 1V8l7 1z'
const CROSS_INNER = 'M10.2 4h3.6l-.9 6.1 6.1-.9v3.6l-6.1-.9.9 6.1h-3.6l.9-6.1-6.1.9V9.2l6.1.9z'
/** 马耳他十字（八个尖）：四臂在中心相接、往外张开，臂端凹进去一个分叉 */
const MALTESE_PATH = [0, 90, 180, 270]
  .map((deg) => {
    const r = (deg * Math.PI) / 180
    const at = (x: number, y: number) =>
      `${(12 + (x - 12) * Math.cos(r) - (y - 12) * Math.sin(r)).toFixed(2)},${(12 + (x - 12) * Math.sin(r) + (y - 12) * Math.cos(r)).toFixed(2)}`
    return `M${at(12, 12)}L${at(7.2, 1.4)}L${at(12, 4.6)}L${at(16.8, 1.4)}Z`
  })
  .join('')

/** 各国奖励星的图形（类名定颜色，见样式表 .air-star .e-*；描一道细边，浅色底上白星也看得见） */
export const EMBLEM_SVG: Record<MvpEmblem, string> = {
  sakura: `${[0, 1, 2, 3, 4].map((k) => { const a = -Math.PI / 2 + (2 * Math.PI * k) / 5; return `<circle class="e-petal" cx="${(12 + 6 * Math.cos(a)).toFixed(2)}" cy="${(12 + 6 * Math.sin(a)).toFixed(2)}" r="5"/>` }).join('')}<circle class="e-gold" cx="12" cy="12" r="2.6"/>`,
  'iron-cross': `<path class="e-silver" d="${CROSS_PATH}"/><path class="e-dark" d="${CROSS_INNER}"/>`,
  stella: `<polygon class="e-white" points="${starPoints(5, 11, 4.4)}"/>`,
  'battle-star': `<polygon class="e-bronze" points="${starPoints(5, 11, 4.4)}"/>`,
  'bath-star': `<polygon class="e-silver" points="${starPoints(8, 11, 5)}"/><circle class="e-gold" cx="12" cy="12" r="3"/>`,
  legion: `<polygon class="e-white" points="${legionPoints()}"/><circle class="e-gold" cx="12" cy="12" r="2.8"/>`,
  'red-star': `<polygon class="e-red" points="${starPoints(5, 11, 4.4)}"/>`,
  'thai-star': `<polygon class="e-gold" points="${starPoints(6, 11, 6)}"/>`,
  'war-cross': `<path class="e-bronze" d="${CROSS_PATH}"/>`,
  'polar-star': `<circle class="e-blue" cx="12" cy="12" r="10.5"/><polygon class="e-white" points="${starPoints(5, 7.5, 3)}"/>`,
  'william-cross': `<path class="e-white" d="${MALTESE_PATH}"/><circle class="e-gold" cx="12" cy="12" r="2"/>`,
  'commonwealth-star': `<polygon class="e-white" points="${starPoints(7, 11, 5.2)}"/>`,
  sparkle: `<polygon class="e-gold" points="12,0 14.6,9.1 24,12 14.6,14.9 12,24 9.4,14.9 0,12 9.4,9.1"/>`,
}

/** 小牌子上的图标怎么画（资源、道具图标由调用方给，这一层不牵进图片与翻译那几层） */
export type AirIconHtml = (icon: AirIcon) => string

const actorElement = (actor: AirActor, craft: Readonly<Record<AirSide, AirCraft>>, iconHtml?: AirIconHtml): HTMLElement => {
  const el = document.createElement('i')
  const { kind } = actor
  if (kind === 'ally' || kind === 'foe') el.className = `air-plane ${kind}`
  else if (kind === 'ally-downed') el.className = 'air-plane ally downed'
  else if (kind === 'foe-downed') el.className = 'air-plane foe downed'
  else if (kind === 'shadow') el.className = 'air-shadow'
  else el.className = `air-${kind}`
  if (actor.side) {
    const sprite = actor.sprite ?? (craft[actor.side] === 'seaplane' ? 'seaplane' : 'attacker')
    el.innerHTML = spriteSvg(sprite)
    const size = SIZE_CLASS[sprite]
    if (size) el.classList.add(size)
  }
  if (kind === 'star') el.innerHTML = `<svg viewBox="0 0 24 24">${EMBLEM_SVG[actor.emblem ?? 'sparkle']}</svg>`
  if (kind === 'chip') {
    if (actor.icon && iconHtml) el.innerHTML = iconHtml(actor.icon)
    const label = document.createElement('b')
    label.textContent = actor.text ?? ''
    el.appendChild(label)
  }
  return el
}

export interface AirRaidOptions {
  /** 两边各飞舰载机还是水侦（shared/air-raid 的 airCraftOf）；不给就都是舰载机 */
  readonly craft?: Readonly<Record<AirSide, AirCraft>>
  /** 我方舰队实际带出去的飞机（fleetPlanesOf）：定我方各架的剪影 */
  readonly allyPlanes?: readonly FleetPlane[]
  /** 这一战的陆航各波（先演，舰队那一出跟在后面） */
  readonly waves?: readonly AirBaseWave[]
  /** 打出对空 CI 的那艘舰（在籍 id）：从它那一行朝天打 */
  readonly aaCutinShip?: number
  /** 支援舰队到场 */
  readonly support?: SupportKind
  /** 友军舰队的航空攻击 */
  readonly friendlyAir?: boolean
  /** 抽飞机用的种子（同一战每次看都一样） */
  readonly seed?: number
  /** 从现在起多久开演（ms） */
  readonly delayMs?: number
}

/** 某艘舰那一行的中线（px，从列表内容顶端算，滚动了也对得上）；不在这块列表里就是 undefined */
const rowCenterOf = (list: HTMLElement, shipId: number | undefined): number | undefined => {
  const row = shipId == null ? null : list.querySelector<HTMLElement>('.ship[data-ship="' + shipId + '"]')
  if (!row) return undefined
  const r = row.getBoundingClientRect()
  return r.top - list.getBoundingClientRect().top + list.scrollTop + Math.min(r.height, 48) / 2
}

/** 量这块列表能不能演（减少动态效果、列表太小时不演），能演就给出舞台尺寸 */
const stageOf = (list: HTMLElement): AirStage | null => {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return null
  const width = Math.round(list.clientWidth)
  const height = Math.round(Math.max(list.clientHeight, list.scrollHeight))
  return width < 120 || height < 24 ? null : { width, height }
}

/** 把一份编排铺到列表上：每个演员一个元素、只动 transform 与 opacity，演完整层撤掉。返回演多久（ms，没有演员为 0） */
const playPlan = (list: HTMLElement, stage: AirStage, plan: AirRaidPlan, craft: Readonly<Record<AirSide, AirCraft>>, delayMs = 0, iconHtml?: AirIconHtml): number => {
  if (!plan.actors.length) return 0
  const host = document.createElement('div')
  // 窄框：飞机、影子、曳光弹缩到八成（样式表按 .compact 定尺寸）
  host.className = isCompactStage(stage) ? 'air-raid compact' : 'air-raid'
  host.setAttribute('aria-hidden', 'true')
  host.style.width = `${stage.width}px`
  host.style.height = `${stage.height}px`
  for (const actor of plan.actors) {
    const el = actorElement(actor, craft, iconHtml)
    el.style.opacity = '0'
    host.appendChild(el)
    el.animate(
      actor.frames.map((f) => ({
        offset: f.offset,
        transform: `translate(${f.x.toFixed(1)}px, ${f.y.toFixed(1)}px) rotate(${f.rotate.toFixed(1)}deg) scale(${f.scale})`,
        opacity: f.opacity,
      })),
      { duration: actor.duration, delay: delayMs + actor.delay, easing: 'linear', fill: 'none' },
    )
  }
  list.appendChild(host)
  setTimeout(() => host.remove(), delayMs + plan.totalMs + 80)
  return plan.totalMs
}

/** 在编队列表上演一出制空动画（tier 为 null＝舰队没有航空战，只演陆航与开场的其余几样）。返回演多久（ms，不演为 0）：编队据此把重画与被弹往后压 */
export const playAirRaid = (list: HTMLElement, tier: AirTier | null, options: AirRaidOptions = {}): number => {
  const stage = stageOf(list)
  if (!stage) return 0
  const craft = options.craft ?? { ally: 'carrier', foe: 'carrier' }
  const plan = airRaidPlan(tier, stage, {
    allyCraft: craft.ally,
    allyPlanes: options.allyPlanes,
    waves: options.waves,
    aaCutinY: rowCenterOf(list, options.aaCutinShip),
    support: options.support,
    friendlyAir: options.friendlyAir,
    seed: options.seed,
  })
  return playPlan(list, stage, plan, craft, options.delayMs)
}

export interface NightOpeningPlayOptions {
  /** 我方打照明弹的那艘舰（在籍 id）：从它那一行抛出去 */
  readonly flareShip?: number
  readonly enemyFlare?: boolean
  readonly contact?: boolean
  readonly friendly?: SupportKind
  readonly support?: SupportKind
}

/** 在编队列表上演夜战开场。返回演多久（ms，不演为 0） */
export const playNightOpening = (list: HTMLElement, options: NightOpeningPlayOptions = {}): number => {
  const stage = stageOf(list)
  if (!stage) return 0
  const plan = nightOpeningPlan(stage, {
    flareY: rowCenterOf(list, options.flareShip),
    enemyFlare: options.enemyFlare,
    contact: options.contact,
    friendly: options.friendly,
    support: options.support,
  })
  return playPlan(list, stage, plan, { ally: 'carrier', foe: 'carrier' })
}

/** 一个 MVP：那艘舰（在籍 id）与它那一国的奖励星 */
export interface MvpTarget {
  readonly ship: number
  readonly emblem: MvpEmblem
}

/** 在编队列表上给这几艘舰（MVP）那一行闪一下金光、蹦出那一国的奖励星。返回演多久（ms，不演为 0） */
export const playMvp = (list: HTMLElement, targets: readonly MvpTarget[]): number => {
  const stage = stageOf(list)
  if (!stage) return 0
  const rows = targets.flatMap(({ ship, emblem }) => {
    const y = rowCenterOf(list, ship)
    return y == null ? [] : [{ y, emblem }]
  })
  return playPlan(list, stage, mvpPlan(stage, rows), { ally: 'carrier', foe: 'carrier' })
}

/** 地图节点的一样小动画（舰都用在籍 id 指，画法这一层换成那一行的中线） */
export type NodeScene =
  | { readonly kind: 'whirlpool'; readonly loss: { readonly id: number; readonly count: number } }
  | { readonly kind: 'supply'; readonly from: number; readonly to: readonly number[] }
  | { readonly kind: 'gains'; readonly target: number; readonly gains: readonly { kind: 'material' | 'item'; id: number; count: number }[] }
  | { readonly kind: 'landing'; readonly from: readonly number[] }
  | { readonly kind: 'ration'; readonly ships: readonly number[] }

/** 在编队列表上演地图节点的几样小动画（同时演）。返回演得最久的那样多久（ms，不演为 0） */
export const playNodeScenes = (list: HTMLElement, scenes: readonly NodeScene[], iconHtml: AirIconHtml): number => {
  const stage = stageOf(list)
  if (!stage) return 0
  const rows = (ids: readonly number[]) => ids.map((id) => rowCenterOf(list, id)).filter((y): y is number => y != null)
  let longest = 0
  for (const scene of scenes) {
    const plan =
      scene.kind === 'whirlpool'
        ? whirlpoolPlan(stage, scene.loss)
        : scene.kind === 'supply'
          ? (() => {
              const from = rowCenterOf(list, scene.from)
              return from == null ? null : supplyPlan(stage, from, rows(scene.to))
            })()
          : scene.kind === 'gains'
            ? (() => {
                const target = rowCenterOf(list, scene.target)
                return target == null ? null : gainsPlan(stage, target, scene.gains)
              })()
            : scene.kind === 'landing'
              ? landingPlan(stage, rows(scene.from))
              : rationPlan(stage, rows(scene.ships))
    if (plan) longest = Math.max(longest, playPlan(list, stage, plan, { ally: 'carrier', foe: 'carrier' }, 0, iconHtml))
  }
  return longest
}
