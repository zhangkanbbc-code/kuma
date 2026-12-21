import { diagnosticUrl } from './redact-detail'

export type GameLoadIssue =
  | { kind: 'load'; code?: number; description: string; url: string }
  | { kind: 'certificate'; description: string; url: string }
  | { kind: 'login-script'; description: string; url: string }
  | { kind: 'foreign'; url: string }

const parseHttpUrl = (raw: string): URL | null => {
  if (typeof raw !== 'string' || !raw) return null
  try {
    const parsed = new URL(raw)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed : null
  } catch {
    return null
  }
}

/** 舰C 登录脚本的登录请求都经 DMM 外框这条代理接口发出。 */
const LOGIN_RELAY_PATH = '/gadgets/makeRequest'

const isDmmHostname = (hostname: string): boolean =>
  /(^|\.)dmm\.com$/i.test(hostname) || /(^|\.)dmm\.co\.jp$/i.test(hostname)

/** DMM 区域限制落地页（/foreign/）。 */
export const isDmmForeignUrl = (rawUrl: string): boolean => {
  const url = parseHttpUrl(rawUrl)
  return !!url && isDmmHostname(url.hostname) && /(?:^|\/)foreign(?:\/|$)/i.test(url.pathname)
}

/**
 * 游戏承载链上的关键子帧：失败会导致页面停留白屏，必须浮层报出；
 * 广告、统计、推特挂件与底部新闻条等边缘子帧失败不遮挡正常游戏。
 */
export const isCriticalGameSubframeUrl = (rawUrl: string): boolean => {
  const url = parseHttpUrl(rawUrl)
  if (!url) return false
  if (/(^|\.)dmm\.com$/i.test(url.hostname) && url.pathname.startsWith('/gadgets/')) return true
  if (/^\/kcs2\/(?:index\.(?:php|html)|world\.html)$/i.test(url.pathname)) return true
  if (url.pathname.startsWith('/gadget_html5/')) return true
  return false
}

/**
 * 外框尚未建出或尚未切入游戏前的关键引导请求：
 * - DMM 外框 RPC 脚本（如 osapi.games.dmm.com/gadgets/js/rpc.js）：加载完才会挂载 #game_frame；
 * - DMM 游戏框初始化接口（artemis.games.dmm.com）：决定外框地址与启动模式；
 * - 舰C 登录脚本（/gadget_html5/js/*）：加载完才会挂载 #htmlWrap；
 * - 登录脚本经 DMM 代理发出的登录请求（/gadgets/makeRequest）：拿到结果才会挂载 #htmlWrap。
 */
export const isCriticalGameBootstrapRequest = (rawUrl: string, resourceType: string): boolean => {
  const url = parseHttpUrl(rawUrl)
  if (!url) return false
  const host = url.hostname.toLowerCase()
  if (/(^|\.)dmm\.com$/i.test(host) && (url.pathname.startsWith('/gadgets/js/') || url.pathname === LOGIN_RELAY_PATH)) return true
  if (
    host === 'artemis.games.dmm.com' &&
    (url.pathname.includes('/init-game-frame/') ||
      url.pathname.startsWith('/osapi-endpoint/') ||
      url.pathname.startsWith('/decide-behavior/'))
  ) {
    return true
  }
  if (resourceType === 'script' && url.pathname.startsWith('/gadget_html5/js/')) return true
  return false
}

/** 证书报错只认整页与承载链上的外框、脚本；同域的图片或统计失败不遮挡登录页。 */
export const isCriticalGameCertificateUrl = (rawUrl: string, isMainFrame: boolean): boolean =>
  isMainFrame || isCriticalGameSubframeUrl(rawUrl) || isCriticalGameBootstrapRequest(rawUrl, 'script')

/**
 * 旧登录脚本的标志：DMM 拒绝了舰C 登录第一步的代理请求。
 * 新脚本带 authz=signed，旧脚本不带，DMM 回 401「NONE authorization not allowed」。
 */
export const isUnsignedLoginRejection = (rawUrl: string, statusCode: number): boolean => {
  const url = parseHttpUrl(rawUrl)
  return statusCode === 401 && !!url && isDmmHostname(url.hostname) && url.pathname === LOGIN_RELAY_PATH
}

/**
 * 服务器答了但状态是 4xx/5xx，且会让承载链停住的请求：外框与登录脚本、登录请求、外框页、游戏页。
 * artemis 的接口不算：未登录等正常流程也会回 4xx，页面自己有后续跳转。
 */
export const isCriticalGameStatusFailure = (rawUrl: string, resourceType: string): boolean =>
  resourceType === 'subFrame'
    ? isCriticalGameSubframeUrl(rawUrl)
    : parseHttpUrl(rawUrl)?.hostname.toLowerCase() !== 'artemis.games.dmm.com' &&
      isCriticalGameBootstrapRequest(rawUrl, resourceType)

/** 正常重定向打断或仅读本地缓存未命中，不算加载故障。 */
export const isIgnoredLoadError = (errorOrCode: string | number): boolean => {
  if (typeof errorOrCode === 'number') return errorOrCode === -3
  if (typeof errorOrCode === 'string') {
    return /ERR_ABORTED|ERR_CACHE_MISS|ERR_BLOCKED_BY_CLIENT/i.test(errorOrCode)
  }
  return false
}

export const formatGameLoadOverlay = (issue: GameLoadIssue): { title: string; body: string } => {
  const safeUrl = diagnosticUrl(issue.url)
  if (issue.kind === 'login-script') {
    return {
      title: '登录脚本已过期',
      body: `${issue.description}\n${safeUrl}\n\nkuma 缓存里的旧登录脚本已清除 · 点「重试」\n仍然出现：清空加速工具的本地缓存`,
    }
  }
  if (issue.kind === 'certificate') {
    return {
      title: '游戏页面证书校验失败',
      body: `${issue.description}\n${safeUrl}\n\n代理自签证书未受信任 · 详见「使用说明」第六节`,
    }
  }
  if (issue.kind === 'foreign') {
    return {
      title: 'DMM 区域限制',
      body: `${safeUrl}\n\n当前网络出口非日本节点 · 设置 · 代理 · 配置后重试`,
    }
  }
  const reason = issue.code !== undefined ? `${issue.description} (${issue.code})` : issue.description
  return {
    title: '游戏页面加载失败',
    body: `${reason}\n${safeUrl}\n\n代理配置：设置 · 代理 · 配置后重试`,
  }
}
