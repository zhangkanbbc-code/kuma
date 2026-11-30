// 进水舱里挨打时的水（维护者 2026-11-29 定）：
//   「让波浪方向只往倾倒方向流，且仅在被击中时候产生往两边的波浪然后让波浪逐渐平缓（跟现实一样的感觉）」
//   「或者你能不能做出『进水涌入』的感觉并且可以在后续再被鱼雷击中时候的叠加动画」
//
// 平时水线上的浪只朝倾斜那一侧（低的一侧）走，在样式表；这里只管挨打那几秒：
// - 鱼雷（进水）：水从破口冲进来——破口处先堆起一包水，涌浪的前沿从破口往两边推，前沿过处水位抬到新液面，
//   前沿顶着一道浪头；推到行的两头撞回来一道弱一些的回浪，之后余浪往两边散开、越来越矮，几秒内平到新液面。
//   同一行几次冲击的高度直接相加（叠加）。
// - 已经进了水再挨鱼雷（维护者 2026-11-30 定：「命中地方被冲压形成一个空气洞，然后水被挤到两边，然后再进水，再平复」）：
//   命中处先冲出一个空气洞，一直打到舱底；挤开的水在洞两侧各推起一道水墙往外走（挤开多少推起多少），碰到行尾弹回一道弱的；
//   洞随即合上、水从两边灌回来，破口处堆起一包，接着照上面的涌入推开、抬到新液面；最后余浪平复。
// - 深弹命中、舱里有水（维护者 2026-11-30 定：「深弹命中的地方如果有水也形成空气洞」）：每颗深弹的落点同样冲出空气洞、水挤向两边；
//   深弹带进来的水在洞合上后涌入；水已到上限、这一下没再进水的，洞合上时在原液面上回弹一包，往两边推浪平复。
// - 炮击、深弹（不进水）：只从命中点往左右各推出一串浪，越走越摊开、越来越矮。
// 往低处（水深）那边走得快、消得慢，往高处那边走得慢、消得快——浅水波速随水深变大。
// 浪峰在串里跑得比整串快（相速度大于群速度），看着是一道道浪往外推。
// 高度都是相对「新液面」（行里已经画好的那条静水线）：涌入的冲击开始之前是 -rise（水还没进来），结束后处处为零，
// 所以几秒之后整条水线和平时那条接得上。纯函数、无 DOM：鉴（ru）按帧取路径画在进水层里，减少动态效果时不画。

/** 一次冲击 */
export interface WaterImpact {
  /** 行宽（px） */
  readonly width: number
  /** 命中点（px，行左端起）；鱼雷就是破口 */
  readonly x0: number
  /** 力道 0～1：鱼雷大、炮击与深弹小 */
  readonly strength: number
  /** 低的一侧：1＝右边低（右沉，破口侧在右），-1＝左边低 */
  readonly downhill: 1 | -1
  /** 这一下涌进来、让液面抬了多少（px）；0 或不给＝不进水，只推浪 */
  readonly rise?: number
  /** 挨这一下之前舱里已有的水深（px）；给了（> 0）就先冲出空气洞、水挤向两边，再回灌（鱼雷、深弹命中舱里有水时由调用方给） */
  readonly cavity?: number
}

/** 一次冲击从起到平要多久（ms） */
export const IMPACT_WAVE_MS = 2800

/** 空气洞：冲开要多久、什么时候合上开始回灌（ms，从冲击那一拍起） */
export const CAVITY_OPEN_MS = 200
export const CAVITY_REFILL_MS = 420
/** 挤到两边的水墙在这之前收完（s，从冲击那一拍起） */
const CAVITY_FADE_END_S = 1.6

/** 这一次冲击要多久才平：有空气洞的先冲洞、再从回灌那一刻起照涌入（或只推浪）走完 */
export const impactDurationMs = (impact: WaterImpact): number =>
  IMPACT_WAVE_MS + ((impact.cavity ?? 0) > 0 ? CAVITY_REFILL_MS : 0)

const T = IMPACT_WAVE_MS / 1000
const TAIL_S = 0.5

const smoothstep = (a: number, b: number, v: number): number => {
  const k = Math.max(0, Math.min(1, (v - a) / (b - a)))
  return k * k * (3 - 2 * k)
}
const gauss = (u: number): number => Math.exp(-u * u)

