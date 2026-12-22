import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ClientIntake } from '../api/types.ts'
import { emptyLifestyle } from '../lib/intakeLifestyle.ts'
import IntakeNotice from './IntakeNotice.tsx'

const base: ClientIntake = {
  id: 1, token: 't', label: '林小姐', note: '', status: 'waiting', contactName: '', phone: '', address: '', areaPing: 0, budget: 0,
  houseType: '', spaces: '', finishBy: '', lifestyle: emptyLifestyle, photoIds: [], referencePhotoIds: [], createdAt: '2026-12-01T00:00:00Z', submittedAt: null, updatedAt: null,
  disabledAt: null, caseId: null, convertedAt: null, lastOpenedAt: null, openCount: 0, lastRemindedAt: null, remindCount: 0,
}

function stubIntakes(intakes: ClientIntake[]) {
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(intakes), { headers: { 'Content-Type': 'application/json' } }))))
}

describe('IntakeNotice', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('tells the designer who opened the intake but has not filled it', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-15T00:00:00Z') })
    stubIntakes([
      { ...base, lastOpenedAt: '2026-12-14T06:30:00Z', openCount: 1 },
      { ...base, id: 2, label: '王小姐', status: 'submitted', contactName: '王美麗', submittedAt: '2026-12-14T00:00:00Z', updatedAt: '2026-12-14T00:00:00Z' },
    ])
    render(
      <MemoryRouter>
        <IntakeNotice />
      </MemoryRouter>,
    )
    expect(await screen.findByText('王美麗 填好需求調查了')).toBeInTheDocument()
    const opened = screen.getByText(/^林小姐 .* 看過需求調查，還沒填$/)
    expect(opened.parentElement?.querySelector('a')).toHaveAttribute('href', '/intakes?open=1')
  })

  it('links a single answered intake to its answers and skips paused prospects', async () => {
    const answered: ClientIntake = { ...base, id: 2, status: 'submitted', contactName: '王美麗', submittedAt: '2026-12-14T00:00:00Z', updatedAt: '2026-12-14T00:00:00Z' }
    stubIntakes([answered, { ...answered, id: 3, contactName: '張先生', pausedAt: '2026-12-15T00:00:00Z' }])
    render(
      <MemoryRouter>
        <IntakeNotice />
      </MemoryRouter>,
    )
    const notice = await screen.findByText('王美麗 填好需求調查了')
    expect(notice.parentElement?.querySelector('a')).toHaveAttribute('href', '/intakes?open=2')
  })

  it('stays quiet when nobody opened or filled an intake', async () => {
    stubIntakes([base])
    const { container } = render(
      <MemoryRouter>
        <IntakeNotice />
      </MemoryRouter>,
    )
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })
})
