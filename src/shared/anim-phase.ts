// 整块换 DOM 时把还在跑的动画接上（维护者 2026-11-30 报「游戏内出现加载的时候编队页面的动画也会重新刷新一次」）。
// 游戏切场景（回港、出击、演习）那一下要发 port 等报文，疲劳、补给这类数字一变，面板就整块换 innerHTML，
// 新元素上的 CSS 动画全部从第 0 帧起：中破呼吸、大破心跳、进水的浪、入渠扫描齐刷刷重来一遍，
// 击沉行的碎裂入场又播一次。这里只做判断：旧 DOM 上哪一条动画能交给新 DOM 上的哪一条、新的从时间轴哪一刻起算。
// 拿 Element.getAnimations 取记录、改 startTime 的那一层在渲染层（renderer/anim-phase）

export interface AnimPhaseRecord {
  /** 归属：同一艘舰那一行、或面板里同一块（调用方给，空串＝面板本身） */
  scope: string
  /** CSS animation-name */
  name: string
  /** '::before' / '::after'，元素本身为空串 */
  pseudo: string
  duration: number
  delay: number
  /** Infinity＝常驻循环 */
  iterations: number
  direction: string
  /** 在文档时间轴上的起点（ms）；还没定下来就是 null */
  start: number | null
}

export interface AnimPhaseCarry {
  /** 新记录在 fresh 里的下标 */
  index: number
  /** 新动画在时间轴上的起点 */
  start: number
}

/**
 * 旧记录与新记录逐条配对：同一归属、同名、同一伪元素，按出现顺序第 n 条对第 n 条（入渠气泡那种一行好几颗也对得上）。
 * 配上了还要节奏一样（时长、圈数、方向），换了档（中破→大破换成另一条动画、时长变了）就让新的从头起。
 *
 * - 常驻循环：延迟一样就照旧起点；两边延迟都 ≤ 0（错相用的负延迟、进水层挨打后拨回 0 的那道浪）
 *   就换算成同一相位。新的是正延迟（挨打那一拍后才起的故障闪）不接，照编排等它那一拍。
 * - 一次性的：只接 oneShots 点名的（击沉入场、淡出这类留在 HTML 里的状态动画），延迟也得一样；
 *   挨打那些不接——上一战打完的那份还挂着，下一战又挨打时得重新播
 */
export const animPhaseCarries = (
  old: readonly AnimPhaseRecord[],
  fresh: readonly AnimPhaseRecord[],
  oneShots: ReadonlySet<string>,
): AnimPhaseCarry[] => {
  const slotOf = (rec: AnimPhaseRecord) => `${rec.scope}\u0000${rec.name}\u0000${rec.pseudo}`
  const byKey = new Map<string, AnimPhaseRecord>()
  const seen = new Map<string, number>()
  const keyOf = (rec: AnimPhaseRecord) => {
    const slot = slotOf(rec)
    const n = seen.get(slot) ?? 0
    seen.set(slot, n + 1)
    return `${slot}\u0000${n}`
  }
  for (const rec of old) byKey.set(keyOf(rec), rec)
  seen.clear()
  const carries: AnimPhaseCarry[] = []
  fresh.forEach((rec, index) => {
    const prev = byKey.get(keyOf(rec))
    if (!prev || prev.start == null || !Number.isFinite(prev.start)) return
    if (prev.duration !== rec.duration || prev.iterations !== rec.iterations || prev.direction !== rec.direction) return
    if (rec.iterations === Infinity) {
      if (prev.delay === rec.delay) carries.push({ index, start: prev.start })
      else if (prev.delay <= 0 && rec.delay <= 0) carries.push({ index, start: prev.start + prev.delay - rec.delay })
      return
    }
    if (oneShots.has(rec.name) && prev.delay === rec.delay) carries.push({ index, start: prev.start })
  })
  return carries
}
