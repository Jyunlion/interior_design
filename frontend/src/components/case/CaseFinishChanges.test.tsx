import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case } from '../../api/types.ts'
import CaseFinishChanges from './CaseFinishChanges.tsx'

const changes = [{ id: 1, caseId: 7, fromOn: '2027-02-10', toOn: '2027-02-17', reason: '連日下雨', changedAt: '2026-12-19T01:00:00Z' }]
const caseData = { id: 7, name: '林宅', clientName: '王先生', finishOn: '2027-02-17', workCalendar: { offWeekdays: [0], offDates: [], workHours: '' } } as unknown as Case

function stubFetch() {
  const fetch = vi.fn((url: string) => {
    const body = url.endsWith('/finish-changes') ? changes : url.endsWith('/schedule') ? [] : { token: 'tok123' }
    return Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }))
  })
  vi.stubGlobal('fetch', fetch)
}

function renderAt(state?: unknown) {
  render(
    <MemoryRouter initialEntries={[{ pathname: '/cases/7', state }]}>
      <CaseFinishChanges caseData={caseData} />
    </MemoryRouter>,
  )
}

describe('CaseFinishChanges', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('offers the delay notice for the latest change in the list', async () => {
    stubFetch()
    renderAt()
    fireEvent.click(await screen.findByText('工期調整過 1 次'))
    fireEvent.click(screen.getByRole('button', { name: '傳延期說明給業主' }))
    const link = await screen.findByRole('link', { name: '傳到 LINE' })
    const text = decodeURIComponent(link.getAttribute('href') ?? '')
    expect(text).toContain('王先生您好，「林宅」預計完工從 2027/2/10 改到 2027/2/17（多 6 個工作天），原因：連日下雨。')
    expect(text).toContain('進度隨時看：')
    expect(text).toContain('tok123')
    expect(screen.queryByLabelText('完工日已調整')).not.toBeInTheDocument()
  })

  it('prompts right after saving a finish date change', async () => {
    stubFetch()
    renderAt({ finishChangeSaved: true })
    const prompt = await screen.findByRole('region', { name: '完工日已調整' })
    expect(prompt).toHaveTextContent('要不要跟業主說明')
    expect(screen.getAllByRole('button', { name: '傳延期說明給業主' })).toHaveLength(1)
  })
})
