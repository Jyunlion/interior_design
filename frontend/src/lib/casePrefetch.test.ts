import { afterEach, expect, it, vi } from 'vitest'
import { casePageApi } from '../api/casePage.ts'
import { forgetSharedRequests } from '../api/request.ts'
import { prefetchCaseTab } from './casePrefetch.ts'

afterEach(() => {
  forgetSharedRequests()
  vi.unstubAllGlobals()
})

it('asks for the data of a tapped tab while its code is still on the way, and the tab reuses it', async () => {
  const asked: string[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(url)
    return Response.json([])
  })
  prefetchCaseTab(7, 'deposits')
  expect(asked).toEqual(['/api/cases/7/deposits'])
  await casePageApi.listDeposits(7)
  expect(asked).toHaveLength(1)
})
