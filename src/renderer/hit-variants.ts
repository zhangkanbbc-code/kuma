// 编队被弹的空袭画法（实验性，维护者 2026-12-01 定；归因在 shared/hit-report 的 air，动作参数在 shared/hit-damage）：
// 俯冲的炸弹从本行右上角切进来落到弹孔、反跳的炸弹贴着水面跳两下再撞上、舰攻的鱼雷从行外拖一道短航迹钻进右侧水线。
// 不画来袭的飞机（维护者 2026-12-01：落点偏中间靠右就当是对面打过来的）；高处来的尽量画在本行里，只越出上沿一点。
// 都画在行上方不裁切的特效层（.air-fx）里，每个元素只动 transform 与 opacity，演完自己撤掉；
// 时刻都相对这一下被弹演出的开头（与样式表那一侧的 --hit-lead 同一条时间线）。中途换了 DOM 就随旧行一起没掉
import { HIT_REPORT_FX } from '../shared/fleet-fx-timing'

/** 行上方不裁切的特效层（深弹从行上方落下、碎片飞出行外）；每次换 DOM 后按需补一个 */
export const airFxOf = (row: HTMLElement): HTMLElement => {
  let air = row.querySelector<HTMLElement>(':scope > .air-fx')
  if (!air) {
    air = document.createElement('span')
    air.className = 'air-fx'
    air.setAttribute('aria-hidden', 'true')
    row.appendChild(air)
  }
  return air
}

export const spawnBubbles = (row: HTMLElement, count: number, [x0, x1]: [number, number], colorVar: string, delayMs = 0, risePx = 38) => {
  const air = airFxOf(row)
  for (let i = 0; i < count; i++) {
    const bubble = document.createElement('span')
    const size = 2.5 + Math.random() * 4.2
    bubble.className = 'fx-bubble'
    bubble.style.cssText = `left:${(x0 + Math.random() * (x1 - x0)).toFixed(1)}%;top:${(58 + Math.random() * 34).toFixed(1)}%;width:${size.toFixed(1)}px;height:${size.toFixed(1)}px;--bubble:${colorVar}`
    air.appendChild(bubble)
    const dx = (Math.random() - 0.5) * 18
    bubble
      .animate(
        [
          { opacity: 0, transform: 'translate(0, 4px) scale(.4)' },
          { opacity: 0.9, transform: `translate(${(dx * 0.4).toFixed(1)}px, ${(-risePx * 0.45).toFixed(1)}px) scale(1.05)`, offset: 0.35 },
          { opacity: 0, transform: `translate(${dx.toFixed(1)}px, ${-risePx}px) scale(.7)` },
        ],
        { duration: HIT_REPORT_FX.bubble + Math.random() * HIT_REPORT_FX.bubbleJitter, delay: delayMs + i * 38, easing: 'ease-out', fill: 'none' },
      )
      .onfinish = () => bubble.remove()
  }
}

export const spawnSonarRing = (row: HTMLElement, xPct: number, yPct: number, colorVar: string, delayMs = 0, maxScale = 2.5) => {
  const ring = document.createElement('span')
  ring.className = 'fx-sonar'
  ring.style.cssText = `left:${xPct}%;top:${yPct}%;--sonar:${colorVar}`
  airFxOf(row).appendChild(ring)
  ring
    .animate(
      [
        { opacity: 0.95, transform: 'scale(.25)' },
        { opacity: 0.55, transform: `scale(${(maxScale * 0.62).toFixed(2)})`, offset: 0.48 },
        { opacity: 0, transform: `scale(${maxScale.toFixed(2)})` },
      ],
      { duration: HIT_REPORT_FX.sonar, delay: delayMs, easing: 'cubic-bezier(.16,.84,.3,1)', fill: 'none' },
    )
    .onfinish = () => ring.remove()
}

// ---- 空袭 ----

type Point = readonly [number, number]

const r1 = (n: number): string => n.toFixed(1)
const deg = (dx: number, dy: number): number => (Math.atan2(dy, dx) * 180) / Math.PI
const at = (x: number, y: number, extra = ''): string => `translate(${r1(x)}px, ${r1(y)}px)${extra}`

/** 在特效层里放一个元素（左上角钉在 x, y，元素自己用负边距居中），动完撤掉 */
const spawn = (host: HTMLElement, cls: string, x: number, y: number): HTMLElement => {
  const el = document.createElement('i')
  el.className = cls
  el.style.left = `${r1(x)}px`
  el.style.top = `${r1(y)}px`
  host.appendChild(el)
  return el
}
const run = (el: HTMLElement, frames: Keyframe[], timing: KeyframeAnimationOptions) => {
  el.animate(frames, { fill: 'none', ...timing }).onfinish = () => el.remove()
}

