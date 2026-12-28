import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case, SettlementOverview } from '../../api/types.ts'
import { useCaseAlerts } from '../../lib/useCaseAlerts.ts'
import CaseAlerts from './CaseAlerts.tsx'
import SettlementPrompt from './SettlementPrompt.tsx'

const accepted = { id: 9, warranty: null, name: '林宅', acceptedAt: '2026-12-10T02:00:00Z', summary: { confirmedQuoteTotal: 500000 } } as Case

function stubOverview(overview: Partial<SettlementOverview>) {
  const fetchMock = vi.fn((_input: RequestInfo | URL) =>
    Promise.resolve(new Response(JSON.stringify({ ready: true, latest: null, ...overview }), { status: 200, headers: { 'Content-Type': 'application/json' } })),
  )
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function Prompt({ caseData }: { caseData: Case }) {
  const { alerts, report } = useCaseAlerts(caseData)
  const ignore = () => undefined
  return (
    <>
      <CaseAlerts alerts={alerts} urgent={[]} openSection={null} onOpenSection={ignore} onCloseSection={ignore} onShowTab={ignore} />
      <SettlementPrompt caseData={caseData} onAlerts={report} />
    </>
  )
}

function renderPrompt(caseData: Case) {
  return render(
    <MemoryRouter>
      <Prompt caseData={caseData} />
    </MemoryRouter>,
  )
}

describe('SettlementPrompt', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('prompts for a settlement once acceptance is signed and none exists', async () => {
    const fetchMock = stubOverview({})
    renderPrompt(accepted)
    const link = await screen.findByRole('link', { name: /可以產生結算單了/ })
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

  it('forgets the prompt when the case stops being eligible until it is checked again', async () => {
    stubOverview({})
    const view = renderPrompt(accepted)
    await screen.findByRole('link', { name: /可以產生結算單了/ })
    view.rerender(
      <MemoryRouter>
        <Prompt caseData={{ ...accepted, acceptedAt: null }} />
      </MemoryRouter>,
    )
    expect(view.container).toBeEmptyDOMElement()
    let answer: (response: Response) => void = () => {}
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((resolve) => (answer = resolve))))
    view.rerender(
      <MemoryRouter>
        <Prompt caseData={{ ...accepted }} />
      </MemoryRouter>,
    )
    expect(view.container).toBeEmptyDOMElement()
    answer(new Response(JSON.stringify({ ready: true, latest: null }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    expect(await screen.findByRole('link', { name: /可以產生結算單了/ })).toBeInTheDocument()
  })
})
