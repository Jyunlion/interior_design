import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ShareDesignAgreement } from '../../api/types.ts'
import DesignAgreementView from './DesignAgreementView.tsx'

const agreement: ShareDesignAgreement = {
  id: 1, caseId: 1, version: 1, status: 'sent', feeMode: 'area', areaMilli: 28500, unitPrice: 3500, lumpSum: 0, taxRate: 0,
  deliverables: [{ name: '3D 透視圖', count: 3, unit: '張' }], includedRevisions: 2, extraRevisionFee: 3000, expectedDays: 30, terms: '工程另外報價', validUntil: '', expired: false,
  installments: [{ name: '設計簽約', percent: 100, amount: 99750 }],
  fee: 99750, tax: 0, total: 99750, billedBefore: 0, createdAt: '2026-12-20T01:00:00Z', updatedAt: '2026-12-20T01:00:00Z', sentAt: '2026-12-20T01:00:00Z',
  confirmedAt: null, confirmedBy: '', superseded: false, latestVersion: 1, latestSigned: false,
}

function renderView(change: Partial<ShareDesignAgreement> = {}) {
  render(
    <MemoryRouter>
      <DesignAgreementView token="tok" agreement={{ ...agreement, ...change }} onUpdated={() => undefined} />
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
})
