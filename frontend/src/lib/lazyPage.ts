import { lazy, type ComponentType } from 'react'
import { isOnline } from './network.ts'

export const chunkReloadKey = 'chunk-reload-at'
const reloadGuardMs = 30_000
const idleFallbackMs = 2000

type PageModule = { default: ComponentType }
type PageImporter = () => Promise<PageModule>

function readReloadAt(): number {
  try {
    return Number(window.sessionStorage.getItem(chunkReloadKey)) || 0
  } catch {
    return 0
  }
}

function writeReloadAt(at: number): boolean {
  try {
    window.sessionStorage.setItem(chunkReloadKey, String(at))
    return true
  } catch {
    return false
  }
}

export function reloadOnceAfterChunkError(now = Date.now()): boolean {
  if (!isOnline() || now - readReloadAt() < reloadGuardMs || !writeReloadAt(now)) {
    return false
  }
  window.location.reload()
  return true
}

export function loadPage(importer: PageImporter): Promise<PageModule> {
  return importer().catch((error: unknown) => {
    if (reloadOnceAfterChunkError()) {
      return new Promise<PageModule>(() => {})
    }
    throw error
  })
}

function settledPage(page: PageModule): Promise<PageModule> {
  return { then: (resolve: (loaded: PageModule) => void) => resolve(page) } as unknown as Promise<PageModule>
}

export function lazyPage(importer: PageImporter) {
  let loaded: PageModule | undefined
  const importOnce = () =>
    importer().then((page) => {
      loaded = page
      return page
    })
  return Object.assign(
    lazy(() => (loaded ? settledPage(loaded) : loadPage(importOnce))),
    { preload: () => importOnce().then(() => undefined, () => undefined) },
  )
}

export function whenIdle(task: () => void): () => void {
  const { requestIdleCallback, cancelIdleCallback } = window
  if (typeof requestIdleCallback === 'function' && typeof cancelIdleCallback === 'function') {
    const handle = requestIdleCallback(task)
    return () => cancelIdleCallback(handle)
  }
  const timer = window.setTimeout(task, idleFallbackMs)
  return () => window.clearTimeout(timer)
}
