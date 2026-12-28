import { firstReads, takeStarted } from '../api/firstReads.ts'
import { prefetch, request } from '../api/request.ts'

let aheadOf = ''

export const loadCaseTabList = () => import('../components/case/lazyTabs.ts')

export function readAhead(pathname: string, search: string): void {
  if (pathname === aheadOf) {
    return
  }
  aheadOf = pathname
  prefetch(() => firstReads(pathname, search).forEach((path) => void request('GET', path, undefined, takeStarted(path))))
  if (/^\/cases\/\d+\/?$/.test(pathname)) {
    loadCaseTabList().then(({ preloadCaseTab }) => preloadCaseTab(new URLSearchParams(search).get('tab')), () => undefined)
  }
}
