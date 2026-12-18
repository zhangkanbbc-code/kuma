// Adapted from poi (https://github.com/poooi/poi) lib/game-api-broadcaster.ts
// MIT License, Copyright (c) poi contributors — 移植与改造：kuma 项目。
// 锚：游戏 API 事件广播器。svdata= 前缀解析、api_result 门控、镇守府服务器识别。
import { EventEmitter } from 'events'
import { ipcMain } from 'electron'
import fs from 'fs'
import path from 'path'
import querystring from 'querystring'
import { URL } from 'url'

import { ROOT } from './env'
import type { KcsBgmCue } from '../shared/kcs-bgm'
import { isGameApiSender } from './game-sender'

type RequestOrigin = string | undefined
type PathName = string | undefined
type Url = string
type RequestInfo = [RequestOrigin, PathName, Url]

interface KancolleServer {
  num?: number
  name?: string
  ip?: string
}

interface KancolleServerInfo {
  [host: string]: KancolleServer
}

class GameAPIBroadcaster extends EventEmitter {
  serverList: KancolleServerInfo = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'assets', 'data', 'server.json'), 'utf8'),
  )

  serverInfo: KancolleServer = {}
  currentBgm: KcsBgmCue | null = null
  // 最近一条成功的游戏 API（路径 + 时刻）：失败那一行用它写「隔了多久、上一条是什么」
  private lastGameApiOk: { path: string; ts: number } | null = null

  setCurrentBgm = (cue: KcsBgmCue | null) => {
    if (
      cue &&
      this.currentBgm?.kind === cue.kind &&
      this.currentBgm.id === cue.id &&
      this.currentBgm.pathname === cue.pathname
    ) {
      this.currentBgm = cue
      return
    }
    this.currentBgm = cue
    this.emit('kancolle.bgm', cue)
  }

  sendRequest = (method: string, requestInfo: RequestInfo, rawReqBody: string) => {
    this.emit(
      'network.on.request',
      method,
      requestInfo,
      JSON.stringify(querystring.parse(rawReqBody || '')),
      Date.now(),
    )
  }

  sendResponse = (
    method: string,
    requestInfo: RequestInfo,
    rawReqBody: string,
    rawResBody: unknown,
    resType: string,
    statusCode?: number,
  ) => {
    this.updateKanColleServer(requestInfo)
    const resBody = this.parseResponseBody(rawResBody, resType)
    if (!resBody || statusCode !== 200) {
      // status 来自游戏页那一侧，先认整数再写
      const status = Number.isInteger(statusCode) ? statusCode : null
      this.reportGameApiFailure(
        requestInfo[1],
        status === 200
          ? '响应体解析不了'
          : status === 0
            ? '没收到响应（断线、超时或请求被中止）'
            : status === null ? 'HTTP 状态未知' : `HTTP 状态 ${status}`,
      )
    }
    if (resBody && statusCode === 200) {
      this.noteGameApiResult(requestInfo[1], resBody)
      this.emit(
        'network.on.response',
        method,
        requestInfo,
        resBody,
        JSON.stringify(querystring.parse(rawReqBody || '')),
        Date.now(),
      )
    }
  }

  sendError = (requestInfo: RequestInfo, statusCode?: number) => {
    this.emit('network.error', requestInfo, statusCode)
  }

  // 游戏 API 没拿到正常结果（玩家看到的「猫」）时广播一行事实：路径、状态或 api_result、
  // 距上一条成功 API 多久。账本只存成功报文，没有这一行三种失败都无从区分（2026-12-09 他报
  // 战斗结算、进夜战频繁猫）。只用路径（pathname 不含查询串），不碰 post 与报文，post 里有 api_token。
  // 「error」事件不单独报：同一次失败的 XHR 随后必有 loadend，preload 那边把清空的 responseURL
  // 退回请求地址后走到 sendResponse，在那里报一次；超时、中止只有 loadend 没有 error，也一样到得了。
  private reportGameApiFailure = (pathname: PathName, what: string) => {
    if (!this.isKancolleGameApi(pathname)) return
    const ok = this.lastGameApiOk
    const since = ok
      ? `距上一条成功 API ${((Date.now() - ok.ts) / 1000).toFixed(1)}s（${ok.path}）`
      : '本次启动还没有成功的 API'
    this.emit('network.failure', `${pathname} ${what} · ${since}`)
  }

  // 报文开头固定是 {"api_result":N,"api_result_msg":"…"}：只看开头，不为这一行把大包再解析一遍。
  // 开头不是这个样子就当正常（记账那一层另有完整的 api_result 门）
  private noteGameApiResult = (pathname: PathName, body: string) => {
    if (!this.isKancolleGameApi(pathname)) return
    const head = body.slice(0, 400)
    const code = /^\{"api_result":(-?\d+)/.exec(head)?.[1]
    if (code !== undefined && code !== '1') {
      let msg = ''
      const rawMsg = /"api_result_msg":("(?:\\.|[^"\\])*")/.exec(head)?.[1]
      if (rawMsg) {
        try {
          // 压成一行、按整字截断，换行不会把日志条目拆开，也不会切出半个字
          msg = Array.from(String(JSON.parse(rawMsg)).replace(/\s+/g, ' ').trim()).slice(0, 80).join('')
        } catch (_e) {
          msg = ''
        }
      }
      this.reportGameApiFailure(pathname, `返回 api_result=${code}${msg ? `（${msg}）` : ''}`)
      return
    }
    this.lastGameApiOk = { path: pathname as string, ts: Date.now() }
  }

  private parseResponseBody = (rawResBody: unknown, resType: string) => {
    if (rawResBody == null) {
      return undefined
    }
    switch (resType) {
      case 'arraybuffer':
      case 'blob':
      case 'document': {
        // not parseable
        return undefined
      }
      case 'json': {
        return JSON.stringify(rawResBody)
      }
      case 'text':
      default: {
        try {
          if (typeof rawResBody !== 'string') {
            return undefined
          }
          const bodyStr = rawResBody || undefined
          const parsed = bodyStr?.startsWith('svdata=') ? bodyStr.substring(7) : bodyStr
          JSON.parse(parsed || '')
          return parsed
        } catch (_e) {
          return undefined
        }
      }
    }
  }

  private updateKanColleServer = (requestInfo: RequestInfo) => {
    const [, pathName, reqUrl] = requestInfo
    if (this.isKancolleGameApi(pathName)) {
      const { hostname } = new URL(reqUrl)
      if (hostname) {
        if (this.serverList[hostname]) {
          this.serverInfo = {
            ...this.serverList[hostname],
            ip: hostname,
          }
        } else {
          this.serverInfo = {
            num: -1,
            name: '__UNKNOWN',
            ip: hostname,
          }
        }
        this.emit('kancolle.server.change', this.serverInfo)
      }
    }
  }

  private isKancolleGameApi = (pathname: PathName = ''): boolean =>
    !!pathname?.startsWith('/kcsapi')
}

