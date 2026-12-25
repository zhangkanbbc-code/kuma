// 沙盘换装备：某艘舰在沙盘里另配的一套，以及把它套回舰上的算法。
//
// 只在沙盘里生效，不写回游戏也不进账本。没换过装备的舰一律照游戏里的现状走，
// 换过之后那一艘整套固定下来——按格混着跟的话，游戏里挪一次炮，沙盘里
// 另外几格就跟着莫名变了。
import type { PlayerShip, SlotitemInstance } from './mg-types'
import type { FitStats } from './fit-bonus'

/** 一格里的装备。id 是主数据号，不是持有实例号：没有的装备也能摆 */
export interface SandboxItem {
  id: number
  lv: number // 改修 0–10
  alv: number // 熟练度 0–7
}

export interface SandboxLoadout {
  /** 配这一套时的形态；改造之后格数与能装的都变了，这一套不再生效 */
  form: number
  slots: (SandboxItem | null)[]
  ex: SandboxItem | null
}

export type SandboxLoadouts = Record<string, SandboxLoadout>

export const SANDBOX_MAX_STAR = 10
export const SANDBOX_MAX_ALV = 7

const clampInt = (value: unknown, max: number): number => {
  const number = Math.floor(Number(value))
  return Number.isFinite(number) ? Math.min(max, Math.max(0, number)) : 0
}

export const sandboxItem = (id: number, lv: unknown = 0, alv: unknown = 0): SandboxItem => ({
  id,
  lv: clampInt(lv, SANDBOX_MAX_STAR),
  alv: clampInt(alv, SANDBOX_MAX_ALV),
})

// ---- 虚拟实例号 ----
//
// 制空、索敌、带路、远征这些算法认的都是「实例号 → 装备」。沙盘里的装备没有实例，
// 就把内容直接编进号里：同一个号永远是同一件，不必另存一张会过期的登记表，
// 也不会混进库存计数（那边数的是账本里的实例）。游戏的实例号离这个号段很远。

const ITEM_BASE = 1_000_000_000

export const sandboxInstanceId = (item: SandboxItem): number =>
  ITEM_BASE + item.id * 1000 + item.lv * 10 + item.alv

const virtualInstances = new Map<number, SlotitemInstance>()

/** 按实例号取装备；号落在沙盘号段时现场解出来，其余照查账本。 */
export const slotitemById = (
  slotitems: Record<number, SlotitemInstance>,
  id: number,
): SlotitemInstance | undefined => {
  if (!(id >= ITEM_BASE)) return slotitems[id]
  let found = virtualInstances.get(id)
  if (!found) {
    const code = id - ITEM_BASE
    found = {
      mstId: Math.floor(code / 1000),
      level: Math.floor((code % 1000) / 10),
      alv: code % 10,
      locked: false,
    }
    virtualInstances.set(id, found)
  }
  return found
}

// ---- 存取 ----

const readItem = (value: any): SandboxItem | null =>
  Number.isInteger(value?.id) && value.id > 0 ? sandboxItem(value.id, value.lv, value.alv) : null

/** 偏好文件里读出来的东西不可信：形状不对的整艘丢掉，不猜。 */
export const readSandboxLoadouts = (value: unknown): SandboxLoadouts => {
  const out: SandboxLoadouts = {}
  if (!value || typeof value !== 'object' || Array.isArray(value)) return out
  for (const [rosterId, raw] of Object.entries<any>(value)) {
    if (!(Number(rosterId) > 0) || !(raw?.form > 0) || !Array.isArray(raw.slots)) continue
    out[rosterId] = { form: raw.form, slots: raw.slots.map(readItem), ex: readItem(raw.ex) }
  }
  return out
}

/** 她现在身上这一套（游戏里的真实装备）。 */
export const currentLoadoutOf = (
  ship: PlayerShip,
  slotNum: number,
  itemOf: (instanceId: number) => SlotitemInstance | undefined,
): SandboxLoadout => {
  const read = (id: number | undefined) => {
    const instance = id != null && id > 0 ? itemOf(id) : undefined
    return instance ? sandboxItem(instance.mstId, instance.level, instance.alv) : null
  }
  return {
    form: ship.shipId,
    slots: Array.from({ length: slotNum }, (_, index) => read(ship.slot[index])),
    ex: read(ship.slotEx),
  }
}

const sameItem = (a: SandboxItem | null, b: SandboxItem | null): boolean =>
  a === b || (!!a && !!b && a.id === b.id && a.lv === b.lv && a.alv === b.alv)

export const sameSandboxLoadout = (a: SandboxLoadout, b: SandboxLoadout): boolean =>
  a.form === b.form &&
  a.slots.length === b.slots.length &&
  a.slots.every((item, index) => sameItem(item, b.slots[index])) &&
  sameItem(a.ex, b.ex)

// ---- 套回舰上 ----

/** 装备主数据里用得上的几项原始值（字段名照 mg.master.slotitems） */
export interface SandboxItemMaster {
  houg: number
  raig: number
  tyku: number
  souk: number
  houk: number
  tais: number
  saku: number
}

