import { CaseDetailPage, CaseListPage, DesignerShell, LoginPage } from './homePages.ts'
import { preloadLaterPages } from './laterPages.ts'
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
  const page = firstPage(pathname)
  if (isSharePath(pathname)) {
    return Promise.all([page?.preload()])
  }
  return Promise.all([DesignerShell.preload(), page ? page.preload() : preloadLaterPages()])
}
