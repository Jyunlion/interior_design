import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { StudioFeedback } from '../api/types.ts'
import FeedbackPage from './FeedbackPage.tsx'

function feedback(overrides: Partial<StudioFeedback>): StudioFeedback {
  return {
    id: 1,
    caseId: 3,
    caseName: '信義區 陳宅',
    caseArchived: false,
    rating: 5,
    comment: '',
    displayName: '',
    consentPhotos: false,
    consentQuote: false,
    submittedAt: '2026-12-11T02:00:00Z',
    updatedAt: '2026-12-11T02:00:00Z',
    ...overrides,
  }
}

function stubList(list: StudioFeedback[]) {
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(list), { status: 200, headers: { 'Content-Type': 'application/json' } }))))
}

function renderPage() {
  render(
    <MemoryRouter>
      <FeedbackPage />
    </MemoryRouter>,
  )
}

describe('FeedbackPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('lists feedback newest first with the average rating and links to each case', async () => {
    stubList([
      feedback({ id: 2, caseId: 7, caseName: '大安區 林宅', rating: 4, comment: '收尾很乾淨', displayName: '林小姐', consentPhotos: true }),
      feedback({ id: 1, caseArchived: true, rating: 5 }),
    ])
    renderPage()
    const list = await screen.findByRole('list', { name: '業主回饋' })
    expect(screen.getByText(/平均/)).toHaveTextContent('平均 4.5 星・共 2 則')
    const links = within(list).getAllByRole('link')
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/cases/7?tab=punch', '/cases/3?tab=punch'])
    expect(links[0]).toHaveTextContent('收尾很乾淨')
    expect(links[0]).toHaveTextContent('林小姐')
    expect(links[0]).toHaveTextContent('公開作品照片：同意')
    expect(links[1]).toHaveTextContent('（已封存）')
    expect(links[1]).toHaveTextContent('未填稱呼')
  })

  it('explains how to collect feedback when there is none', async () => {
    stubList([])
    renderPage()
    expect(await screen.findByText(/還沒有業主回饋/)).toBeInTheDocument()
  })
})
