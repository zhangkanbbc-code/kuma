// 锚：会话级 DMM 地区 Cookie 守护。
//
// 2026-12-18 DMM 把游戏外框换到 osapi.games.dmm.com。cookie-hack 只在 DOMContentLoaded 跑，
// 晚于首包请求；DMM 若在子域（.games.dmm.com、osapi.games.dmm.com）种下异值地区 Cookie，
// 根域那条压不住它，「缓存修复」保留 Network 目录也清不掉。这一条是预防：
// 至今没有从玩家机器上实际见到子域异值。会话 UA 与语言不归这里管，仍由 cookie-hack 原样处理。
//
// 本模块仅在本地操作 session.defaultSession 的 Cookie 存储，零网络请求，
// 严格限定在 dmm.com / dmm.co.jp 域边界内，不触碰任何游戏服务器（kancolle-server.com）请求或凭据。
import { app, session, type Session } from 'electron'

import config from './config'
import {
  isDmmCookieDomain,
  planDmmRegionCookieChange,
  planDmmRegionCookieSync,
} from '../shared/dmm-region-cookie'

const REGION_COOKIE_DAYS = 365

const nextExpirationDate = (): number => Math.ceil(Date.now() / 1000) + REGION_COOKIE_DAYS * 86400

const isDmmCookieEnabled = (): boolean => config.get('kuma.dmmcookie', true) !== false

let syncQueue: Promise<void> = Promise.resolve()

export const syncDmmRegionCookies = (ses: Session = session.defaultSession): Promise<void> => {
  syncQueue = syncQueue
    .then(async () => {
      if (!isDmmCookieEnabled()) return
      const existing = await ses.cookies.get({})
      const plan = planDmmRegionCookieSync(existing, nextExpirationDate())
      for (const removal of plan.removals) {
        await ses.cookies.remove(removal.url, removal.name)
      }
      for (const seed of plan.seeds) {
        await ses.cookies.set(seed)
      }
    })
    .catch((error) => {
      console.warn('[kuma] dmm-cookie-guard: 同步地区 Cookie 失败', error)
    })
  return syncQueue
}

const isDmmNavigationUrl = (rawUrl: string): boolean => {
  try {
    const parsed = new URL(rawUrl)
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && isDmmCookieDomain(parsed.hostname)
  } catch {
    return false
  }
}

app.on('ready', () => {
  const ses = session.defaultSession
  void syncDmmRegionCookies(ses)

  ses.cookies.on('changed', async (_event, cookie, _cause, removed) => {
    if (!isDmmCookieEnabled()) return
    const action = planDmmRegionCookieChange(cookie, removed, nextExpirationDate())
    if (!action) return
    try {
      if (action.remove) {
        await ses.cookies.remove(action.remove.url, action.remove.name)
      }
      for (const seed of action.sets) {
        await ses.cookies.set(seed)
      }
    } catch (error) {
      console.warn('[kuma] dmm-cookie-guard: 修正地区 Cookie 失败', error)
    }
  })
})

app.on('web-contents-created', (_event, contents) => {
  contents.on('did-start-navigation', (_navEvent, url, _isInPlace, isMainFrame) => {
    // 「退出登录」清空全部 DMM Cookie 后重新载入游戏首页时，在主帧起航阶段按需补回缺失槽位；
    // 槽位已在位时 planDmmRegionCookieSync 判重返回空列表，零重复写盘。
    if (isMainFrame && isDmmCookieEnabled() && isDmmNavigationUrl(url)) {
      void syncDmmRegionCookies()
    }
  })
})

config.on('config.set', (changedPath: string) => {
  if (changedPath === 'kuma.dmmcookie' && isDmmCookieEnabled()) void syncDmmRegionCookies()
})
