import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case } from '../api/types.ts'
import CaseListPage from './CaseListPage.tsx'

const signed = { confirmedQuoteTotal: 100000, contractTotal: 100000 }

function caseOf(id: number, address: string, summary: Partial<Case['summary']> = {}, rest: Partial<Case> = {}): Case {
  return {
    id, name: `王先生住宅 ${id}`, clientName: '王先生', clientPhone: '', address, areaPing: 0, needsPermit: false, permitStage: '', warrantyStart: '',
    warrantyMonths: 12, startOn: '', finishOn: '', siteRules: '', offWeekdays: [0], workOnHolidays: false, extraOffDates: [], workHours: '', warranty: null, notes: '', createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z', archivedAt: null, acceptedAt: null, acceptedBy: '', acceptanceSigned: false,
    summary: {
      confirmedQuoteTotal: 0, approvedChangeTotal: 0, pendingChangeTotal: 0, contractTotal: 0, changeOrderPercent: 0, changeOrderWarning: false,
      paidTotal: 0, overduePaymentsCount: 0, signedDocumentsCount: 0, openPunchItems: 0, pendingSelections: 0, quoteWaitingDays: null, clientRemindsDue: 0, ...summary,
    },
    ...rest,
  }
}

function answerFor(url: string, cases: Case[]): unknown {
  if (url.includes('/api/day-reminders')) {
    return { crews: [], appointments: [] }
  }
  return /\/api\/cases(\?|$)/.test(url) ? cases : []
}

async function cardsOf(cases: Case[]) {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => new Response(JSON.stringify(answerFor(String(input), cases)), { status: 200, headers: { 'Content-Type': 'application/json' } })))
  render(
    <MemoryRouter>
      <CaseListPage />
    </MemoryRouter>,
  )
  return within(await screen.findByRole('region', { name: '案件清單' })).getAllByRole('link')
}

describe('case cards', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('tells three clients called 王先生 apart by district and floor plan', async () => {
    const cards = await cardsOf([caseOf(1, '台北市信義區松仁路 1 號'), caseOf(2, '新北市板橋區文化路 2 號'), caseOf(3, '台北市信義區莊敬路 3 號')])
    const tiles = cards.map((card) => card.querySelector<HTMLElement>('.plan-tile'))

    expect(tiles.map((tile) => tile?.dataset.place)).toEqual(['信義', '板橋', '信義'])
    expect(new Set(tiles.map((tile) => tile?.querySelector('svg')?.innerHTML)).size).toBe(3)
  })

  it('gives every stage its own icon and style', async () => {
    const cards = await cardsOf([
      caseOf(1, '', { stillDesigning: true }),
      caseOf(2, ''),
      caseOf(3, '', signed),
      caseOf(4, '', signed, { crewCame: true }),
      caseOf(5, '', signed, { acceptedAt: '2026-12-10T00:00:00Z' }),
    ])
    const badges = cards.map((card) => card.querySelector('.stage-badge'))

    expect(badges.map((badge) => badge?.textContent)).toEqual(['設計中', '報價中', '待開工', '施工中', '已完工'])
    expect(new Set(badges.map((badge) => badge?.className)).size).toBe(5)
    expect(new Set(badges.map((badge) => badge?.querySelector('path')?.getAttribute('d'))).size).toBe(5)
  })

  it('offers a jump to the cases only while they are further down the page', async () => {
    const observers: IntersectionObserverCallback[] = []
    vi.stubGlobal('IntersectionObserver', class {
      constructor(report: IntersectionObserverCallback) {
        observers.push(report)
      }
      observe() {}
      disconnect() {}
    })
    const report = (isIntersecting: boolean, top: number) =>
      act(() => observers.forEach((observer) => observer([{ isIntersecting, boundingClientRect: { top } } as IntersectionObserverEntry], {} as IntersectionObserver)))
    await cardsOf([caseOf(1, ''), caseOf(2, '')])
    const jump = () => screen.queryByRole('button', { name: '所有案件 2' })
    expect(jump()).toBeNull()

    report(false, 1200)
    fireEvent.click(jump() as HTMLElement)
    expect(screen.getByRole('heading', { name: '所有案件 2 案' })).toHaveFocus()

    report(true, 70)
    expect(jump()).toBeNull()
    report(false, -300)
    expect(jump()).toBeNull()
  })
})
