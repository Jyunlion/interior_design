import { CaseDetailPage, CaseListPage } from './homePages.ts'
import { isSharePath, SharePage } from './sharePage.ts'

export function firstPage(pathname: string) {
  if (isSharePath(pathname)) {
    return SharePage
  }
  if (pathname === '/' || pathname === '/login') {
    return CaseListPage
  }
  return /^\/cases\/\d+\/?$/.test(pathname) ? CaseDetailPage : null
}
