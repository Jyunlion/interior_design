import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { startFirstReads } from '../api/firstReads.ts'
import { casePageApi } from '../api/casePage.ts'
import { forgetSharedRequests } from '../api/request.ts'
import { ScheduleTab } from '../components/case/lazyTabs.ts'
import { readAhead } from './readAhead.ts'
import { rememberSignedIn } from './sessionHint.ts'

const asked: string[] = []

beforeEach(() => {
  asked.length = 0
  forgetSharedRequests()
  readAhead('/elsewhere', '')
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(url)
    return Response.json({ id: 7 })
  })
})

afterEach(() => {
  forgetSharedRequests()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  localStorage.clear()
})

it('starts the data and the tab code together, and the page asks for the same data only once', async () => {
  const code = vi.spyOn(ScheduleTab, 'preload').mockResolvedValue(undefined)
  readAhead('/cases/7', '?tab=schedule')
  expect(asked).toEqual(['/api/cases/7', '/api/cases/7/schedule'])
  await vi.waitFor(() => expect(code).toHaveBeenCalledOnce())
  await casePageApi.getCase(7)
  readAhead('/cases/7', '?tab=payments')
  expect(asked).toHaveLength(2)
})

it('uses the answers that were requested before the app was ready', async () => {
  rememberSignedIn(true)
  startFirstReads({ pathname: '/cases/7', search: '' })
  readAhead('/cases/7', '')
  expect(await casePageApi.getCase(7)).toEqual({ id: 7 })
  expect(asked).toEqual(['/api/cases/7'])
})
