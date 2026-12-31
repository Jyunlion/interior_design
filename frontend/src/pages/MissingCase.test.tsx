import { render, screen } from '@testing-library/react'
import type { ReactElement } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import CaseFormPage from './CaseFormPage.tsx'
import CaseHistoryPage from './CaseHistoryPage.tsx'
import ChangeOrderPage from './ChangeOrderPage.tsx'
import MaterialBoardPage from './MaterialBoardPage.tsx'
import PhotoSpotPages from './PhotoSpotPages.tsx'
import PunchWalkPages from './PunchWalkPages.tsx'
import SiteLogFormPage from './SiteLogFormPage.tsx'
import StylePhotosPage from './StylePhotosPage.tsx'
import WeeklyReportPage from './WeeklyReportPage.tsx'

const answer = (body: unknown, status: number) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))

let caseStatus: number

beforeEach(() => {
  caseStatus = 404
  vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => (/\/api\/cases\//.test(String(input)) ? answer({ error: caseStatus === 404 ? 'not_found' : 'internal', message: caseStatus === 404 ? '找不到資料' : '系統忙線中' }, caseStatus) : answer([], 200))))
})

afterEach(() => {
  vi.unstubAllGlobals()
})

function open(path: string, route: string, element: ReactElement) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path={route} element={element} />
      </Routes>
    </MemoryRouter>,
  )
}

it.each([
  ['edit', '/cases/9/edit', '/cases/:caseId/edit', CaseFormPage],
  ['a new change order', '/cases/9/change-orders/new', '/cases/:caseId/change-orders/new', ChangeOrderPage],
  ['a new site log', '/cases/9/site-logs/new', '/cases/:caseId/site-logs/new', SiteLogFormPage],
  ['the weekly report', '/cases/9/weekly', '/cases/:caseId/weekly', WeeklyReportPage],
  ['the record of agreements', '/cases/9/history', '/cases/:caseId/history', CaseHistoryPage],
  ['style photos', '/cases/9/first-meeting/photos', '/cases/:caseId/first-meeting/photos', StylePhotosPage],
  ['a photo spot', '/cases/9/spots/3', '/cases/:caseId/spots/*', PhotoSpotPages],
  ['the punch walk', '/cases/9/walk', '/cases/:caseId/walk/*', PunchWalkPages],
])('says a deleted case is gone instead of offering a form or a retry on %s', async (_, path, route, Page) => {
  open(path, route, <Page />)
  expect(await screen.findByText('找不到這個案件，可能已經刪除。')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: '返回' })).toHaveAttribute('href', '/')
  const notReporting = screen.queryAllByRole('button').filter((button) => button.getAttribute('aria-label') !== '卡住了，回報這一頁')
  expect(notReporting).toEqual([])
})

it('still offers a retry when the server only failed for now', async () => {
  caseStatus = 500
  open('/cases/9/walk', '/cases/:caseId/walk/*', <PunchWalkPages />)
  expect(await screen.findByRole('button', { name: '再試一次' })).toBeInTheDocument()
  expect(screen.queryByText('找不到這個案件，可能已經刪除。')).not.toBeInTheDocument()
})

it('keeps the site log form open when the case only failed to load', async () => {
  caseStatus = 500
  open('/cases/9/site-logs/new', '/cases/:caseId/site-logs/new', <SiteLogFormPage />)
  expect(await screen.findByRole('button', { name: '再試一次' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: '儲存日誌' })).toBeInTheDocument()
})

it('does not show the whole material library on the board of a case that cannot exist', async () => {
  open('/cases/abc/board', '/cases/:caseId/board', <MaterialBoardPage />)
  expect(await screen.findByText('找不到資料')).toBeInTheDocument()
  expect(vi.mocked(fetch).mock.calls.map(([input]) => String(input))).not.toContain('/api/materials')
})
