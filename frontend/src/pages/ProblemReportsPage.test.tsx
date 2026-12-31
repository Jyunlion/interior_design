import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { heldServer } from '../test/heldServer.ts'
import ProblemReportsPage from './ProblemReportsPage.tsx'

const report = { id: 3, page: '/cases/1?tab=quotes', title: '信義林宅', note: '找不到怎麼改單價', screen: '390x844', device: 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)', hasPhoto: true, createdAt: '2026-12-31T02:00:00Z', resolvedAt: null }

describe('ProblemReportsPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('shows where each report came from, and moves it aside once handled', async () => {
    const server = heldServer({ 'PUT /problem-reports/3': { body: { ...report, resolvedAt: '2026-12-31T03:00:00Z' } }, 'DELETE /problem-reports/3': { body: null }, 'GET /problem-reports': { body: [report] } })
    render(
      <MemoryRouter>
        <ProblemReportsPage />
      </MemoryRouter>,
    )
    const card = within(await screen.findByRole('article', { name: '回報 #3' }))
    expect(card.getByRole('link', { name: '信義林宅' })).toHaveAttribute('href', '/cases/1?tab=quotes')
    expect(card.getByText(/iPhone 390x844・\/cases\/1\?tab=quotes/)).toBeInTheDocument()
    expect(card.getByRole('img', { name: '回報 #3附的圖' })).toHaveAttribute('src', '/api/problem-reports/3/photo')
    fireEvent.click(card.getByRole('button', { name: '處理好了：回報 #3' }))
    expect(await screen.findByText('處理好的（1）')).toBeInTheDocument()
    expect(screen.getByText('沒有還沒處理的回報')).toBeInTheDocument()
    expect(server.sent('PUT', '/problem-reports/3')[0].body).toEqual({ resolved: true })
    fireEvent.click(screen.getByRole('button', { name: '刪除回報 #3' }))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: '確定刪除' }))
    await waitFor(() => expect(screen.queryByRole('article')).toBeNull())
  })
})
