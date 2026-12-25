// 沙盘编成：一支不存在于游戏里的舰队，用来在出击前试搭配。
//
// 状态放在这里而不是编队卷里，是因为它有好几个消费方：
//   · 编队卷「沙盘」页 —— 选人、换装备、看指标
//   · 海域详情的路线预测、远征的条件检查、任务的编成检查 —— 都把它当成一支可选舰队
// 后几样才是它真正的用处：这些判定本来只认游戏里的舰队，
// 想试一套编成得先去游戏里真拖完。
import {
  hangarSlotCapacity,
  mg,
  onUiPreferenceChange,
  trackMountCleanup,
  uiGet,
  uiSet,
} from './kernel'
import { ensureFitPack, fitGroupEstimate, fitPack, fitShipViewOf } from './fit-pack'
import { expectedFitBonus } from '../shared/fit-bonus'
import {
  applySandboxLoadout,
  currentLoadoutOf,
  readSandboxLoadouts,
  sameSandboxLoadout,
  type SandboxItem,
  type SandboxLoadout,
  type SandboxLoadouts,
} from '../shared/sandbox-loadout'
import { shipSpeedOf } from '../shared/ship-speed'
import type { FitStats } from '../shared/fit-bonus'
import type { Deck, PlayerShip } from '../shared/mg-types'
import type { QpSandboxShip } from '../shared/qp-types'

/** 用负数占位：tab 与 deck.id 共用一套编号，而游戏的舰队 id 从 1 起。 */
export const SANDBOX_DECK_ID = -1
export const SANDBOX_CAP = 6

const KEY = 'ru.sandbox'
// 不能叫 'ru.sandbox.…'：配置按点号拆路径，挂在成员名单那个数组下面的键写盘时会被丢掉
const LOADOUT_KEY = 'ru.sandboxLoadout'

let ships: number[] = (uiGet<number[]>(KEY, []) ?? []).filter(
  (id) => Number.isInteger(id) && id > 0,
)
onUiPreferenceChange(KEY, () => { ships = uiGet<number[]>(KEY, []) })

let loadouts = readSandboxLoadouts(uiGet(LOADOUT_KEY, {}))
onUiPreferenceChange(LOADOUT_KEY, () => {
  loadouts = readSandboxLoadouts(uiGet(LOADOUT_KEY, {}))
  wantFitPack()
})

// ---- 变化通知 ----

const listeners = new Set<() => void>()
/** 沙盘换人、换装备，或装备加成资料读到了（面板会跟着变）。退订随装配作用域。 */
export const onSandboxChange = (cb: () => void) => {
  onUiPreferenceChange(KEY, cb)
  onUiPreferenceChange(LOADOUT_KEY, cb)
  listeners.add(cb)
  trackMountCleanup(() => listeners.delete(cb))
}

// 加成资料只有真换过装备才用得上，没换过的人开机不为它多读一次盘
let fitPackWanted = false
const wantFitPack = () => {
  if (fitPackWanted || !Object.keys(loadouts).length) return
  fitPackWanted = true
  void ensureFitPack().then((pack) => {
    if (pack) for (const cb of listeners) cb()
    else fitPackWanted = false // 没读到：下回换装备时再要一次
  })
}
wantFitPack()

// ---- 成员 ----

/** 当前沙盘成员（rosterId）。解体/改造掉的自动掉出——存的是 rosterId，查不到就是没了。 */
export const sandboxRosterIds = (): number[] => ships.filter((id) => mg.ships[id])

const writeLoadouts = (change: (next: SandboxLoadouts) => void) => {
  loadouts = readSandboxLoadouts(uiGet(LOADOUT_KEY, {})) // 基线要包含对窗刚改的那几艘
  change(loadouts)
  uiSet(LOADOUT_KEY, loadouts)
  wantFitPack()
}

/** 进出沙盘都从她现在身上这一套重新开始，不把上回试的装备带回来 */
const dropLoadouts = (rosterIds: readonly number[]) => {
  if (!rosterIds.some((id) => loadouts[id])) return
  writeLoadouts((next) => { for (const id of rosterIds) delete next[id] })
}

export const sandboxAdd = (rosterId: number): boolean => {
  ships = uiGet<number[]>(KEY, [])
  if (!(rosterId > 0) || ships.includes(rosterId) || sandboxRosterIds().length >= SANDBOX_CAP) {
    return false
  }
  dropLoadouts([rosterId])
  ships.push(rosterId)
  uiSet(KEY, ships)
  return true
}

export const sandboxRemove = (rosterId: number) => {
  ships = uiGet<number[]>(KEY, [])
  ships = ships.filter((id) => id !== rosterId)
  uiSet(KEY, ships)
  dropLoadouts([rosterId])
}

export const sandboxClear = () => {
  uiGet<number[]>(KEY, []) // 清空是显式整队操作，基线也要包含对窗刚加入的成员。
  ships = []
  uiSet(KEY, ships)
  dropLoadouts(Object.keys(loadouts).map(Number))
}

// ---- 换装备 ----

const slotNumOf = (ship: PlayerShip): number =>
  mg.master.ships[ship.shipId]?.slotNum ?? ship.slot.length