/** 炸点：一团白热往外炸开，再冒两缕烟往上飘 */
export const playImpactBurst = (row: HTMLElement, x: number, y: number, atMs: number, power = 1) => {
  const host = airFxOf(row)
  const burst = spawn(host, 'hv-burst', x, y)
  const s = 0.9 + Math.min(1, power) * 0.7
  run(
    burst,
    [
      { transform: 'scale(.25)', opacity: 1 },
      { transform: `scale(${(s * 0.85).toFixed(2)})`, opacity: 0.95, offset: 0.35 },
      { transform: `scale(${s.toFixed(2)})`, opacity: 0 },
    ],
    { duration: 320, delay: atMs, easing: 'cubic-bezier(.16,.84,.3,1)' },
  )
  for (let i = 0; i < 2; i++) {
    const puff = spawn(host, 'hv-smoke', x + (i ? 5 : -4), y - 2)
    const dx = i ? 7 : -5
    run(
      puff,
      [
        { transform: 'translate(0, 0) scale(.4)', opacity: 0 },
        { transform: `translate(${dx * 0.4}px, -6px) scale(.9)`, opacity: 0.75, offset: 0.3 },
        { transform: `translate(${dx}px, -17px) scale(1.35)`, opacity: 0 },
      ],
      { duration: 760, delay: atMs + 60 + i * 70, easing: 'ease-out' },
    )
  }
}

/**
 * 高处来袭的落弹路线（维护者 2026-12-01：尽量画在本行里、只越出上沿一点，从本行最右侧上方切入）：
 * 从行右上角外一点出发，横着匀速、竖着越落越快（抛物线）落到弹孔；每个节点带切线角，弹头顺着路线转
 */
export const HIGH_ENTRY = { inset: 4, y: -6 } as const
export const fallArc = (width: number, x: number, y: number, steps = 4): { p: Point; angle: number; t: number }[] => {
  const x0 = width - HIGH_ENTRY.inset
  const y0 = HIGH_ENTRY.y
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps
    return { p: [x0 + (x - x0) * t, y0 + (y - y0) * t * t] as Point, angle: deg(x - x0, 2 * (y - y0) * t), t }
  })
}

/** 俯冲投弹：炸弹从本行右上角切进来、越落越快落到弹孔，越落越小；命中那一刻炸开、冒两缕烟。整行往下砸（样式表 ru-hit-slam-*） */
export const playDiveBomb = (row: HTMLElement, x: number, y: number, width: number, startMs: number, impactMs: number) => {
  const bomb = spawn(airFxOf(row), 'hv-bomb', 0, 0)
  run(
    bomb,
    fallArc(width, x, y).map(({ p, angle, t }) => ({
      transform: at(p[0], p[1], ` rotate(${angle.toFixed(1)}deg) scale(${(1.1 - 0.45 * t).toFixed(2)})`),
      opacity: t === 0 ? 0 : 1,
      offset: t,
    })),
    { duration: Math.max(80, impactMs - startMs), delay: startMs, easing: 'linear' },
  )
  playImpactBurst(row, x, y, impactMs, 1)
}

/** 反跳爆击：炸弹从行的右边缘贴着水面进来，跳两下（各溅一圈水花）再撞上弹孔。整行水平后坐 */
export const playSkipBomb = (row: HTMLElement, x: number, y: number, width: number, height: number, startMs: number, impactMs: number) => {
  const host = airFxOf(row)
  const water = height * 0.74
  const rx = width + 12
  const hopT = Math.max(160, impactMs - startMs)
  const b1x = rx + (x - rx) * 0.4
  const b2x = rx + (x - rx) * 0.74
  const bomb = spawn(host, 'hv-bomb', 0, 0)
  run(
    bomb,
    [
      { transform: at(rx, water - 4, ' rotate(180deg)'), opacity: 0, offset: 0 },
      { transform: at((rx + b1x) / 2, water - 15, ' rotate(180deg) scale(1.1)'), opacity: 1, offset: 0.2 },
      { transform: at(b1x, water, ' rotate(180deg) scale(.95)'), opacity: 1, offset: 0.4 },
      { transform: at((b1x + b2x) / 2, water - 9, ' rotate(180deg) scale(1.05)'), opacity: 1, offset: 0.57 },
      { transform: at(b2x, water, ' rotate(180deg) scale(.95)'), opacity: 1, offset: 0.74 },
      { transform: at(x, y, ' rotate(180deg) scale(.9)'), opacity: 1, offset: 1 },
    ],
    { duration: hopT, delay: startMs, easing: 'linear' },
  )
  for (const [bx, t] of [[b1x, 0.4], [b2x, 0.74]] as const) {
    const splash = spawn(host, 'hv-splash', bx, water)
    run(
      splash,
      [
        { transform: 'scale(.3)', opacity: 0.9 },
        { transform: 'scale(1.5)', opacity: 0 },
      ],
      { duration: 340, delay: startMs + hopT * t, easing: 'ease-out' },
    )
  }
  playImpactBurst(row, x, y, impactMs, 0.7)
}

/** 舰攻投雷：鱼雷从行外拖一道短航迹钻到右侧水线（之后接鱼雷命中：水花、进水、倾侧） */
export const playAerialTorp = (row: HTMLElement, width: number, height: number, startMs: number, impactMs: number) => {
  const dx = width + 24
  const hit = width * 0.82
  const wake = spawn(airFxOf(row), 'hv-wake', hit, height * 0.72)
  run(
    wake,
    [
      { transform: `translateX(${r1(dx - hit)}px) scaleX(.4)`, opacity: 0.3 },
      { transform: `translateX(${r1((dx - hit) * 0.3)}px) scaleX(1)`, opacity: 1, offset: 0.6 },
      { transform: 'translateX(0) scaleX(.7)', opacity: 0.9 },
    ],
    { duration: Math.max(80, impactMs - startMs), delay: startMs, easing: 'cubic-bezier(.3,.6,.5,1)' },
  )
}