// export = ：让 preload 的 remote.require('./game-api-broadcaster') 直接拿到实例
const broadcaster = new GameAPIBroadcaster()

// 抓包桥的主进程侧。preload 曾经用 @electron/remote **同步**调进来——
// 游戏渲染进程的 XHR loadend 回调要等主进程把 JSON.parse、整条记账链跑完才返回，
// 回港/登录的大包一到游戏就卡一下。改成 ipcMain 异步接线：同一 channel 保序，
// 阻塞成本从游戏侧挪走。校验与 preload 侧同一份（IPC 对任意渲染进程可达，
// 这里是第二道门）：只收 webview 的、方法白名单、路径 /kcs 前缀。
const ALLOWED_METHODS = new Set(['GET', 'POST', 'PUT', 'DELETE', 'HEAD', 'PATCH', 'OPTIONS'])
const isAllowedMethod = (method: unknown): method is string =>
  typeof method === 'string' && ALLOWED_METHODS.has(method.toUpperCase())
const isGamePath = (pathname: unknown): pathname is string =>
  typeof pathname === 'string' && pathname.startsWith('/kcs')

ipcMain.on('kuma:game-api', async (event, kind: unknown, payload: any) => {
  try {
    if (event.sender.getType() !== 'webview') return
    if (!payload || typeof payload !== 'object') return
    const { method, pathname, responseURL } = payload
    if (typeof responseURL !== 'string') return
    if (!isGamePath(pathname) || !await isGameApiSender(event, responseURL, pathname)) return
    const requestInfo: RequestInfo = [undefined, pathname, responseURL]
    if (kind === 'response') {
      if (!isAllowedMethod(method) || !isGamePath(pathname)) return
      broadcaster.sendResponse(
        method,
        requestInfo,
        payload.request,
        payload.response,
        payload.responseType,
        payload.status,
      )
    } else if (kind === 'request') {
      if (!isAllowedMethod(method) || !isGamePath(pathname)) return
      broadcaster.sendRequest(method, requestInfo, payload.request)
    } else if (kind === 'error') {
      broadcaster.sendError(requestInfo, payload.status)
    }
  } catch (e) {
    console.warn('[kuma] game-api bridge dispatch failed', e)
  }
})

export = broadcaster
