import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ShareDesignAgreement, ShareQuestions } from '../../api/types.ts'
import DesignAgreementView from './DesignAgreementView.tsx'

const agreement: ShareDesignAgreement = {
  id: 1, caseId: 1, version: 1, status: 'sent', feeMode: 'area', areaMilli: 28500, unitPrice: 3500, lumpSum: 0, taxRate: 0,
  deliverables: [{ name: '3D 透視圖', count: 3, unit: '張' }], includedRevisions: 2, extraRevisionFee: 3000, expectedDays: 30, terms: '工程另外報價', validUntil: '', expired: false, creditMode: 'none', creditPercent: 0, creditAmount: 0, credit: 0,
  installments: [{ name: '設計簽約', percent: 100, amount: 99750 }],
  fee: 99750, tax: 0, total: 99750, billedBefore: 0, createdAt: '2026-12-20T01:00:00Z', updatedAt: '2026-12-20T01:00:00Z', sentAt: '2026-12-20T01:00:00Z',
  confirmedAt: null, confirmedBy: '', superseded: false, latestVersion: 1, latestSigned: false,
}

function renderView(change: Partial<ShareDesignAgreement> = {}, questions?: ShareQuestions) {
  render(
    <MemoryRouter>
      <DesignAgreementView token="tok" agreement={{ ...agreement, ...change }} questions={questions} onUpdated={() => undefined} />
    </MemoryRouter>,
  )
}

const signButton = () => screen.queryByRole('button', { name: '我同意並委託設計' })

describe('DesignAgreementView', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('shows until when it can be signed and hides signing after that day', () => {
    renderView({ validUntil: '2026-12-31' })
    expect(screen.getByText('委託單有效至 2026/12/31')).toBeInTheDocument()
    expect(signButton()).toBeInTheDocument()
  })

  it('asks to contact the designer when it has expired', () => {
    renderView({ validUntil: '2026-12-21', expired: true })
    expect(screen.getByText('委託單有效至 2026/12/21，已過期，請聯絡設計師更新')).toBeInTheDocument()
    expect(screen.getByText('已過期')).toBeInTheDocument()
    expect(signButton()).toBeNull()
  })

  it('says nothing about the date once signed', () => {
    renderView({ status: 'confirmed', confirmedAt: '2026-12-22T01:00:00Z', confirmedBy: '林小姐', validUntil: '2026-12-31' })
    expect(screen.queryByText(/有效至/)).toBeNull()
  })

  it('shows the content and does not send without a signature', () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    renderView()
    expect(screen.getByText('28.5 坪 × 每坪', { exact: false })).toBeInTheDocument()
    expect(screen.getByText('包含 2 次；每多一次 NT$ 3,000')).toBeInTheDocument()
    expect(screen.getByText('工程另外報價')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('您的姓名'), { target: { value: '林小姐' } })
    fireEvent.click(signButton()!)
    expect(screen.getByRole('alert')).toHaveTextContent('請在框內簽名')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('lets the client ask before signing and shows the reply', async () => {
    const answered = { id: 1, caseId: 1, location: '', description: '可以分四期付嗎？', requester: '王太太', status: 'declined' as const, reply: '可以', changeOrderId: null, createdAt: '2026-12-21T01:00:00Z', resolvedAt: '2026-12-21T02:00:00Z', photoIds: [], sourceKind: 'design_agreement' as const }
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ kind: 'design_agreement', case: {} }), { status: 201 }))
    vi.stubGlobal('fetch', fetchMock)
    renderView({}, { canAsk: true, items: [answered] })
    expect(screen.getByText('設計師回覆：可以')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '簽名前先問設計師' }))
    expect(screen.queryByLabelText('位置（選填）')).toBeNull()
    fireEvent.change(screen.getByLabelText('想問什麼'), { target: { value: '圖什麼時候好？' } })
    fireEvent.change(screen.getAllByLabelText('您的姓名')[0], { target: { value: '王太太' } })
    fireEvent.click(screen.getByRole('button', { name: '送給設計師' }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/share/tok/requests', expect.objectContaining({ method: 'POST' })))
  })

  it('offers no question once it can no longer be signed', () => {
    renderView({ status: 'confirmed', confirmedAt: '2026-12-22T01:00:00Z', confirmedBy: '林小姐' }, { canAsk: false, items: [] })
    expect(screen.queryByText('簽名前想問的')).toBeNull()
  })

  it('sends an unsigned old version to the new one', () => {
    renderView({ superseded: true, latestVersion: 2, latestToken: 'new' })
    expect(screen.getByText('這是舊版，設計師已傳第 2 版，請簽新版。')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '看第 2 版' })).toHaveAttribute('href', '/s/new')
    expect(signButton()).toBeNull()
  })

  it('keeps a signed version in force until the new one is signed', () => {
    const signed = { status: 'confirmed', confirmedAt: '2026-12-21T01:00:00Z', confirmedBy: '林小姐', superseded: true, latestVersion: 2 } as const
    renderView(signed)
    expect(screen.getByText(/簽名前仍以這一版為準/)).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '林小姐 的簽名' })).toBeInTheDocument()
  })

  it('says which version replaced a signed one', () => {
    renderView({ status: 'confirmed', confirmedAt: '2026-12-21T01:00:00Z', confirmedBy: '林小姐', superseded: true, latestVersion: 2, latestSigned: true })
    expect(screen.getByText('這是舊版，設計委託已改用第 2 版。')).toBeInTheDocument()
  })

  it('explains the credit in plain words only when there is one', () => {
    renderView()
    expect(screen.queryByText(/折抵/)).toBeNull()
    renderView({ creditMode: 'percent', creditPercent: 50, credit: 50000, fee: 100000, tax: 5000, taxRate: 5, total: 105000 })
    const section = screen.getByRole('region', { name: '之後簽工程約，設計費可折抵' })
    expect(section).toHaveTextContent('NT$ 50,000設計費（未稅）的 50%')
    expect(section).toHaveTextContent('整個案子只折抵一次')
    expect(section).toHaveTextContent('設計費 NT$ 105,000 仍照下面各期付清。')
  })
})
