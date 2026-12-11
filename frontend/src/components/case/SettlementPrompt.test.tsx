import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case, SettlementOverview } from '../../api/types.ts'
import SettlementPrompt from './SettlementPrompt.tsx'

const accepted = { id: 9, name: '林宅', acceptedAt: '2026-12-10T02:00:00Z', summary: { confirmedQuoteTotal: 500000 } } as Case

function stubOverview(overview: Partial<SettlementOverview>) {
  const fetchMock = vi.fn((_input: RequestInfo | URL) =>
    Promise.resolve(new Response(JSON.stringify({ ready: true, latest: null, ...overview }), { status: 200, headers: { 'Content-Type': 'application/json' } })),
  )
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function renderPrompt(caseData: Case) {
  return render(
    <MemoryRouter>
      <SettlementPrompt caseData={caseData} />
    </MemoryRouter>,
  )
}

describe('SettlementPrompt', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('prompts for a settlement once acceptance is signed and none exists', async () => {
    const fetchMock = stubOverview({})
    renderPrompt(accepted)
    const link = await screen.findByRole('link', { name: '產生結算單' })
    expect(link).toHaveAttribute('href', '/cases/9/settlement')
    expect(screen.getByText('驗收已簽，可以產生結算單了')).toBeInTheDocument()
    expect(String(fetchMock.mock.calls[0][0])).toContain('/api/cases/9/settlement')
  })

  it('stays hidden when a settlement was already issued', async () => {
    const fetchMock = stubOverview({ latest: { id: 1 } as SettlementOverview['latest'] })
    const { container } = renderPrompt(accepted)
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled())
    await Promise.resolve()
    expect(container).toBeEmptyDOMElement()
  })

  it('does not ask before acceptance is signed', () => {
    const fetchMock = stubOverview({})
    const { container } = renderPrompt({ ...accepted, acceptedAt: null })
    expect(fetchMock).not.toHaveBeenCalled()
    expect(container).toBeEmptyDOMElement()
  })
})
