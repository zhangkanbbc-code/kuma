// 整块换 DOM 前后把动画相位接上：换之前记下旧 DOM 上每条 CSS 动画的起点，换完给新 DOM 上配得上的那条拨回同一个起点。
// 配不配、拨到哪一刻由 shared/anim-phase 判；这里只管从 getAnimations 取记录、改 startTime。
// kernel 的提交口对登记过的面板调（keepAnimationPhases）；改 startTime 不断开 CSS——时长、暂停、撤掉动画名照样跟着样式走
import { animPhaseCarries, type AnimPhaseRecord } from '../shared/anim-phase'

export interface AnimPhaseKeep {
  /** 动画归谁（编队按舰那一行），同名动画只在同一归属里对 */
  scopeOf: (target: Element) => string
  /** 也要接上的一次性动画名（留在 HTML 里的状态入场、淡出） */
  oneShots: ReadonlySet<string>
}

type Entry = { anim: CSSAnimation; record: AnimPhaseRecord }

const cssAnimationsIn = (root: HTMLElement): CSSAnimation[] =>
  typeof root.getAnimations === 'function'
    ? (root.getAnimations({ subtree: true }).filter((anim) => 'animationName' in anim) as CSSAnimation[])
    : []

const entriesIn = (root: HTMLElement, keep: AnimPhaseKeep): Entry[] => {
  const now = document.timeline?.currentTime
  const entries: Entry[] = []
  for (const anim of cssAnimationsIn(root)) {
    // 暂停着的不碰：拨起点等于让它跑起来，跟样式里的暂停对不上
    if (anim.playState === 'paused') continue
    const effect = anim.effect as KeyframeEffect | null
    const target = effect?.target
    if (!effect || !target) continue
    const timing = effect.getTiming()
    const startTime = typeof anim.startTime === 'number' ? anim.startTime : null
    const currentTime = typeof anim.currentTime === 'number' ? anim.currentTime : null
    // 还没定下起点（刚挂上、等下一帧）就按「现在减去已走的时间」算
    const start = startTime ?? (typeof now === 'number' && currentTime != null ? now - currentTime : null)
    entries.push({
      anim,
      record: {
        scope: keep.scopeOf(target),
        name: anim.animationName,
        pseudo: effect.pseudoElement ?? '',
        duration: Number(timing.duration) || 0,
        delay: timing.delay ?? 0,
        iterations: timing.iterations ?? 1,
        direction: timing.direction ?? 'normal',
        start,
      },
    })
  }
  return entries
}

/** 换 DOM 之前调，换完调它返回的那个函数 */
export const holdAnimationPhases = (root: HTMLElement, keep: AnimPhaseKeep): (() => void) => {
  const old = entriesIn(root, keep)
  if (!old.length) return () => {}
  return () => {
    const fresh = entriesIn(root, keep)
    const carries = animPhaseCarries(old.map((e) => e.record), fresh.map((e) => e.record), keep.oneShots)
    for (const { index, start } of carries) fresh[index].anim.startTime = start
  }
}
