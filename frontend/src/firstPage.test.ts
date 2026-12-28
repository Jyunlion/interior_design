import { afterEach, describe, expect, it, vi } from 'vitest'
import { firstPage, loadFirstPage } from './firstPage.ts'
import { CaseDetailPage, CaseListPage, DesignerApp, LoginPage } from './homePages.ts'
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

  it('waits for the designer routes on every designer page, but never loads them for a share link', async () => {
    const routes = vi.spyOn(DesignerApp, 'preload').mockResolvedValue(undefined)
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
