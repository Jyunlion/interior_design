import { loadPage } from './lib/lazyPage.ts'
import { pageWork } from './lib/pageWork.ts'

type LaterPages = typeof import('./DesignerApp.tsx')

let arrived: LaterPages | undefined
let awaited: Promise<LaterPages> | undefined

export async function loadLaterPages(): Promise<LaterPages> {
  arrived = await import('./DesignerApp.tsx')
  return arrived
}

export function preloadLaterPages(): Promise<void> {
  return loadLaterPages().then(() => undefined, () => undefined)
}

export function arrivedPages(): LaterPages | undefined {
  return arrived
}

export function laterPagesArrival(): Promise<LaterPages> {
  awaited ??= pageWork(loadPage(loadLaterPages))
  return awaited
}
