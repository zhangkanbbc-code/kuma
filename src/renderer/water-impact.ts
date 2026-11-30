// 编队行进水层上挨打那几秒的水（判据与形状在 shared/water-wave；这里只管按帧画、藏起与接回平时的水）。
// 鉴（ru）的被弹演出调 playWaterImpact；审片页也直接引这一份。减少动态效果时鉴不调它
import { impactsActive, impactWavePaths, impactWaveSum, type WaterImpact } from '../shared/water-wave'

// ---- 挨打那几秒的水（shared/water-wave，维护者 2026-11-29 定） ----
// 鱼雷进水：水从破口涌进来，涌浪前沿推过整行、身后水位抬上来，再晃几下平掉；已经进了水再挨鱼雷，
// 命中处先冲出空气洞、水挤向两边，再回灌进水、平复（2026-11-30）。
// 炮击、深弹：只从命中点往两边推出一串浪，越来越矮。同一行接连挨打就叠在一起，画在进水层里，跟着液面高度与斜率走；
// 这几秒平时的水体与水线藏起来（这层画着整条水线与水身），全部平了再接回，平时那道浪从高的那头重新起步

interface WaterImpactLayer {
  svg: SVGSVGElement
  line: SVGPathElement
  fill: SVGPathElement
  width: number
  baseline: number
  bottom: number
  impacts: { impact: WaterImpact; at: number }[]
  raf: number
}
const waterImpactLayers = new WeakMap<HTMLElement, WaterImpactLayer>()
let waterImpactSeq = 0
const SVG_NS = 'http://www.w3.org/2000/svg'
/** 浪峰往上能顶多高（px）：进水层贴图在静水线上面留这么多 */
const IMPACT_HEADROOM = 12

const restingWater = (body: HTMLElement): HTMLElement[] => [...body.querySelectorAll<HTMLElement>(':scope > .surface, :scope > .swell')]

const tickWaterImpact = (body: HTMLElement) => {
  const layer = waterImpactLayers.get(body)
  if (!layer) return
  layer.raf = 0
  const now = performance.now()
  if (!layer.svg.isConnected || !impactsActive(layer.impacts, now)) {
    layer.svg.remove()
    waterImpactLayers.delete(body)
    // 接回平时的水：那道浪从高的那头重新起步（停在行外那一段），不会半路冒出来
    for (const el of restingWater(body)) {
      if (el.classList.contains('swell')) {
        el.style.setProperty('--rd', '0s')
        for (const anim of el.getAnimations()) {
          anim.cancel()
          anim.play()
        }
      }
      el.style.opacity = ''
    }
    return
  }
  const paths = impactWavePaths(layer.width, (x) => impactWaveSum(layer.impacts, x, now), layer.baseline, layer.bottom)
  layer.line.setAttribute('d', paths.line)
  layer.fill.setAttribute('d', paths.body)
  layer.raf = requestAnimationFrame(() => tickWaterImpact(body))
}

/**
 * 在这一行的进水层上加一次冲击。xFrac 命中点（行宽比例），rise 涌进来抬高的液面（px，0＝不进水），delayMs 冲击那一拍；
 * cavity 挨打前舱里已有的水深（px，> 0 就先冲出空气洞再回灌）。
 * 行里没有积水就什么都不做（没水可晃）
 */
export const playWaterImpact = (row: HTMLElement, xFrac: number, strength: number, delayMs: number, rise = 0, cavity = 0) => {
  const body = row.querySelector<HTMLElement>('.water-host .water-body')
  if (!body) return
  const width = Math.round(body.clientWidth)
  const height = Math.round(body.clientHeight)
  if (width < 40 || height < 8) return
  // 液面往右升（tilt < 0）＝右边水深＝右边低；水平时照破口侧（右）
  const tilt = parseFloat(body.style.getPropertyValue('--water-tilt')) || 0
  let layer = waterImpactLayers.get(body)
  if (!layer || !layer.svg.isConnected) {
    const baseline = IMPACT_HEADROOM + 5 // 水体顶边在 water-body 里第 5px（样式表 .surface 的 top）
    const bottom = IMPACT_HEADROOM + height
    const gid = `iw-${++waterImpactSeq}`
    const svg = document.createElementNS(SVG_NS, 'svg') as SVGSVGElement
    svg.setAttribute('class', 'impact-wave')
    svg.setAttribute('viewBox', `0 0 ${width} ${bottom}`)
    svg.setAttribute('preserveAspectRatio', 'none')
    svg.style.width = `${width}px`
    svg.style.height = `${bottom}px`
    // 水身的渐变照 .surface：从水面的中间色到七成深处的深色
    svg.innerHTML = `<defs><linearGradient id="${gid}" gradientUnits="userSpaceOnUse" x1="0" y1="${baseline}" x2="0" y2="${(baseline + 0.7 * (height - 5)).toFixed(1)}"><stop offset="0" style="stop-color:var(--water-mid)"/><stop offset="1" style="stop-color:var(--water-deep)"/></linearGradient></defs><path fill="url(#${gid})"/><path class="line"/>`
    const [fill, line] = [...svg.querySelectorAll('path')] as SVGPathElement[]
    body.appendChild(svg)
    layer = { svg, line, fill, width, baseline, bottom, impacts: [], raf: 0 }
    waterImpactLayers.set(body, layer)
  }
  layer.impacts.push({ impact: { width, x0: xFrac * width, strength, downhill: tilt <= 0 ? 1 : -1, rise, cavity }, at: performance.now() + delayMs })
  for (const el of restingWater(body)) el.style.opacity = '0'
  if (!layer.raf) tickWaterImpact(body)
}
