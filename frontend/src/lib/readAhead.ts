import { firstReads, takeStarted } from '../api/firstReads.ts'
import { prefetch, request } from '../api/request.ts'
import { preloadCaseTab } from '../components/case/lazyTabs.ts'

let aheadOf = ''

export function readAhead(pathname: string, search: string): void {
  if (pathname === aheadOf) {
    return
  }
  aheadOf = pathname
  prefetch(() => firstReads(pathname, search).forEach((path) => void request('GET', path, undefined, takeStarted(path))))
  if (/^\/cases\/\d+\/?$/.test(pathname)) {
    preloadCaseTab(new URLSearchParams(search).get('tab'))
  }
}
