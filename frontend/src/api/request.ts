import type { MessageStyle, Studio } from './types.ts'
import { rememberMessageStyle } from '../lib/keptStyle.ts'
import { isOnline, isRetryableStatus, needsNetworkMessage, networkErrorMessage } from '../lib/network.ts'
import { forgetPageWork, pageWork } from '../lib/pageWork.ts'
import { rememberSignedIn } from '../lib/sessionHint.ts'
import { kept, tellKept } from '../offline/keptData.ts'
import { keptAtHeader, mayBeKeptHeader } from '../offline/names.ts'

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly studio: Studio | undefined

  constructor(status: number, code: string, message: string, studio?: Studio) {
    super(message)
    this.status = status
    this.code = code
    this.studio = studio
  }

  get retryable(): boolean {
    return isRetryableStatus(this.status)
  }
}

export function isRetryableError(error: unknown): boolean {
  return !(error instanceof ApiError) || error.retryable
}

async function fetchApi(path: string, init: RequestInit, started?: Promise<Response>): Promise<Response> {
  try {
    return await (started ?? fetch(`/api${path}`, init))
  } catch {
    const reading = init.method === 'GET' && !/^\/(?:auth|health)/.test(path)
    if (reading) {
      kept.missed = true
    }
    throw new ApiError(0, 'network', reading && !isOnline() ? needsNetworkMessage : networkErrorMessage)
  }
}

type SharedGet = { promise: Promise<unknown>; keepUntil: number | null; prefetched: boolean }

const prefetchKeepMs = 5000
const sharedGets = new Map<string, SharedGet>()
let prefetching = false

export function prefetch(start: () => void) {
  prefetching = true
  try {
    start()
  } finally {
    prefetching = false
  }
}

export function forgetSharedRequests() {
  sharedGets.clear()
  forgetPageWork()
}

function reusableGet(path: string): SharedGet | undefined {
  const shared = sharedGets.get(path)
  if (shared && (shared.keepUntil === null || Date.now() < shared.keepUntil)) {
    return shared
  }
  return undefined
}

function sharedGet<T>(path: string, started?: Promise<Response>): Promise<T> {
  const reusable = reusableGet(path)
  if (reusable) {
    reusable.prefetched ||= prefetching
    return reusable.promise as Promise<T>
  }
  const promise = pageWork(send<T>('GET', path, undefined, started))
  const shared: SharedGet = { promise, keepUntil: null, prefetched: prefetching }
  sharedGets.set(path, shared)
  promise.then(
    () => {
      if (sharedGets.get(path) !== shared) {
        return
      }
      if (shared.prefetched) {
        shared.keepUntil = Date.now() + prefetchKeepMs
      } else {
        sharedGets.delete(path)
      }
    },
    () => {
      if (sharedGets.get(path) === shared) {
        sharedGets.delete(path)
      }
    },
  )
  return promise
}

const savedWatchers = new Set<() => void>()

export function whenSaved(watcher: () => void): () => void {
  savedWatchers.add(watcher)
  return () => savedWatchers.delete(watcher)
}

const addsOnly = /^\/auth\/|\/(?:quick-records|photos)$/

export function request<T>(method: string, path: string, body?: unknown, started?: Promise<Response>): Promise<T> {
  if (method === 'GET') {
    return sharedGet<T>(path, started)
  }
  return write<T>(method, path, body)
}

export function postOnce<T>(key: string, path: string, body: unknown): Promise<T> {
  return write<T>('POST', path, body, key)
}

function write<T>(method: string, path: string, body?: unknown, key?: string): Promise<T> {
  sharedGets.clear()
  const start = () => send<T>(method, path, body, undefined, key)
  const sent = kept.since && !addsOnly.test(path) ? kept.check().then(start) : start()
  return sent.finally(() => {
    sharedGets.clear()
    savedWatchers.forEach((watcher) => watcher())
  })
}

async function send<T>(method: string, path: string, body?: unknown, started?: Promise<Response>, key?: string): Promise<T> {
  const init: RequestInit = { method, credentials: 'same-origin', keepalive: /\/(sent|pins-finished)$/.test(path) }
  if (method === 'GET') {
    init.headers = { [mayBeKeptHeader]: '1' }
  } else if (body instanceof FormData) {
    init.body = body
  } else if (body !== undefined) {
    init.headers = { 'Content-Type': 'application/json' }
    init.body = JSON.stringify(body)
  }
  if (key) {
    init.headers = { ...init.headers, 'Idempotency-Key': key }
  }
  const response = await fetchApi(path, init, started)
  if (response.status === 204) {
    return undefined as T
  }
  const data: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const failure = (data ?? {}) as { error?: string; message?: string; studio?: Studio }
    const fallback = response.status >= 500 ? networkErrorMessage : '連線失敗，請稍後再試'
    throw new ApiError(response.status, failure.error ?? 'unknown', failure.message ?? fallback, failure.studio)
  }
  if (method === 'GET') {
    const at = response.headers?.get(keptAtHeader)
    if (at) {
      kept.answers.set(path, { at, data })
      tellKept()
    } else if (kept.answers.delete(path)) {
      tellKept()
    }
  }
  return data as T
}

type Session = { authenticated: boolean; messageStyle?: MessageStyle }

function remembered(auth: Session): Session {
  rememberSignedIn(auth.authenticated)
  rememberMessageStyle(auth.messageStyle)
  return auth
}

function changeSession(path: string, body?: unknown): Promise<Session> {
  rememberSignedIn(false)
  rememberMessageStyle(null)
  return request<Session>('POST', path, body)
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return error.message
  }
  return networkErrorMessage
}

export const sessionApi = {
  health: () => request<{ status: string; siteLabel?: string }>('GET', '/health'),
  me: () => request<Session>('GET', '/auth/me').then(remembered),
  login: (password: string) => changeSession('/auth/login', { password }).then(remembered),
  logout: () => changeSession('/auth/logout'),
  logoutAll: () => changeSession('/auth/logout-all'),
}
