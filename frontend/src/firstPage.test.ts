import { describe, expect, it } from 'vitest'
import { firstPage } from './firstPage.ts'
import { CaseDetailPage, CaseListPage, LoginPage } from './homePages.ts'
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
