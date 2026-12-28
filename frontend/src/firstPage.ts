import { CaseDetailPage, CaseListPage, DesignerApp, LoginPage } from './homePages.ts'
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

export function loadFirstPage(pathname: string): Promise<unknown> {
  const app = isSharePath(pathname) ? undefined : DesignerApp.preload()
  return Promise.all([app, firstPage(pathname)?.preload()])
}
