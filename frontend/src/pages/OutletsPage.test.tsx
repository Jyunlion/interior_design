import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import OutletsPage from './OutletsPage.tsx'

const outlet = { id: 1, space: '客廳', kind: '雙插', quantity: 3, heightCm: 30, purpose: '', note: '', clientNote: '', needsReview: false }
const list = { outlets: [outlet], awaiting: false, confirmations: [], shareToken: '', sentAt: null, rooms: [] }
const electrician = { id: 4, caseId: 7, caseName: '陳宅', trade: '水電', crewName: '阿明', startsOn: '2099-12-28', endsOn: '2099-12-28', datesSeenAt: '2026-12-01T02:00:00Z', doneAt: null, contentChange: { outlets: { before: [{ ...outlet, quantity: 2 }], after: [outlet] } } }

function showPage(schedule: object[], shown: object = list) {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const body = init?.method === 'POST' ? { token: 'tok', work: { items: [] } } : url.includes('/outlets') ? shown : url.endsWith('/schedule') ? schedule : url.endsWith('/cases/7') ? { id: 7, name: '陳宅', clientName: '' } : []
      return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    }),
  )
  render(
    <MemoryRouter initialEntries={['/cases/7/outlets']}>
      <Routes>
        <Route path="/cases/:caseId/outlets" element={<OutletsPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('OutletsPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('offers to tell the electrician who has seen an older list', async () => {
    showPage([electrician, { ...electrician, id: 5, trade: '油漆', contentChange: undefined }])
    expect(await screen.findByText('水電 阿明：改了開關插座，師傅還沒看過')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^LINE 告訴水電/ }))
    expect(await screen.findByText('開關插座改了，告訴師傅')).toBeInTheDocument()
    expect(decodeURIComponent(screen.getByRole('link', { name: '傳到 LINE' }).getAttribute('href') ?? '')).toContain('・開關插座：「客廳：雙插」數量 2 改成 3')
    expect(screen.queryByRole('button', { name: /^LINE 告訴水電/ })).toBeNull()
  })

  it('asks per crew when two electricians have seen an older list', async () => {
    showPage([electrician, { ...electrician, id: 6, crewName: '阿強' }])
    fireEvent.click(await screen.findByRole('button', { name: 'LINE 告訴水電 阿強改了什麼' }))
    expect(await screen.findByText('開關插座改了，告訴師傅')).toBeInTheDocument()
    expect(decodeURIComponent(screen.getByRole('link', { name: '傳到 LINE' }).getAttribute('href') ?? '')).toContain('阿強師傅您好')
    expect(screen.queryByRole('button', { name: 'LINE 告訴水電 阿強改了什麼' })).toBeNull()
    expect(screen.getByRole('button', { name: 'LINE 告訴水電 阿明改了什麼' })).toBeInTheDocument()
  })

  it('says what is not sent yet and sends it with one button', async () => {
    const confirmed = { version: 1, lines: [{ ...outlet, quantity: 2 }], confirmedBy: '王太太', confirmedAt: '2026-12-20T02:00:00Z' }
    showPage([], { ...list, awaiting: true, unsent: true, sentLines: [{ ...outlet, quantity: 2 }], confirmations: [confirmed], shareToken: 'tok' })
    const status = await screen.findByRole('region', { name: '確認狀態' })
    expect(status).toHaveTextContent('有修改還沒傳')
    expect(status).toHaveTextContent('業主的連結還是上次傳的內容')
    expect(status).toHaveTextContent('數量 2 改成 3')
    expect(screen.getByRole('button', { name: '把修改傳給業主' })).toBeInTheDocument()
  })

  it('sends the designer to the schedule when the electrician had already finished', async () => {
    showPage([{ ...electrician, doneAt: '2026-12-20T02:00:00Z', contentChange: undefined, doneChange: electrician.contentChange }])
    expect(await screen.findByText(/^水電 阿明已回報完工/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '去排程請他補做' })).toHaveAttribute('href', '/cases/7?tab=schedule#schedule-4')
  })

  it('asks about a height typed in millimetres before saving', async () => {
    showPage([])
    fireEvent.click(await screen.findByRole('button', { name: /雙插/ }))
    const height = screen.getByLabelText('離地高度（cm，從完成的地板量）')
    const saves = () => vi.mocked(fetch).mock.calls.filter(([, init]) => init?.method === 'PUT')
    fireEvent.change(height, { target: { value: '1100' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(screen.getByText('離地高度寫 1100：是不是 110 公分？')).toBeInTheDocument()
    expect(saves()).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: '改成 110 公分' }))
    expect(height).toHaveValue('110')
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    await vi.waitFor(() => expect(saves()).toHaveLength(1))
  })

  it('says nothing when no crew has seen an older list', async () => {
    showPage([{ ...electrician, contentChange: undefined }])
    expect(await screen.findByRole('button', { name: /雙插/ })).toBeInTheDocument()
    expect(screen.queryByText(/師傅還沒看過/)).toBeNull()
    expect(screen.queryByRole('button', { name: /^LINE 告訴水電/ })).toBeNull()
  })
})
