// 沙盘换装备：舰娘展开行里的那一块，和点开一格之后的装备浮层。
//
// 换的只是沙盘里的这一份（state 在 ../sandbox-fleet），不碰游戏，也不进账本。
// 浮层挂 body 不挂面板：模块面板既裁 overflow 又有 transform 包含块，
// 挂在里面的 absolute 会被裁掉、fixed 会按面板而不是视口定位（同 ji-lab-suggest）。
// 另有一条好处：面板随报文重画时，正敲着字的搜索框不会跟着被换掉。
import {
  esc,
  hangarExpansionOf,
  mg,
  onFilterInput,
  queryMasterRaw,
  trackMountCleanup,
} from '../kernel'
import { isAviationEquipType } from '../equip-category'
import { equipTypeIconHtml } from '../equip-icon'
import { entityNamePlain } from '../localization'
import {
  onSandboxChange,
  sandboxAdjusted,
  sandboxLoadoutOf,
  sandboxRestore,
  sandboxRosterIds,
  sandboxSetItem,
} from '../sandbox-fleet'
import {
  equipableTypeRulesForShip,
  exslotEquipsForShip,
  shipCanEquipItem,
  type EquipabilityMaster,
} from '../../shared/equipability'
import {
  SANDBOX_MAX_ALV,
  SANDBOX_MAX_STAR,
  sandboxEquipChoices,
  sandboxItem,
  type SandboxEquipChoice,
  type SandboxItem,
} from '../../shared/sandbox-loadout'
import { moveSuggestActive, normalizeSuggestQuery } from '../../shared/suggest-list'
import type { PlayerShip } from '../../shared/mg-types'

const masterEquipOf = (mstId: number) => mg.master.slotitems[mstId]
const equipName = (mstId: number) =>
  entityNamePlain('equip', mstId, masterEquipOf(mstId)?.name ?? `装备${mstId}`)

// ---- 展开行里的换装备一块 ----

const optionsHtml = (max: number, value: number, mark: string) =>
  Array.from(
    { length: max + 1 },
    (_, step) => `<option value="${step}"${step === value ? ' selected' : ''}>${mark}${step}</option>`,
  ).join('')

// 控件要有带舰号的 id：面板重画后按 id 找回焦点，只有格号的话会落到页面上第一艘的同一格，
// 接着按方向键改的就是别的舰
const controlId = (kind: 'pick' | 'star' | 'alv' | 'empty', rosterId: number, index: number) =>
  `sand-${kind}-${rosterId}-${index}`

const itemAt = (ship: PlayerShip | undefined, index: number): SandboxItem | null => {
  if (!ship) return null
  const loadout = sandboxLoadoutOf(ship)
  return (index < loadout.slots.length ? loadout.slots[index] : loadout.ex) ?? null
}

const slotHtml = (ship: PlayerShip, index: number, slotNum: number, item: SandboxItem | null) => {
  const isEx = index >= slotNum
  const base = isEx ? 0 : (mg.master.ships[ship.shipId]?.maxEq?.[index] ?? 0)
  const extra = base > 0 ? hangarExpansionOf(ship.id, index) : 0
  const label = isEx ? '补强' : `${index + 1} 格`
  const capacity = base
    ? `<i title="${esc(`搭载上限 ${base}${extra ? `+${extra}（格納庫増設）` : ''}`)}">${base}${extra ? `+${extra}` : ''}</i>`
    : ''
  const master = item ? masterEquipOf(item.id) : undefined
  const name = item ? equipName(item.id) : '空'
  return `<div class="sd-row sand-eq">
    <span class="k">${label}${capacity}</span>
    <button type="button" id="${controlId('pick', ship.id, index)}" class="sand-eq-pick${item ? '' : ' empty'}" data-sand-pick="${index}" title="换装备">${
      item ? equipTypeIconHtml(master?.iconId ?? -1, { className: 'sm' }) : ''
    }<span>${esc(name)}</span></button>
    ${
      item
        ? `<select id="${controlId('star', ship.id, index)}" class="sand-eq-star${item.lv ? ' on' : ''}" data-sand-star="${index}" title="改修">${optionsHtml(SANDBOX_MAX_STAR, item.lv, '★')}</select>`
        : ''
    }${
      item && master && isAviationEquipType(master.type2)
        ? `<select id="${controlId('alv', ship.id, index)}" class="sand-eq-alv${item.alv ? ' on' : ''}" data-sand-alv="${index}" title="熟练度">${optionsHtml(SANDBOX_MAX_ALV, item.alv, '≫')}</select>`
        : ''
    }${
      item
        ? `<button type="button" id="${controlId('empty', ship.id, index)}" class="sand-eq-x" data-sand-empty="${index}" title="卸下" aria-label="卸下 ${esc(name)}">×</button>`
        : ''
    }
  </div>`
}

