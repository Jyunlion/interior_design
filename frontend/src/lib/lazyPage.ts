import { lazy, type ComponentType } from 'react'
import { isOnline } from './network.ts'
import { pageWork } from './pageWork.ts'

export const chunkReloadKey = 'chunk-reload-at'
const reloadGuardMs = 30_000

type PageModule<P> = { default: ComponentType<P> }
type PageImporter<P> = () => Promise<PageModule<P>>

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

export function loadPage<P>(importer: PageImporter<P>): Promise<PageModule<P>> {
  return importer().catch((error: unknown) => {
    if (reloadOnceAfterChunkError()) {
      return new Promise<PageModule<P>>(() => {})
    }
    throw error
  })
}

function settledPage<P>(page: PageModule<P>): Promise<PageModule<P>> {
  return { then: (resolve: (loaded: PageModule<P>) => void) => resolve(page) } as unknown as Promise<PageModule<P>>
}

export function lazyPage<P = object>(importer: PageImporter<P>) {
  let loaded: PageModule<P> | undefined
  const importOnce = () =>
    importer().then((page) => {
      loaded = page
      return page
    })
  return Object.assign(
    lazy(() => (loaded ? settledPage(loaded) : pageWork(loadPage(importOnce)))),
    { preload: () => importOnce().then(() => undefined, () => undefined) },
  )
}