export interface SandboxShipInput {
  ship: PlayerShip
  loadout: SandboxLoadout
  /** 她真实身上那一套（currentLoadoutOf） */
  current: SandboxLoadout
  masterOf: (mstId: number) => SandboxItemMaster | undefined
  /** 某一格的搭载上限 */
  capacityOf: (slotIndex: number) => number
  /** 这一套装备的可见加成；资料没读到时给空对象，按没有加成差处理 */
  fitOf: (items: readonly SandboxItem[]) => FitStats
  /** 这一套装备下的航速 */
  speedOf: (items: readonly SandboxItem[]) => number
}

const itemsOf = (loadout: SandboxLoadout): SandboxItem[] =>
  [...loadout.slots, loadout.ex].filter((item): item is SandboxItem => item !== null)

const PANEL = [
  ['karyoku', 'houg', 'fire'],
  ['raisou', 'raig', 'torpedo'],
  ['taiku', 'tyku', 'aa'],
  ['soukou', 'souk', 'armor'],
  ['kaihi', 'houk', 'evasion'],
  ['taisen', 'tais', 'asw'],
  ['sakuteki', 'saku', 'los'],
] as const

/**
 * 换上沙盘那套之后的舰。
 *
 * 面板走**差值**：现面板 −（现装备原始值 + 加成）+（新装备原始值 + 加成）。
 * 现面板是游戏给的，没换的那几件在两边抵消，资料里缺一条加成只在换到或换掉它时才显出来。
 * 航速同理：涡轮、锅炉没动就沿用游戏给的当前值，动了才查表。
 * 耐久、运、燃弹、士气与装备无关，原样带过去。
 */
export const applySandboxLoadout = (input: SandboxShipInput): PlayerShip => {
  const { ship, loadout, current, masterOf, capacityOf, fitOf, speedOf } = input
  const before = itemsOf(current)
  // 补强增设没开的舰摆不了那一格（存着的那件不删：开了孔就用得上）
  const worn: SandboxLoadout = ship.slotEx === 0 ? { ...loadout, ex: null } : loadout
  const after = itemsOf(worn)
  const fitBefore = fitOf(before)
  const fitAfter = fitOf(after)
  const total = (items: readonly SandboxItem[], key: (typeof PANEL)[number][1]) =>
    items.reduce((sum, item) => sum + (masterOf(item.id)?.[key] ?? 0), 0)
  const panel: Partial<PlayerShip> = {}
  for (const [field, raw, fit] of PANEL) {
    panel[field] = Math.max(
      0,
      ship[field] - total(before, raw) - (fitBefore[fit] ?? 0) + total(after, raw) + (fitAfter[fit] ?? 0),
    )
  }
  const slotOf = (item: SandboxItem | null) => (item ? sandboxInstanceId(item) : -1)
  const speedBefore = speedOf(before)
  const speedAfter = speedOf(after)
  return {
    ...ship,
    ...panel,
    soku: speedBefore === speedAfter ? ship.soku : speedAfter,
    slot: ship.slot.map((id, index) => (index < worn.slots.length ? slotOf(worn.slots[index]) : id)),
    slotEx: ship.slotEx === 0 ? 0 : slotOf(worn.ex),
    // 没换的那一格沿用现在的搭载数，换了的按补满算
    onslot: ship.onslot.map((count, index) =>
      index >= worn.slots.length || sameItem(worn.slots[index], current.slots[index] ?? null)
        ? count
        : capacityOf(index)),
  }
}

// ---- 可选的装备 ----

export interface SandboxEquipChoice {
  item: SandboxItem
  /** 这一档（同改修、同熟练度）手上有几件；0 = 没有这件装备 */
  owned: number
}

/**
 * 一格能选的全部装备：持有的按改修与熟练度分档各列一条，没有的列一条 ★0。
 * 持有的排前面；同一类里照主数据号排，与图鉴一致。
 */
export const sandboxEquipChoices = (
  /** 能装的装备 → 至少要改修到几星 */
  allowed: ReadonlyMap<number, number>,
  instances: Iterable<Pick<SlotitemInstance, 'mstId' | 'level' | 'alv'>>,
): SandboxEquipChoice[] => {
  const counts = new Map<number, Map<number, SandboxEquipChoice>>()
  for (const instance of instances) {
    const minStar = allowed.get(instance.mstId)
    if (minStar === undefined || instance.level < minStar) continue
    const item = sandboxItem(instance.mstId, instance.level, instance.alv)
    const variants = counts.get(item.id) ?? new Map<number, SandboxEquipChoice>()
    counts.set(item.id, variants)
    const key = item.lv * 10 + item.alv
    const found = variants.get(key)
    if (found) found.owned += 1
    else variants.set(key, { item, owned: 1 })
  }
  const owned: SandboxEquipChoice[] = []
  const missing: SandboxEquipChoice[] = []
  for (const [id, minStar] of [...allowed].sort((a, b) => a[0] - b[0])) {
    const variants = counts.get(id)
    if (variants) {
      owned.push(...[...variants.values()].sort((a, b) => b.item.lv - a.item.lv || b.item.alv - a.item.alv))
    } else {
      missing.push({ item: sandboxItem(id, minStar), owned: 0 })
    }
  }
  return [...owned, ...missing]
}
