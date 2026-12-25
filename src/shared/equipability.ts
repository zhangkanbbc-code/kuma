export interface EquipabilityMaster {
  api_mst_ship?: any[]
  api_mst_stype?: any[]
  api_mst_slotitem?: any[]
  api_mst_equip_ship?: Record<string, any>
  api_mst_equip_exslot?: any[]
  api_mst_equip_limit_exslot?: Record<string, any> | null
  api_mst_equip_exslot_ship?: Record<string, any> | null
}

export interface EquipableTypeRule {
  id: number
  only: number[] | null
}

const positiveIds = (value: unknown): number[] =>
  Array.isArray(value)
    ? value.map(Number).filter((id) => Number.isInteger(id) && id > 0)
    : []

// ---- 按主数据身份建的查表索引 ----
//
// 判定本身是纯查表，但三份原始数据都是数组：每问一次「这舰能不能装这件」，
// 原来都要 .find 线性扫一遍全表（舰 ~1500 行、装备 ~1500 行），还要现建一次
// 该舰的类别规则表。组合实验室一次重绘要问上千次，装备图鉴的「谁能装」
// 更是全舰枚举——同一份不变的主数据被反复扫。
//
// 索引挂在主数据对象本身上（WeakMap）：主数据换了新对象，旧索引自然连同旧数据
// 一起被回收，新对象第一次用时重建。不需要任何手动失效调用，也就不存在
// 「换了 start2 却忘了清缓存」这种失效漏洞。
interface ShipRules {
  list: EquipableTypeRule[]
  byType: Map<number, EquipableTypeRule>
}
interface MasterIndex {
  ships: Map<number, any>
  stypes: Map<number, any>
  equips: Map<number, any>
  rules: Map<number, ShipRules>
}
const masterIndexes = new WeakMap<object, MasterIndex>()

// 与原来的 .find 同口径：命中第一条，重复 api_id 不覆盖；id 取不出数的行不进表
const indexById = (rows: any[] | undefined): Map<number, any> => {
  const map = new Map<number, any>()
  for (const entry of rows ?? []) {
    const id = Number(entry?.api_id)
    if (Number.isFinite(id) && !map.has(id)) map.set(id, entry)
  }
  return map
}

const masterIndexOf = (master: EquipabilityMaster): MasterIndex => {
  const existing = masterIndexes.get(master)
  if (existing) return existing
  const built: MasterIndex = {
    ships: indexById(master.api_mst_ship),
    stypes: indexById(master.api_mst_stype),
    equips: indexById(master.api_mst_slotitem),
    rules: new Map(),
  }
  masterIndexes.set(master, built)
  return built
}

const buildTypeRules = (
  master: EquipabilityMaster,
  shipMstId: number,
): EquipableTypeRule[] => {
  const override = master.api_mst_equip_ship?.[`${shipMstId}`]?.api_equip_type
  if (override && typeof override === 'object') {
    return Object.entries(override)
      .map(([id, value]) => ({
        id: Number(id),
        only: Array.isArray(value) ? positiveIds(value) : null,
      }))
      .filter((entry) => Number.isInteger(entry.id) && entry.id > 0)
      .sort((a, b) => a.id - b.id)
  }

  const index = masterIndexOf(master)
  const ship = index.ships.get(shipMstId)
  if (!ship) return []
  const stype = index.stypes.get(Number(ship.api_stype))
  const table = stype?.api_equip_type
  if (!table || typeof table !== 'object') return []
  return Object.entries(table)
    .filter(([, value]) => Number(value) === 1)
    .map(([id]) => ({ id: Number(id), only: null }))
    .filter((entry) => Number.isInteger(entry.id) && entry.id > 0)
    .sort((a, b) => a.id - b.id)
}

const shipRulesOf = (master: EquipabilityMaster, shipMstId: number): ShipRules => {
  const index = masterIndexOf(master)
  const cached = index.rules.get(shipMstId)
  if (cached) return cached
  const list = buildTypeRules(master, shipMstId)
  const built: ShipRules = { list, byType: new Map(list.map((rule) => [rule.id, rule])) }
  index.rules.set(shipMstId, built)
  return built
}

/**
 * 常规装备槽的权威口径：
 * - api_mst_equip_ship 有该舰条目时，以单舰矩阵为完整覆盖；
 * - 否则回退 api_mst_stype 的舰种默认矩阵。
 *
 * only === null 表示该类别全部可装；number[] 表示仅可装列出的具体装备。
 *
 * 返回的是**按主数据身份缓存的同一个数组**，调用方不要就地改它（现有三处
 * 调用方都只读：.find / .map / 逐条判定）。
 */
