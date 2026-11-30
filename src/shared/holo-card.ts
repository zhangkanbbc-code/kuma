// 增强视觉效果 · 全息卡（维护者 2026-11-29 定：图鉴目录卡片三案里选 B「全息卡」）：
// 鼠标移到舰娘目录的头像卡上，卡跟着指针微微倾斜、反光点跟着走，虹档的全息随角度变色；移开回正。
// 这里只管「指针在卡上的位置 → 四个 CSS 变量」，样式在 index.html（:root[data-enhanced-fx] 下），接线在 ji.ts。
// 纯逻辑层，无 DOM/Electron 依赖。

/**
 * 目录卡的框分四档（行上挂 data-holo）：glass 只有玻璃；gold 金属金框；rainbow 彩虹框（虹档全息）；prism 彩虹掺金。
 * 2026-11-29 他要「图鉴的其他几个界面也接入这个」：深海、海域、道具没有稀有度，一律 glass
 */
export type HoloTier = 'glass' | 'gold' | 'rainbow' | 'prism'

/** 舰娘稀有度（api_backs）：SS稀有金框、S虹 / 虹彩虹框、SS虹掺金，其余只有玻璃 */
export const holoTierOfShip = (backs: number): HoloTier =>
  backs >= 8 ? 'prism' : backs >= 6 ? 'rainbow' : backs === 5 ? 'gold' : 'glass'

/**
 * 装备稀有度（api_rare）按图鉴里显示的星数分：★3 金框、★4 彩虹框、★5（图鉴最多显示五颗）掺金，其余只有玻璃。
 * 主数据玩家装备 0～2 星 157 件、3 星 157、4 星 158、5 星及以上 113（2026-11-29 快照），四档大致各占四分之一，
 * 与舰娘四档的比例相近；照「2 星起就叫ホロ」分的话九成都闪，就不稀罕了
 */
export const holoTierOfEquip = (rare: number): HoloTier =>
  rare >= 5 ? 'prism' : rare === 4 ? 'rainbow' : rare === 3 ? 'gold' : 'glass'

/** 最多倾斜几度（指针在卡的边缘时） */
export const HOLO_TILT_MAX_DEG = 7

export interface HoloRect {
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
}

export interface HoloTilt {
  /** 绕竖轴转（指针在右半边时右边往里倒），挂成 --holo-rx */
  readonly rx: string
  /** 绕横轴转（指针在上半边时上边往里倒），挂成 --holo-ry */
  readonly ry: string
  /** 指针在卡上的横向位置 0..1（不带单位），挂成 --holo-x：虹档全息条按它平移 */
  readonly x: string
  /** 反光点离卡左上角多远（px），挂成 --holo-gx / --holo-gy：反光点按它平移 */
  readonly gx: string
  readonly gy: string
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v))

/**
 * 指针（与 rect 同一套坐标）在卡上的位置 → 倾斜角、全息条的平移比例与反光点的偏移；指针跑出卡外按边缘算。
 * 反光点与全息条都靠平移（transform）跟着走，不靠改背景位置——后者每动一下都要重画（2026-11-29 真实界面实测每次多 0.8ms）。
 * 倾斜按半度、全息条按 1%、反光点按整像素取整：指针挪不到一格时输出不变，接线那边就不写、不触发重排
 */
export const holoTiltOf = (clientX: number, clientY: number, rect: HoloRect): HoloTilt => {
  const x = rect.width > 0 ? clamp01((clientX - rect.left) / rect.width) : 0.5
  const y = rect.height > 0 ? clamp01((clientY - rect.top) / rect.height) : 0.5
  const deg = (v: number) => `${(Math.round(v * 4 * HOLO_TILT_MAX_DEG) / 2).toFixed(1)}deg`
  return {
    rx: deg(x - 0.5),
    ry: deg(0.5 - y),
    x: x.toFixed(2),
    gx: `${Math.round(x * Math.max(0, rect.width))}px`,
    gy: `${Math.round(y * Math.max(0, rect.height))}px`,
  }
}