/** 涌浪前沿离破口多远（px）：一开始冲得快，越往前越慢 */
export const inrushFront = (impact: WaterImpact, dir: 1 | -1, tMs: number): number => {
  const t = Math.max(0, tMs / 1000)
  const v = (dir === impact.downhill ? 1.3 : 1.05) * impact.width
  return v * t * (1 - 0.28 * Math.min(1, t))
}

/** 冲击后 tMs 时、x 处水面比新液面高多少（px，负的是还没涨上来或浪谷） */
export const impactWaveHeight = (impact: WaterImpact, x: number, tMs: number): number => {
  const depth = Math.max(0, impact.cavity ?? 0)
  if (depth > 0) return cavityHeight(impact, depth, x, tMs) + inrushHeight(impact, x, tMs - CAVITY_REFILL_MS)
  return inrushHeight(impact, x, tMs)
}

/**
 * 空气洞那一段（叠在涌入之上；涌入从回灌那一刻才起，在那之前液面还是旧液面 -rise）：
 * 洞头 200ms 冲开（越冲越宽、底是平的，深过原有的水就贴着舱底——露出一个空气洞），420ms 前合上；
 * 挤开的水按体积分到两边，各推起一道水墙往外走，往低处走得快，越走越矮越宽，撞到行尾弹回一道弱的
 */
const cavityHeight = (impact: WaterImpact, depth: number, x: number, tMs: number): number => {
  const t = tMs / 1000
  if (t <= 0 || t >= CAVITY_FADE_END_S) return 0
  const { width: W, x0, downhill } = impact
  const strength = Math.max(0, Math.min(1, impact.strength))
  const openS = CAVITY_OPEN_MS / 1000
  const refillS = CAVITY_REFILL_MS / 1000
  const open = smoothstep(0, openS, t)
  const close = 1 - smoothstep(openS + 0.06, refillS, t)
  const deep = depth + 4
  const halfWidth = 8 + (10 + 8 * strength) * open
  const u = (x - x0) / halfWidth
  let h = -deep * open * close * Math.exp(-u * u * u * u)
  // 挤开的水：洞的截面积（exp(-u⁴) 的积分约 1.81）按两边对半分，水墙是高斯形（积分约 1.77 × 宽）
  const pushed = deep * open * (8 + 10 + 8 * strength) * 1.81 * 0.5
  // 越走越矮；1.2～1.6s 收到正好为零（之后全交给涌入那一段，收尾时与平时的水线接得上）
  const fade = Math.exp(-Math.max(0, t - openS) / 0.55) * (1 - smoothstep(CAVITY_FADE_END_S - 0.4, CAVITY_FADE_END_S, t))
  for (const dir of [1, -1] as const) {
    const down = dir === downhill
    const ridgeWidth = 7 + 16 * t
    const amp = Math.min(10, pushed / (ridgeWidth * 1.77)) * fade
    const reach = halfWidth + (down ? 0.55 : 0.42) * W * t
    const travel = dir * (x - x0)
    h += amp * gauss((travel - reach) / ridgeWidth)
    const wall = dir === 1 ? W - x0 : x0
    if (reach > wall) h += 0.6 * amp * gauss((travel - (2 * wall - reach)) / ridgeWidth)
  }
  // 这一下不进水（深弹打在水已到上限的舱里）：洞合上时两边的水撞在一起，在原液面上回弹一包（进水的那一包在涌入里）
  if (!((impact.rise ?? 0) > 0)) {
    const since = t - refillS
    if (since > -0.08) {
      const rebound = Math.min(5, 1.6 + 0.15 * depth) * smoothstep(-0.08, 0.02, since) * Math.exp(-Math.max(0, since) / 0.25) * (1 - smoothstep(CAVITY_FADE_END_S - 0.4, CAVITY_FADE_END_S, t))
      h += rebound * gauss((x - x0) / 11)
    }
  }
  return h
}

