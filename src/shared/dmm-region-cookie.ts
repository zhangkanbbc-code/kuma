export interface DmmCookieLike {
  name: string
  value: string
  domain?: string
  path?: string
  secure?: boolean
  hostOnly?: boolean
  session?: boolean
}

export interface DmmCookieRemoval {
  url: string
  name: string
}

export interface DmmCookieSeed {
  url: string
  domain: string
  path: string
  name: string
  value: string
  expirationDate: number
}

export const DMM_COOKIE_ROOT_DOMAINS = ['dmm.com', 'dmm.co.jp'] as const
export type DmmCookieRootDomain = (typeof DMM_COOKIE_ROOT_DOMAINS)[number]

export const DMM_REGION_COOKIE_VALUES: Readonly<Record<string, string>> = {
  cklg: 'welcome',
  ckcy: '1',
  ckcy_remedied_check: 'ec_mrnhbtk',
}

export const DMM_COM_COOKIE_PATHS = ['/', '/game/', '/netgame/', '/netgame_s/'] as const

const normalizeHost = (rawDomain = ''): string => rawDomain.trim().replace(/^\./, '').toLowerCase()

export const dmmRootDomainOf = (rawDomain = ''): DmmCookieRootDomain | null => {
  const host = normalizeHost(rawDomain)
  if (!host) return null
  for (const root of DMM_COOKIE_ROOT_DOMAINS) {
    if (host === root || host.endsWith(`.${root}`)) return root
  }
  return null
}

export const isDmmCookieDomain = (rawDomain = ''): boolean => dmmRootDomainOf(rawDomain) !== null

export const expectedDmmRegionCookieValue = (name: string): string | undefined =>
  Object.hasOwn(DMM_REGION_COOKIE_VALUES, name) ? DMM_REGION_COOKIE_VALUES[name] : undefined

export const isDmmRegionCookieName = (name: string): boolean =>
  expectedDmmRegionCookieValue(name) !== undefined

export const dmmCookieUrl = (cookie: Pick<DmmCookieLike, 'domain' | 'path' | 'secure'>): string => {
  const host = normalizeHost(cookie.domain)
  const cookiePath = cookie.path && cookie.path.startsWith('/') ? cookie.path : '/'
  return `${cookie.secure ? 'https' : 'http'}://${host}${cookiePath}`
}

const isCanonicalRootSlot = (cookie: DmmCookieLike, root: DmmCookieRootDomain): boolean => {
  if (cookie.hostOnly) return false
  if ((cookie.domain ?? '').toLowerCase() !== `.${root}`) return false
  const cookiePath = cookie.path || '/'
  return root === 'dmm.com'
    ? (DMM_COM_COOKIE_PATHS as readonly string[]).includes(cookiePath)
    : cookiePath === '/'
}

export const dmmRegionCookieSeeds = (expirationDate: number): DmmCookieSeed[] => {
  const seeds: DmmCookieSeed[] = []
  const targets: readonly [DmmCookieRootDomain, readonly string[]][] = [
    ['dmm.com', DMM_COM_COOKIE_PATHS],
    ['dmm.co.jp', ['/']],
  ]
  for (const [root, paths] of targets) {
    for (const cookiePath of paths) {
      for (const [name, value] of Object.entries(DMM_REGION_COOKIE_VALUES)) {
        seeds.push({
          url: `https://${root}${cookiePath}`,
          domain: `.${root}`,
          path: cookiePath,
          name,
          value,
          expirationDate,
        })
      }
    }
  }
  return seeds
}

/**
 * 启动或重新开启 DMM 地区 Cookie 兼容时的同步计划：
 * 1) 清掉所有 DMM 子域/host-only 上的同名冲突项（例如 login-keeper 旧版落盘的 osapi.games.dmm.com ckcy=2），
 *    避免更具体的子域遮蔽 .dmm.com 根域；
 * 2) 在 .dmm.com 与 .dmm.co.jp 根域补齐整套持久地区 Cookie，覆盖新旧全部子域。
 *
 * Electron 的 cookies.remove(url, name) 删的是「这条 URL 会带上的全部同名 Cookie」，清子域那条时
 * 根域的同名项一并消失（Electron 43 实测）。所以只要有删除，就整套重种，不沿用删除前的在位判断。
 */
export const planDmmRegionCookieSync = (
  existing: readonly DmmCookieLike[],
  expirationDate: number,
): { removals: DmmCookieRemoval[]; seeds: DmmCookieSeed[] } => {
  const removals: DmmCookieRemoval[] = []
  const validCanonical = new Set<string>()
  for (const cookie of existing) {
    const root = dmmRootDomainOf(cookie.domain)
    const expected = expectedDmmRegionCookieValue(cookie.name)
    if (!root || expected === undefined) continue
    if (!isCanonicalRootSlot(cookie, root) || cookie.value !== expected) {
      removals.push({ url: dmmCookieUrl(cookie), name: cookie.name })
    } else if (!cookie.session) {
      validCanonical.add(`${cookie.domain?.toLowerCase()}|${cookie.path || '/'}|${cookie.name}`)
    }
  }
  const all = dmmRegionCookieSeeds(expirationDate)
  const seeds = removals.length
    ? all
    : all.filter((seed) => !validCanonical.has(`${seed.domain}|${seed.path}|${seed.name}`))
  return { removals, seeds }
}

/**
 * 运行期监听 DMM 覆写地区 Cookie（如接口返回 Set-Cookie: ckcy=2）：
 * - 删除事件一律忽略，不与「退出登录」互搏，也不在移除子域冲突项时自激；
 * - 根域标准槽位已是目标值时忽略，防止自身写入形成死循环；
 * - 子域或 host-only 同名项先移除，再把根域各路径的同名项整组重种（移除会连根域一起删，见上）；
 * - 根域异值原地改回目标值。
 */
export const planDmmRegionCookieChange = (
  cookie: DmmCookieLike,
  removed: boolean,
  expirationDate: number,
): { remove: DmmCookieRemoval | null; sets: DmmCookieSeed[] } | null => {
  if (removed) return null
  const root = dmmRootDomainOf(cookie.domain)
  const expected = expectedDmmRegionCookieValue(cookie.name)
  if (!root || expected === undefined) return null
  const rootSeeds = dmmRegionCookieSeeds(expirationDate).filter(
    (seed) => seed.domain === `.${root}` && seed.name === cookie.name,
  )
  if (isCanonicalRootSlot(cookie, root)) {
    if (cookie.value === expected) return null
    return { remove: null, sets: rootSeeds.filter((seed) => seed.path === (cookie.path || '/')) }
  }
  return { remove: { url: dmmCookieUrl(cookie), name: cookie.name }, sets: rootSeeds }
}