const realLoadoutOf = (ship: PlayerShip): SandboxLoadout =>
  currentLoadoutOf(ship, slotNumOf(ship), (id) => mg.slotitems[id])

/** 她在沙盘里另配的那一套。没换过、改造换了形态、或格数对不上时为 null（转换型改造换回来就又生效）。 */
const ownLoadoutOf = (ship: PlayerShip): SandboxLoadout | null => {
  const loadout = loadouts[ship.id]
  return loadout?.form === ship.shipId && loadout.slots.length === slotNumOf(ship) ? loadout : null
}

/** 沙盘里她身上摆的是什么：换过就是换过的那套，没换过就是现在游戏里的 */
export const sandboxLoadoutOf = (ship: PlayerShip): SandboxLoadout =>
  ownLoadoutOf(ship) ?? realLoadoutOf(ship)

/** 她在沙盘里换过装备、已经不跟着游戏走了。全卸空也算，所以不能看身上有没有沙盘装备。 */
export const sandboxAdjusted = (rosterId: number): boolean => {
  const ship = mg.ships[rosterId]
  return !!ship && ownLoadoutOf(ship) !== null
}

/** 换一格。index 等于常规格数时是补强增设。她已经不在沙盘里（另一窗刚移出）就不动。 */
export const sandboxSetItem = (rosterId: number, index: number, item: SandboxItem | null) => {
  const ship = mg.ships[rosterId]
  if (!ship || !sandboxRosterIds().includes(rosterId)) return
  writeLoadouts((next) => {
    const loadout = structuredClone(sandboxLoadoutOf(ship))
    if (index < loadout.slots.length) loadout.slots[index] = item
    else loadout.ex = item
    // 换回和现在一模一样就不算换过：之后照旧跟着游戏里的装备走
    if (sameSandboxLoadout(loadout, realLoadoutOf(ship))) delete next[rosterId]
    else next[rosterId] = loadout
  })
}

export const sandboxRestore = (rosterId: number) => dropLoadouts([rosterId])

// 同一次渲染里同一艘会被问很多遍（度量、发动率、索敌贡献各一遍），
// 而换装要跑两趟加成查表。输入都是整体换新对象的，按身份比就够。
const shipCache = new Map<number, { key: readonly unknown[]; ship: PlayerShip }>()

/** 沙盘里的她：换过装备就按那一套重算面板、航速、搭载，没换过就是本人。 */
export const sandboxShip = (rosterId: number): PlayerShip | undefined => {
  const ship = mg.ships[rosterId]
  const loadout = ship && ownLoadoutOf(ship)
  if (!ship || !loadout) return ship
  const pack = fitPack()
  const key = [ship, loadout, mg.slotitems, mg.master.ships, mg.master.slotitems, pack]
  const cached = shipCache.get(rosterId)
  if (cached && cached.key.every((value, index) => value === key[index])) return cached.ship
  const master = mg.master.ships[ship.shipId]
  const view = fitShipViewOf(ship.shipId)
  const built = applySandboxLoadout({
    ship,
    loadout,
    current: realLoadoutOf(ship),
    masterOf: (mstId) => mg.master.slotitems[mstId],
    capacityOf: (index) => hangarSlotCapacity(rosterId, index, master?.maxEq?.[index] ?? 0),
    fitOf: (items): FitStats =>
      pack && view
        ? expectedFitBonus(
            pack.data,
            view,
            items.map((item) => ({
              mstId: item.id,
              star: item.lv,
              type2: mg.master.slotitems[item.id]?.type2,
            })),
            fitGroupEstimate,
          ).stats
        : {},
    speedOf: (items) =>
      shipSpeedOf(
        {
          mstId: ship.shipId,
          ctype: master?.ctype ?? 0,
          stype: master?.stype ?? 0,
          baseSpeed: master?.soku ?? ship.soku,
        },
        items.map((item) => ({ mstId: item.id, level: item.lv })),
      ),
  })
  shipCache.set(rosterId, { key, ship: built })
  return built
}

/**
 * 把沙盘包成一支 Deck。
 *
 * 制空、索敌、TP、路线预测这些算法本来就只吃「一队舰」，跟舰队是不是真的存在无关，
 * 所以喂一支虚拟 Deck 就能整套复用，不必为 what-if 再写一遍。
 */
export const sandboxDeck = (): Deck => ({
  id: SANDBOX_DECK_ID,
  name: '沙盘编成',
  mission: [0, 0, 0, 0],
  ships: sandboxRosterIds(),
})

/** 一支队的舰。沙盘那支取换过装备之后的样子，其余照账本。 */
export const deckShips = (deck: Deck): PlayerShip[] =>
  deck.ships
    .filter((id) => id > 0)
    .map((id) => (deck.id === SANDBOX_DECK_ID ? sandboxShip(id) : mg.ships[id]))
    .filter((ship): ship is PlayerShip => !!ship)

/** 任务编成检查在主进程算，它看不到沙盘：把判定用得上的几项随查询带过去。空沙盘不带。 */
export const sandboxQuestFleet = (): QpSandboxShip[] | undefined => {
  const fleet = deckShips(sandboxDeck())
  return fleet.length
    ? fleet.map((ship) => ({ mstId: ship.shipId, lv: ship.lv, soku: ship.soku }))
    : undefined
}