export const sandboxEquipHtml = (ship: PlayerShip): string => {
  const real = mg.ships[ship.id]
  if (!real) return ''
  const loadout = sandboxLoadoutOf(real)
  const slotNum = loadout.slots.length
  const slots: (SandboxItem | null)[] = [...loadout.slots]
  // 补强增设没开的舰没有这一格（slotEx：0 未开 / -1 开了空着 / >0 装着）
  if (real.slotEx !== 0) slots.push(loadout.ex)
  return `<div class="sand-eqs" data-sand-ship="${ship.id}">
    <div class="sand-eq-h"><span>沙盘装备</span>${
      sandboxAdjusted(ship.id)
        ? '<button type="button" class="pf-btn" data-sand-restore>还原当前装备</button>'
        : ''
    }</div>
    ${slots.map((item, index) => slotHtml(real, index, slotNum, item)).join('')}
  </div>`
}

// ---- 装备浮层 ----

interface PickerState {
  rosterId: number
  index: number
  anchor: DOMRect
  current: SandboxItem | null
  choices: SandboxEquipChoice[]
  type2: number // 0 = 全部
  query: string
  active: number
  onDone: () => void
}

/** 一次最多列几条。全部类别不分页会有上千行，而玩家看的是前两屏 */
const LIMIT = 200

let host: HTMLElement | null = null
let picker: PickerState | null = null
let shown: SandboxEquipChoice[] = []

const type2Of = (choice: SandboxEquipChoice) => masterEquipOf(choice.item.id)?.type2 ?? 0

const filterChoices = (state: PickerState): SandboxEquipChoice[] => {
  const query = normalizeSuggestQuery(state.query)
  // 敲了字就在全部类别里找：停在「主炮」上搜「涡轮」却说没有，会以为真的没有
  if (query) {
    return state.choices.filter(({ item }) =>
      [equipName(item.id), masterEquipOf(item.id)?.name ?? ''].some((name) =>
        normalizeSuggestQuery(name).includes(query)),
    )
  }
  return state.type2 ? state.choices.filter((choice) => type2Of(choice) === state.type2) : state.choices
}

const choiceHtml = (choice: SandboxEquipChoice, index: number, state: PickerState): string => {
  const { item, owned } = choice
  const same = state.current?.id === item.id && state.current.lv === item.lv && state.current.alv === item.alv
  return `<div class="sp-row${owned ? '' : ' none'}${same ? ' now' : ''}${index === state.active ? ' on' : ''}" data-sp="${index}" role="option">
    ${equipTypeIconHtml(masterEquipOf(item.id)?.iconId ?? -1, { className: 'sm' })}
    <b>${esc(equipName(item.id))}</b>${item.lv ? `<em class="star">★${item.lv}</em>` : ''}${item.alv ? `<em class="alv">≫${item.alv}</em>` : ''}
    <i>${owned ? `持有 ${owned}` : '未持有'}</i>
  </div>`
}