export const equipableTypeRulesForShip = (
  master: EquipabilityMaster | null | undefined,
  shipMstId: number,
): EquipableTypeRule[] => {
  if (!master || !Number.isInteger(shipMstId) || shipMstId <= 0) return []
  return shipRulesOf(master, shipMstId).list
}

export const shipCanEquipItem = (
  master: EquipabilityMaster | null | undefined,
  shipMstId: number,
  equipMstId: number,
): boolean => {
  if (!master || !Number.isInteger(shipMstId) || shipMstId <= 0) return false
  const equip = masterIndexOf(master).equips.get(equipMstId)
  const typeId = Array.isArray(equip?.api_type) ? Number(equip.api_type[2]) : 0
  if (!typeId) return false
  const rule = shipRulesOf(master, shipMstId).byType.get(typeId)
  if (!rule) return false
  return rule.only == null || rule.only.includes(equipMstId)
}

/** 补强增设的装备规则。三张表语义不同，不能混为一谈。 */
export interface ExslotRules {
  /** 可装的类别：全舰通用（api_mst_equip_exslot）扣掉该舰的例外 */
  types: number[]
  /** 该舰从通用类别里排除的（api_mst_equip_limit_exslot，键是**舰** mstId） */
  excludedTypes: number[]
  /**
   * 单件特许（api_mst_equip_exslot_ship，键是**装备** mstId，不是舰 id）。
   * 条件 api_ship_ids / api_stypes / api_ctypes 都是 Record<id,1> 而非数组；stype 99 = 全舰种。
   */
  extras: { id: number; reqLv: number }[]
}

export const exslotRulesForShip = (
  master: EquipabilityMaster | null | undefined,
  shipMstId: number,
): ExslotRules => {
  const excludedTypes = positiveIds(master?.api_mst_equip_limit_exslot?.[`${shipMstId}`])
  const universal = Array.isArray(master?.api_mst_equip_exslot) ? master.api_mst_equip_exslot : []
  const types = universal.filter((id) => !excludedTypes.includes(id))
  const ship = master ? masterIndexOf(master).ships.get(shipMstId) : undefined
  const table = master?.api_mst_equip_exslot_ship
  const extras: ExslotRules['extras'] = []
  if (ship && table && typeof table === 'object') {
    const hit = (rec: any, id: number | undefined) =>
      !!rec && typeof rec === 'object' && id != null && rec[`${id}`] != null
    for (const [equipId, cond] of Object.entries<any>(table)) {
      if (
        hit(cond?.api_ship_ids, shipMstId) ||
        hit(cond?.api_stypes, ship.api_stype) ||
        hit(cond?.api_stypes, 99) || // 99 = 不限舰种
        hit(cond?.api_ctypes, ship.api_ctype)
      ) {
        extras.push({ id: Number(equipId), reqLv: cond?.api_req_level ?? 0 })
      }
    }
  }
  return { types, excludedTypes, extras }
}

/**
 * 补强增设能装的装备 → 至少要改修到几星。
 *
 * 前提是**常规格也装得上**：单件特许表里有「全舰种」这种写法（改良型涡轮），
 * 照字面读会让海防舰也能装涡轮。拿账本里 1606 条真实的补强配装对过，没有反例。
 */
export const exslotEquipsForShip = (
  master: EquipabilityMaster | null | undefined,
  shipMstId: number,
): Map<number, number> => {
  const out = new Map<number, number>()
  if (!master) return out
  const rules = exslotRulesForShip(master, shipMstId)
  const types = new Set(rules.types.map(Number))
  for (const [id, equip] of masterIndexOf(master).equips) {
    if (types.has(Number(equip?.api_type?.[2])) && shipCanEquipItem(master, shipMstId, id)) out.set(id, 0)
  }
  for (const extra of rules.extras) {
    if (!out.has(extra.id) && shipCanEquipItem(master, shipMstId, extra.id)) out.set(extra.id, extra.reqLv)
  }
  return out
}

export const equipableFriendlyShipIds = (
  master: EquipabilityMaster | null | undefined,
  equipMstId: number,
): number[] =>
  (master?.api_mst_ship ?? [])
    .filter(
      (ship: any) =>
        Number(ship?.api_id) > 0 &&
        Number(ship?.api_sortno) > 0 &&
        shipCanEquipItem(master, Number(ship.api_id), equipMstId),
    )
    .map((ship: any) => Number(ship.api_id))
    .sort((a, b) => a - b)
