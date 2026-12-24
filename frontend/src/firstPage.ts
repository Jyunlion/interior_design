import { CaseDetailPage, CaseListPage, LoginPage } from './homePages.ts'
import { isSharePath, SharePage } from './sharePage.ts'

export function firstPage(pathname: string) {
  if (isSharePath(pathname)) {
    return SharePage
  }
  if (pathname === '/login') {
    void CaseListPage.preload()
    return LoginPage
  }
  if (pathname === '/') {
    return CaseListPage
  }
  return /^\/cases\/\d+\/?$/.test(pathname) ? CaseDetailPage : null
}