const renderList = () => {
  if (!host || !picker) return
  const state = picker
  const all = filterChoices(state)
  shown = all.slice(0, LIMIT)
  if (state.active >= shown.length) state.active = shown.length - 1
  host.querySelectorAll<HTMLElement>('[data-sp-type]').forEach((chip) => {
    chip.classList.toggle('on', !state.query && Number(chip.dataset.spType) === state.type2)
  })
  host.querySelector('.sp-list')!.innerHTML = shown.length
    ? `${shown.map((choice, index) => choiceHtml(choice, index, state)).join('')}${
        all.length > shown.length ? `<div class="sp-note">仅列前 ${LIMIT} 条 · 输入装备名以缩小范围</div>` : ''
      }`
    : '<div class="sp-note">暂无匹配装备</div>'
}

const place = () => {
  if (!host || !picker) return
  const { anchor } = picker
  const width = host.offsetWidth
  const height = host.offsetHeight
  const flip = anchor.bottom + height > window.innerHeight - 6 && anchor.top >= height
  host.style.left = `${Math.min(Math.max(4, anchor.left), Math.max(4, window.innerWidth - width - 4))}px`
  host.style.top = `${Math.max(4, Math.min(flip ? anchor.top - height - 2 : anchor.bottom + 2, window.innerHeight - height - 4))}px`
}

export const closeSandboxPicker = () => {
  host?.classList.remove('open')
  picker = null
  shown = []
}

const commit = (index: number) => {
  const choice = shown[index]
  const state = picker
  if (!choice || !state) return
  closeSandboxPicker()
  sandboxSetItem(state.rosterId, state.index, { ...choice.item })
  state.onDone()
  document.getElementById(controlId('pick', state.rosterId, state.index))?.focus()
}

const ensureHost = (): HTMLElement => {
  if (host) return host
  const el = document.createElement('div')
  host = el
  el.id = 'sandbox-equip-picker'
  el.innerHTML = `<div class="sp-search"><input id="sandbox-equip-search" type="text" placeholder="装备名" autocomplete="off" aria-label="搜索装备"></div>
    <div class="sp-types"></div>
    <div class="sp-list" role="listbox"></div>`
  document.body.appendChild(el)
  const input = el.querySelector('input')!
  onFilterInput(input, () => {
    if (!picker) return
    picker.query = input.value
    picker.active = -1
    renderList()
    el.querySelector('.sp-list')!.scrollTop = 0
  })
  input.addEventListener('keydown', (event) => {
    // 输入法组合中的 ↑↓ / 回车 / Esc 是给候选字窗口的
    if (!picker || event.isComposing) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      picker.active = moveSuggestActive(picker.active, shown.length, event.key === 'ArrowDown' ? 1 : -1)
      renderList()
      el.querySelector('.sp-row.on')?.scrollIntoView({ block: 'nearest' })
    } else if (event.key === 'Enter') {
      event.preventDefault()
      // 只剩一条时回车就是它；不止一条又没挑，不替玩家选
      commit(picker.active >= 0 ? picker.active : shown.length === 1 ? 0 : -1)
    }
  })
  el.addEventListener('click', (event) => {
    const target = event.target as HTMLElement
    const chip = target.closest<HTMLElement>('[data-sp-type]')
    if (chip && picker) {
      picker.type2 = Number(chip.dataset.spType)
      picker.query = ''
      picker.active = -1
      input.value = ''
      renderList()
      el.querySelector('.sp-list')!.scrollTop = 0
      input.focus()
      return
    }
    const row = target.closest<HTMLElement>('[data-sp]')
    if (row) commit(Number(row.dataset.sp))
  })
  // 点到别处、按 Esc、窗口改尺寸都收起来
  document.addEventListener('pointerdown', (event) => {
    if (picker && !el.contains(event.target as Node)) closeSandboxPicker()
  }, true)
  document.addEventListener('keydown', (event) => {
    if (!picker || event.key !== 'Escape' || event.isComposing) return
    event.stopPropagation()
    closeSandboxPicker()
  }, true)
  // 底下的面板滚动时跟着那一格走，滚出屏幕才收。不能一滚就收：报文来了面板会重画，
  // 重画后还原滚动位置也发 scroll，玩家正挑着装备，浮层就自己没了。
  let following = false
  document.addEventListener('scroll', (event) => {
    if (!picker || following || el.contains(event.target as Node)) return
    following = true
    requestAnimationFrame(() => {
      following = false
      const slot = picker && document.getElementById(controlId('pick', picker.rosterId, picker.index))
      if (!picker || !slot) return
      picker.anchor = slot.getBoundingClientRect()
      if (picker.anchor.bottom <= 0 || picker.anchor.top >= window.innerHeight) closeSandboxPicker()
      else place()
    })
  }, true)
  window.addEventListener('resize', closeSandboxPicker)
  return el
}