/** 涌入（或只推浪）：上面那套从冲击那一拍起算的水面 */
const inrushHeight = (impact: WaterImpact, x: number, tMs: number): number => {
  const rise = Math.max(0, impact.rise ?? 0)
  const t = tMs / 1000
  if (t <= 0) return -rise
  if (t >= T) return 0
  const { width: W, x0, downhill } = impact
  const strength = Math.max(0, Math.min(1, impact.strength))
  // 头 80ms 起势，最后 0.5s 收到正好为零
  const tail = Math.min(1, (T - t) / TAIL_S)
  const onset = Math.min(1, t / 0.08)
  let h = 0
  if (rise > 0) {
    // 水位：前沿过处抬到新液面，前沿是一道越走越缓的坡；破口处头 120ms 才涌满（不一下跳上去）。
    // 最后 1s 不管前沿到没到都抬平
    const side: 1 | -1 = x >= x0 ? 1 : -1
    const front = inrushFront(impact, side, tMs)
    const soft = 8 + 10 * t
    const reached = (1 - smoothstep(front - soft, front + soft, Math.abs(x - x0))) * smoothstep(0, 0.12, t)
    const filled = Math.max(reached, smoothstep(T - 1.0, T - TAIL_S, t))
    h += -rise * (1 - filled)
  }
  for (const dir of [1, -1] as const) {
    const down = dir === downhill
    const travel = dir * (x - x0) // 往这一侧走了多远（另一侧为负）
    if (travel < -14) continue
    if (rise > 0) {
      const front = inrushFront(impact, dir, tMs)
      // 前沿顶着的浪头，骑在坡顶已经涨满的那一侧（不然会被坡抵掉），越走越矮越宽
      const bore = Math.min(5, 0.35 * rise + 1.6 * strength) * Math.exp(-t / (down ? 1.1 : 0.8))
      h += bore * gauss((travel - (front - 0.7 * (8 + 10 * t))) / (6 + 10 * t)) * onset * tail
      // 撞到行的那头回来的弱浪（镜像前沿）
      const wall = dir === 1 ? W - x0 : x0
      if (front > wall) {
        const back = wall - (front - wall)
        h += 0.5 * bore * gauss((travel - back) / (8 + 10 * t)) * tail
      }
    }
    // 往这一侧推开的一串浪（进水的冲击这是涌完之后的余浪）
    const group = (down ? 0.34 : 0.24) * W
    const decay = (down ? 0.95 : 0.62) * (rise > 0 ? 1.2 : 1)
    const center = x0 + dir * group * t
    const spread = 10 + 30 * t
    const lambda = 24 + 8 * t // 浪越走越长；太短看着发尖
    const amp = (1.6 + 2.6 * strength) * (rise > 0 ? 0.6 : 1) * Math.exp(-t / decay)
    h += amp * gauss((x - center) / spread) * Math.sin((2 * Math.PI * (travel - 1.35 * group * t)) / lambda) * onset * tail
  }
  if (rise > 0) {
    // 破口处先堆起一包水，很快摊开
    const mound = Math.min(6, 2.4 + 0.15 * rise) * Math.exp(-t / 0.28) * onset
    h += mound * gauss((x - x0) / 12)
  }
  return h
}

/** 几次冲击叠在一起：同一行接连挨打时水位与浪直接相加 */
export const impactWaveSum = (impacts: readonly { impact: WaterImpact; at: number }[], x: number, now: number): number =>
  impacts.reduce((sum, { impact, at }) => sum + impactWaveHeight(impact, x, now - at), 0)

/** 还有没有在动的（含还没开始的涌入）：全部结束才把层撤掉、接回平时那条水线 */
export const impactsActive = (impacts: readonly { impact: WaterImpact; at: number }[], now: number): boolean =>
  impacts.some(({ impact, at }) => now - at < impactDurationMs(impact))

/**
 * 整条水线与水身的路径（贴图坐标：x 0～width，新液面 y＝baseline，水身闭合到 bottom）。
 * 浪峰最高顶到 top＋1，浪谷最低到 bottom（水还没进来时就贴着底）。step 是取样间距（px）
 */
export const impactWavePaths = (
  width: number,
  heightAt: (x: number) => number,
  baseline: number,
  bottom: number,
  step = 3,
): { line: string; body: string } => {
  const pts: string[] = []
  const yAt = (x: number) => Math.max(1, Math.min(bottom, baseline - heightAt(x))).toFixed(2)
  for (let x = 0; x < width; x += step) pts.push(`${x} ${yAt(x)}`)
  pts.push(`${width} ${yAt(width)}`)
  const line = `M${pts.join('L')}`
  return { line, body: `${line}L${width} ${bottom}L0 ${bottom}Z` }
}
