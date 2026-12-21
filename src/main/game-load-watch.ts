// 锚：游戏承载链的加载观察，以及旧登录脚本的本地缓存清理。
//
// 全程只看结果、只动本机缓存，不改发往 DMM 与游戏服务器的任何请求。
//
// 【旧登录脚本】官方登录脚本（w00g 的 /gadget_html5/js/）有些不带 Cache-Control，Chromium 会按
// 「距上次修改时间的一成」自行决定能用多久，可达四十天，期间一次都不向官方询问。2026-12-18
// DMM 换域名后 gadgets/makeRequest 不再接受未签名请求，官方同日给 kcs_login.js 补上签名；
// 缓存里还是旧脚本的玩家，登录第一步就得到 401，外框随之停在白屏。
import { app, session, webContents, type BrowserWindow } from 'electron'

import config from './config'
import {
  isCriticalGameBootstrapRequest,
  isCriticalGameStatusFailure,
  isIgnoredLoadError,
  isUnsignedLoginRejection,
  type GameLoadIssue,
} from '../shared/game-load-diagnostic'
import { diagnosticUrl } from '../shared/redact-detail'

const LOGIN_SCRIPT_ORIGIN = 'https://w00g.kancolle-server.com'
const REFRESHED_FOR_KEY = 'kuma.loginScriptsRefreshedFor'

/** 只清登录脚本那一个源的 HTTP 缓存；游戏素材在各镇守府服务器的源上，不受影响。 */
const dropLoginScriptCache = (): Promise<void> =>
  session.defaultSession.clearData({ dataTypes: ['cache'], origins: [LOGIN_SCRIPT_ORIGIN] })

/** 页面已经跑过的脚本在渲染进程内存里还留着一份，只清盘上的话「重试」仍会用到旧的。 */
const dropMemoryCache = (contentsId: number): void => {
  const game = webContents.fromId(contentsId)
  if (!game || game.isDestroyed()) return
  for (const frame of game.mainFrame.framesInSubtree) {
    try {
      frame.send('kuma:drop-memory-cache')
    } catch {
      // 帧刚导航走或已销毁，它的内存缓存也随之没了
    }
  }
}

/** 每个 kuma 版本首次启动清一次旧登录脚本，更新过来的玩家不必自己去清缓存。 */
export const refreshLoginScriptsOnUpgrade = async (): Promise<void> => {
  const version = app.getVersion()
  if (config.get(REFRESHED_FOR_KEY) === version) return
  try {
    await dropLoginScriptCache()
    config.set(REFRESHED_FOR_KEY, version)
  } catch (error) {
    console.warn('[kuma] game-load-watch: 登录脚本缓存清理失败', error)
  }
}

/** 把一条加载故障送到主窗浮层；地址在这里统一去掉凭据与查询串。 */
export const sendGameLoadIssue = (win: BrowserWindow | null, issue: GameLoadIssue): void => {
  if (!win || win.isDestroyed() || win.webContents.isDestroyed()) return
  win.webContents.send('kuma:game-load-error', { ...issue, url: diagnosticUrl(issue.url) })
}

/**
 * DMM 外框 RPC 脚本、初始化接口与舰C 登录脚本失败时，外框不会挂载子帧，
 * 页面侧也没有 did-fail-load，原先只会静默停在白屏。这里只旁观结果并报给主窗浮层。
 */
export const installGameLoadWatch = (win: BrowserWindow, gameWebContentsId: () => number | null): void => {
  const { webRequest } = session.defaultSession
  const fromGame = (id?: number): boolean => id != null && id === gameWebContentsId()

  webRequest.onErrorOccurred({ urls: ['*://*.dmm.com/*', '*://*/gadget_html5/*'] }, (details) => {
    if (
      !fromGame(details.webContentsId) ||
      isIgnoredLoadError(details.error) ||
      !isCriticalGameBootstrapRequest(details.url, details.resourceType)
    ) return
    sendGameLoadIssue(win, { kind: 'load', description: details.error, url: details.url })
  })

  webRequest.onCompleted(
    { urls: ['*://*.dmm.com/gadgets/*', '*://*/gadget_html5/*', '*://*/kcs2/index.php*', '*://*/kcs2/world.html*'] },
    (details) => {
      if (details.statusCode < 400 || !fromGame(details.webContentsId)) return
      const failure: GameLoadIssue = { kind: 'load', description: `HTTP ${details.statusCode}`, url: details.url }
      if (isUnsignedLoginRejection(details.url, details.statusCode)) {
        dropLoginScriptCache()
          .then(() => {
            dropMemoryCache(details.webContentsId!)
            sendGameLoadIssue(win, { ...failure, kind: 'login-script' })
          })
          .catch((error) => {
            console.warn('[kuma] game-load-watch: 登录脚本缓存清理失败', error)
            sendGameLoadIssue(win, failure)
          })
      } else if (isCriticalGameStatusFailure(details.url, details.resourceType)) {
        sendGameLoadIssue(win, failure)
      }
    },
  )
}