/** 这一格能装的装备 → 至少要改修到几星（只有补强增设的个别装备有这条线）。 */
const allowedFor = (raw: EquipabilityMaster, shipMstId: number, isEx: boolean): Map<number, number> => {
  if (isEx) return exslotEquipsForShip(raw, shipMstId)
  const out = new Map<number, number>()
  for (const id of Object.keys(mg.master.slotitems).map(Number)) {
    if (shipCanEquipItem(raw, shipMstId, id)) out.set(id, 0)
  }
  return out
}

const loadMaster = async (): Promise<any> => {
  try {
    return (await queryMasterRaw())?.data ?? null
  } catch (error) {
    console.warn('[kuma] 沙盘换装备读不到主数据', error)
    return null
  }
}

const openPicker = async (
  root: HTMLElement,
  rosterId: number,
  index: number,
  anchorEl: HTMLElement,
  onDone: () => void,
) => {
  const anchor = anchorEl.getBoundingClientRect()
  const raw = await loadMaster()
  const ship = mg.ships[rosterId]
  // 等主数据的工夫，人可能已经切走或把她移出去了
  if (!raw || !ship || !root.classList.contains('active') || !sandboxRosterIds().includes(rosterId)) return
  const loadout = sandboxLoadoutOf(ship)
  const isEx = index >= loadout.slots.length
  const current = isEx ? loadout.ex : loadout.slots[index]
  const choices = sandboxEquipChoices(allowedFor(raw, ship.shipId, isEx), Object.values(mg.slotitems))
  const typeNames = new Map<number, string>()
  for (const type of raw.api_mst_slotitem_equiptype ?? []) {
    const id = Number(type?.api_id) || 0
    if (id > 0) typeNames.set(id, entityNamePlain('equipType', id, `${type?.api_name ?? ''}`))
  }
  const present = new Map<number, number>() // 类别 → 代表图标
  for (const choice of choices) {
    const type2 = type2Of(choice)
    if (!present.has(type2)) present.set(type2, masterEquipOf(choice.item.id)?.iconId ?? -1)
  }
  const order = equipableTypeRulesForShip(raw, ship.shipId).map((rule) => rule.id)
  const types = [...present].sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]))
  const el = ensureHost()
  picker = {
    rosterId,
    index,
    anchor,
    current,
    choices,
    // 换一件多半换同类的，先停在现在这件的类别上
    type2: current ? (masterEquipOf(current.id)?.type2 ?? 0) : 0,
    query: '',
    active: -1,
    onDone,
  }
  if (picker.type2 && !present.has(picker.type2)) picker.type2 = 0
  el.querySelector('.sp-types')!.innerHTML = `<button type="button" data-sp-type="0">全部</button>${types
    .map(([type2, iconId]) =>
      `<button type="button" data-sp-type="${type2}" title="${esc(typeNames.get(type2) ?? '')}">${equipTypeIconHtml(iconId, { className: 'sm' })}</button>`)
    .join('')}`
  const input = el.querySelector('input')!
  input.value = ''
  renderList()
  // 先摆成不可见再量高度，免得在错位置闪一帧
  el.style.visibility = 'hidden'
  el.classList.add('open')
  place()
  el.style.visibility = ''
  // 停在现在这一件上：换成相邻改修、同型号的多半就在它旁边
  const list = el.querySelector<HTMLElement>('.sp-list')!
  const now = list.querySelector<HTMLElement>('.sp-row.now')
  list.scrollTop = now ? now.offsetTop - list.offsetTop - (list.clientHeight - now.offsetHeight) / 2 : 0
  input.focus()
}

