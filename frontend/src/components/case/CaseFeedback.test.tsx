import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case, CaseFeedback as CaseFeedbackData } from '../../api/types.ts'
import CaseFeedback from './CaseFeedback.tsx'

const caseData = { id: 3, name: '信義區 陳宅', clientName: '王太太', acceptedAt: '2026-12-10T02:00:00Z' } as Case

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
}

function stubApi(data: CaseFeedbackData) {
  const requests: { method: string; url: string }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      const url = String(input)
      requests.push({ method, url })
      if (url.endsWith('/feedback-reminded')) {
        return Promise.resolve(jsonResponse({ lastRemindedAt: '2026-12-19T02:00:00Z', remindCount: 3 }))
      }
      if (url.endsWith('/progress-link')) {
        return Promise.resolve(jsonResponse({ token: 'tok123' }))
      }
      return Promise.resolve(jsonResponse(data))
    }),
  )
  return requests
}

const waiting: CaseFeedbackData = { feedback: null, accepted: true, progressToken: 'tok', editableUntil: null, lastRemindedAt: '2026-12-15T02:00:00Z', remindCount: 2 }

function renderCard() {
  render(
    <MemoryRouter>
      <CaseFeedback caseData={caseData} />
    </MemoryRouter>,
  )
}

describe('CaseFeedback', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('scrolls to the card when opened from the home list', async () => {
    stubApi(waiting)
    const scrolled: Element[] = []
    const originalScroll = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this)
    }
    try {
      render(
        <MemoryRouter initialEntries={['/cases/3?tab=punch#case-feedback']}>
          <CaseFeedback caseData={caseData} />
        </MemoryRouter>,
      )
      const card = await screen.findByRole('region', { name: '業主回饋' })
      await vi.waitFor(() => expect(scrolled).toEqual([card]))
    } finally {
      Element.prototype.scrollIntoView = originalScroll
    }
  })

  it('stays hidden before acceptance', async () => {
    const requests = stubApi({ ...waiting, accepted: false })
    renderCard()
    await vi.waitFor(() => expect(requests).toHaveLength(1))
    expect(screen.queryByRole('region', { name: '業主回饋' })).not.toBeInTheDocument()
  })

  it('sends the LINE request with the progress link and records the reminder', async () => {
    const requests = stubApi(waiting)
    renderCard()
    const card = await screen.findByRole('region', { name: '業主回饋' })
    expect(within(card).getByText('上次提醒 12/15・共 2 次')).toBeInTheDocument()
    const link = within(card).getByRole('link', { name: 'LINE 請業主留回饋' })
    expect(decodeURIComponent(link.getAttribute('href') ?? '')).toContain('/s/tok')
    link.click()
    await within(card).findByText('上次提醒 12/19・共 3 次')
    expect(requests.some((request) => request.method === 'POST' && request.url === '/api/cases/3/feedback-reminded')).toBe(true)
    expect(within(card).getByRole('link', { name: '全部回饋' })).toHaveAttribute('href', '/feedback')
  })

  it('prepares a progress link first when there is none', async () => {
    stubApi({ ...waiting, progressToken: '', lastRemindedAt: null, remindCount: 0 })
    renderCard()
    const card = await screen.findByRole('region', { name: '業主回饋' })
    within(card).getByRole('button', { name: '準備進度連結' }).click()
    const link = await within(card).findByRole('link', { name: 'LINE 請業主留回饋' })
    expect(decodeURIComponent(link.getAttribute('href') ?? '')).toContain('/s/tok123')
  })

  it('shows the rating, comment, consent flags and dates', async () => {
    stubApi({
      ...waiting,
      feedback: {
        id: 1,
        caseId: 3,
        rating: 4,
        comment: '工班很準時',
        displayName: '',
        consentPhotos: true,
        consentQuote: false,
        submittedAt: '2026-12-11T02:00:00Z',
        updatedAt: '2026-12-12T02:00:00Z',
      },
      editableUntil: '2026-12-18T02:00:00Z',
    })
    renderCard()
    const card = await screen.findByRole('region', { name: '業主回饋' })
    expect(within(card).getByText('工班很準時')).toBeInTheDocument()
    expect(within(card).getByText('稱呼：未填稱呼')).toBeInTheDocument()
    expect(within(card).getByText('前後對照照片：同意')).toHaveClass('badge--confirmed')
    expect(within(card).getByText('引用回饋文字：未同意')).not.toHaveClass('badge--confirmed')
    expect(within(card).getByText(/2026\/12\/11 送出，2026\/12\/12 修改；業主可修改到 12\/18（五）/)).toBeInTheDocument()
    expect(within(card).queryByRole('link', { name: 'LINE 請業主留回饋' })).not.toBeInTheDocument()
  })
})
