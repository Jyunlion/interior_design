import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ChangeOrder, Quote, ShareView } from '../api/types.ts'
import SharePage from './SharePage.tsx'
import '../test/loadedShareViews.ts'

const emptySection = { lines: [], total: 0, paid: 0, remaining: 0 }

const quote: Quote = {
  id: 1,
  caseId: 1,
  version: 1,
  status: 'confirmed',
  subtotal: 500000,
  discount: 0,
  total: 500000,
  items: [],
  sentAt: '2026-12-03T02:00:00Z',
  confirmedAt: '2026-12-04T02:00:00Z',
  confirmedBy: '林小姐',
  shareToken: 'abc',
  createdAt: '2026-12-01T00:00:00Z',
  terms: '',
  signed: false,
  validUntil: '',
  expired: false,
}

const order: ChangeOrder = {
  id: 3,
  caseId: 1,
  number: 2,
  title: '改用超耐磨地板',
  reason: '',
  status: 'approved',
  total: 30000,
  items: [],
  photoIds: [],
  sentAt: '2026-12-05T02:00:00Z',
  decidedAt: '2026-12-06T02:00:00Z',
  decidedBy: '林小姐',
  rejectReason: '',
  shareToken: 'abc',
  createdAt: '2026-12-05T02:00:00Z',
  signed: false,
  extraDays: 3,
  replyDays: 0,
  replyBy: '',
}

const progress: NonNullable<ShareView['progress']> = {
  siteLogs: [{ id: 1, caseId: 1, logDate: '2026-12-05', summary: '水電配管完成', concealedWork: false, photoIds: [], createdAt: '' }],
  changeOrders: [],
  payments: [],
  money: { contractReady: false, construction: emptySection, retentionHeld: 0, designFees: emptySection, advances: emptySection, paidTotal: 0, remainingTotal: 0 },
  summary: {
    confirmedQuoteTotal: 0,
    approvedChangeTotal: 0,
    pendingChangeTotal: 0,
    contractTotal: 0,
    changeOrderPercent: 0,
    changeOrderWarning: false,
    paidTotal: 0,
    overduePaymentsCount: 0,
    signedDocumentsCount: 0,
    openPunchItems: 0,
    pendingSelections: 0,
    quoteWaitingDays: null,
    changeWaitingDays: null,
  },
  upcoming: [],
  schedule: [],
  selections: [],
  finishChanges: [],
  canRepair: false,
  documents: [],
  designFees: [],
  repairs: [],
  canRequest: false,
  requests: [],
  todos: [],
  warranty: null,
}