/** 改这一格的改修或熟练度。补强增设的个别装备有改修下限，压到线上，不摆一套游戏里装不上的。 */
const changeLevel = async (rosterId: number, index: number, kind: 'star' | 'alv', value: number) => {
  const ship = mg.ships[rosterId]
  const item = itemAt(ship, index)
  if (!item) return
  const isEx = index >= sandboxLoadoutOf(ship).slots.length
  const min = kind === 'star' && isEx
    ? (exslotEquipsForShip(await loadMaster(), ship.shipId).get(item.id) ?? 0)
    : 0
  // 等主数据的工夫，这一格可能已经卸掉或换了别的
  const now = itemAt(mg.ships[rosterId], index)
  if (now?.id !== item.id) return
  sandboxSetItem(
    rosterId,
    index,
    kind === 'star' ? sandboxItem(now.id, Math.max(min, value), now.alv) : sandboxItem(now.id, now.lv, value),
  )
}

/** 绑在常驻 pane 上，只许装配时挂一次。 */
export const bindSandboxEquip = (root: HTMLElement, rerender: () => void) => {
  const rosterIdOf = (target: HTMLElement) =>
    Number(target.closest<HTMLElement>('[data-sand-ship]')?.dataset.sandShip) || 0
  root.addEventListener('click', (event) => {
    const target = event.target as HTMLElement
    const rosterId = rosterIdOf(target)
    if (!rosterId) return
    const pick = target.closest<HTMLElement>('[data-sand-pick]')
    if (pick) {
      void openPicker(root, rosterId, Number(pick.dataset.sandPick), pick, rerender)
      return
    }
    const empty = target.closest<HTMLElement>('[data-sand-empty]')
    if (empty) {
      const index = Number(empty.dataset.sandEmpty)
      sandboxSetItem(rosterId, index, null)
      rerender()
      // 卸下之后这一格没有 × 了，焦点交给同一格的选装备按钮，别落到别处
      document.getElementById(controlId('pick', rosterId, index))?.focus()
      return
    }
    if (target.closest('[data-sand-restore]')) {
      sandboxRestore(rosterId)
      rerender()
    }
  })
  root.addEventListener('change', (event) => {
    const target = event.target as HTMLSelectElement
    const kind = target.dataset.sandStar !== undefined ? 'star' : target.dataset.sandAlv !== undefined ? 'alv' : null
    const rosterId = rosterIdOf(target)
    if (!rosterId || !kind) return
    const index = Number(target.dataset.sandStar ?? target.dataset.sandAlv)
    void changeLevel(rosterId, index, kind, Number(target.value)).then(() => {
      rerender()
      // 压回改修下限时数据没变、输出也没变，面板不会换 DOM，下拉还停在玩家点的那个数上
      const item = itemAt(mg.ships[rosterId], index)
      const select = document.getElementById(controlId(kind, rosterId, index)) as HTMLSelectElement | null
      if (item && select) select.value = `${kind === 'star' ? item.lv : item.alv}`
    })
  })
  // 浮层挂在 body 上，不跟着面板走：切到别的面板、或这艘舰被移出沙盘（对窗也算），都得自己收
  const hidden = new MutationObserver(() => {
    if (picker && !root.classList.contains('active')) closeSandboxPicker()
  })
  hidden.observe(root, { attributes: true, attributeFilter: ['class'] })
  trackMountCleanup(() => hidden.disconnect())
  onSandboxChange(() => {
    if (picker && !sandboxRosterIds().includes(picker.rosterId)) closeSandboxPicker()
  })
}
