import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case, DelayRisk } from '../../api/types.ts'
import CaseDelayRisks from './CaseDelayRisks.tsx'

function caseWith(delayRisks?: DelayRisk[]): Case {
  return { id: 7, name: '林宅', summary: { delayRisks } } as Case
}

describe('CaseDelayRisks', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('renders nothing without risks', () => {
    const { container } = render(
      <MemoryRouter>
        <CaseDelayRisks caseData={caseWith()} />
      </MemoryRouter>,
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('lists reasons with finish-date and crew reminder actions', async () => {
    const fetch = vi.fn(() => Promise.resolve(new Response(JSON.stringify({ token: 'tok123', work: { items: [] } }), { headers: { 'Content-Type': 'application/json' } })))
    vi.stubGlobal('fetch', fetch)
    render(
      <MemoryRouter>
        <CaseDelayRisks
          caseData={caseWith([
            { kind: 'finishSoon', finishOn: '2026-12-28', workdaysLeft: 6, unfinished: 2 },
            { kind: 'unreported', assignmentId: 3, trade: '水電', crewName: '阿明', endsOn: '2026-12-18' },
          ])}
        />
      </MemoryRouter>,
    )
    expect(screen.getByRole('region', { name: '可能延誤' })).toHaveAttribute('id', 'delay-risk')
    expect(screen.getByText('完工日 12/28（一） 剩 6 個工作天，還有 2 組工班沒完工')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '調整完工日' })).toHaveAttribute('href', '/cases/7/edit')
    expect(screen.getByText(/業主連結會顯示排程晚於完工日/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '看這筆排程' })).toHaveAttribute('href', '/cases/7?tab=schedule#schedule-3')
    fireEvent.click(screen.getByRole('button', { name: 'LINE 提醒師傅' }))
    expect(await screen.findByText('提醒師傅回報完工')).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledWith('/api/schedule/3/link', expect.objectContaining({ method: 'POST' }))
    expect(screen.queryByRole('button', { name: 'LINE 提醒師傅' })).not.toBeInTheDocument()
  })

  it('hides the finish-date action when only crews are unreported', () => {
    render(
      <MemoryRouter>
        <CaseDelayRisks caseData={caseWith([{ kind: 'unreported', assignmentId: 3, trade: '水電', endsOn: '2026-12-18' }])} />
      </MemoryRouter>,
    )
    expect(screen.queryByRole('link', { name: '調整完工日' })).not.toBeInTheDocument()
  })
})