function show(view: ShareView) {
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(view), { status: 200, headers: { 'Content-Type': 'application/json' } }))))
  render(
    <MemoryRouter initialEntries={['/s/abc']}>
      <Routes>
        <Route path="/s/:token" element={<SharePage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('SharePage client polish', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('does not repeat the address already in the case name and shows log dates as YYYY/M/D', async () => {
    show({ kind: 'progress', case: { name: '林宅 台中市西區民生路 10 號', address: '台中市西區民生路 10 號', clientName: '林小姐' }, progress })
    expect(await screen.findByText('2026/12/5')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('林宅 台中市西區民生路 10 號')
    expect(document.querySelector('.doc-header__address')).toBeNull()
  })

  it('speaks to the client and marks a resent quote as updated', async () => {
    show({ kind: 'quote', case: { name: '林宅', address: '', clientName: '林小姐' }, quote: { ...quote, status: 'sent', confirmedAt: null, confirmedBy: '', sentAt: '2026-12-24T02:00:00Z', resentAt: '2026-12-22T02:00:00Z' } })
    expect(await screen.findByText('等您確認')).toBeInTheDocument()
    expect(screen.getByText('第 1 版・更新日期 2026/12/22')).toBeInTheDocument()
    expect(screen.getByText(/設計師已在 2026\/12\/22 更新這份報價/)).toBeInTheDocument()
    expect(screen.queryByText(/業主/)).toBeNull()
  })

  it('links to the closing pack only after acceptance', async () => {
    show({ kind: 'progress', case: { name: '林宅', address: '', clientName: '林小姐' }, progress: { ...progress, acceptedAt: '2026-12-10T02:00:00Z' } })
    expect(await screen.findByRole('link', { name: /結案資料/ })).toHaveAttribute('href', '/s/abc/closing')
  })

  it('shows the planned period on the progress link before acceptance', async () => {
    show({ kind: 'progress', case: { name: '林宅', address: '', clientName: '林小姐', startOn: '2026-12-15', finishOn: '2027-03-15' }, progress })
    expect(await screen.findByText('預計工期 2026/12/15～2027/3/15')).toBeInTheDocument()
  })

  it('shows the acceptance date instead of the planned period after acceptance', async () => {
    show({ kind: 'progress', case: { name: '林宅', address: '', clientName: '林小姐', startOn: '2026-12-15', finishOn: '2027-03-15' }, progress: { ...progress, acceptedAt: '2027-03-09T17:00:00Z' } })
    expect(await screen.findByText('已於 2027/3/10 驗收')).toBeInTheDocument()
    expect(screen.queryByText(/預計工期/)).toBeNull()
  })

  it('has no closing pack link before acceptance', async () => {
    show({ kind: 'progress', case: { name: '林宅', address: '', clientName: '林小姐' }, progress })
    await screen.findByText('水電配管完成')
    expect(screen.queryByRole('link', { name: /結案資料/ })).toBeNull()
  })

  it('tags stopped days on the client progress log with the reason only', async () => {
    const stoppedLog = { id: 2, caseId: 1, logDate: '2026-12-06', summary: '颱風停工', concealedWork: false, photoIds: [], stopReason: 'weather' as const, createdAt: '' }
    show({ kind: 'progress', case: { name: '林宅', address: '', clientName: '林小姐' }, progress: { ...progress, siteLogs: [stoppedLog, ...progress.siteLogs] } })
    expect(await screen.findByText('停工：天候')).toBeInTheDocument()
    expect(screen.getAllByText(/^停工：/)).toHaveLength(1)
  })

  it('tells the client on the progress link that the handover is signed, with the date', async () => {
    show({ kind: 'progress', case: { name: '林宅', address: '', clientName: '林小姐' }, progress: { ...progress, handoverSignedAt: '2026-12-19T02:00:00Z' } })
    expect(await screen.findByText('已簽收交屋（2026/12/19）')).toBeInTheDocument()
  })

  it('shows no handover line on the progress link until the client signed', async () => {
    show({ kind: 'progress', case: { name: '林宅', address: '', clientName: '林小姐' }, progress })
    await screen.findByRole('heading', { level: 1 })
    expect(screen.queryByText(/已簽收交屋/)).not.toBeInTheDocument()
  })

  it('keeps the address when the case name does not contain it', async () => {
    show({ kind: 'progress', case: { name: '林宅', address: '台中市西區民生路 10 號', clientName: '林小姐' }, progress })
    expect(await screen.findByText('台中市西區民生路 10 號')).toHaveClass('doc-header__address')
  })

  it('still shows the new finish date after the client approved extra days', async () => {
    show({ kind: 'change_order', case: { name: '林宅', address: '', clientName: '林小姐', finishOn: '2027-02-04' }, changeOrder: order })
    expect(await screen.findByText('工期增加 3 天，新的完工日 2027/2/4')).toBeInTheDocument()
  })

  it('prefills the name typed on another case on this device', async () => {
    localStorage.setItem('shareSignerLastClient', '林小姐')
    show({ kind: 'quote', case: { name: '林宅', address: '', clientName: '林小姐' }, quote: { ...quote, status: 'sent', confirmedAt: null, confirmedBy: '' } })
    expect(await screen.findByLabelText('您的姓名')).toHaveValue('林小姐')
  })

  it('tells the client what happens next after confirming a quote', async () => {
    show({ kind: 'quote', case: { name: '林宅', address: '', clientName: '林小姐', startOn: '2099-01-05' }, quote })
    const next = await screen.findByRole('region', { name: '接下來' })
    expect(next).toHaveTextContent('預計 2099/1/5 開工')
    expect(next).toHaveTextContent('設計師都會用 LINE 傳連結給您')
  })
})
