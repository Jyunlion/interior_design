import { afterEach, describe, expect, it, vi } from 'vitest'
import { firstPage, loadFirstPage } from './firstPage.ts'
import { CaseDetailPage, CaseListPage, DesignerShell, LoginPage } from './homePages.ts'
import * as laterPages from './laterPages.ts'
import { SharePage } from './sharePage.ts'

describe('firstPage', () => {
  it('names the page whose code must be ready before the first render', () => {
    expect(firstPage('/')).toBe(CaseListPage)
    expect(firstPage('/login')).toBe(LoginPage)
    expect(firstPage('/cases/12')).toBe(CaseDetailPage)
    expect(firstPage('/cases/12/')).toBe(CaseDetailPage)
    expect(firstPage('/s/abc')).toBe(SharePage)
  })

  it('leaves other pages to load on their own', () => {
    for (const path of ['/cases/new', '/cases/12/edit', '/quotes/3']) {
      expect(firstPage(path)).toBeNull()
    }
  })
})

describe('loadFirstPage', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('waits for the rest of the pages only when the first page is one of them', async () => {
    vi.spyOn(DesignerShell, 'preload').mockResolvedValue(undefined)
    const rest = vi.spyOn(laterPages, 'preloadLaterPages').mockResolvedValue(undefined)
    for (const page of [CaseListPage, CaseDetailPage, LoginPage, SharePage]) {
      vi.spyOn(page, 'preload').mockResolvedValue(undefined)
    }
    for (const [path, waits] of [['/', 0], ['/login', 0], ['/cases/12', 0], ['/s/abc', 0], ['/quotes/3', 1], ['/cases/12/edit', 1]] as const) {
      rest.mockClear()
      await loadFirstPage(path)
      expect(rest).toHaveBeenCalledTimes(waits)
    }
  })

  it('waits for the designer routes on every designer page, but never loads them for a share link', async () => {
    const routes = vi.spyOn(DesignerShell, 'preload').mockResolvedValue(undefined)
    for (const page of [CaseListPage, CaseDetailPage, LoginPage, SharePage]) {
      vi.spyOn(page, 'preload').mockResolvedValue(undefined)
    }
    await loadFirstPage('/s/abc')
    expect(SharePage.preload).toHaveBeenCalled()
    expect(routes).not.toHaveBeenCalled()
    for (const path of ['/', '/login', '/cases/12', '/quotes/3']) {
      routes.mockClear()
      await loadFirstPage(path)
      expect(routes).toHaveBeenCalledOnce()
    }
  })
})
