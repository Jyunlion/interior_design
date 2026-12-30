import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ShareView, Studio } from '../../api/types.ts'
import ProgressView from './ProgressView.tsx'
import { renderInRouter as render } from '../../test/router.tsx'
import WarrantyCard from './WarrantyCard.tsx'

const studio: Studio = {
  name: '木與光設計',
  phone: '0912-345-678',
  lineId: 'wood.light',
  taxId: '',
  address: '',
  bankName: '',
  bankAccount: '',
  accountName: '',
  targetMarginPercent: 0,
}

const active = {
  startsOn: '2026-12-01',
  endsOn: '2027-12-01',
  daysLeft: 355,
  status: 'active' as const,
  months: 12,
  items: [],
}

describe('WarrantyCard', () => {
  it('labels the end date and asks the client to report issues once within 30 days', () => {
    const expiring = { ...active, endsOn: '2026-12-30', daysLeft: 11, status: 'expiring' as const }
    const { rerender } = render(<WarrantyCard warranty={expiring} trades={[]} canRepair onReport={vi.fn()} />)
    expect(screen.getByText('保固到期日')).toBeInTheDocument()
    expect(screen.getByText('2026/12/30')).toBeInTheDocument()
    expect(screen.getByText(/保固剩 11 天到期，請趁這段時間檢查家裡/)).toBeInTheDocument()
    rerender(<WarrantyCard warranty={active} trades={[]} canRepair onReport={vi.fn()} />)
    expect(screen.queryByText(/保固剩/)).not.toBeInTheDocument()
  })

  it('shows the warranty period, covered trades and how to reach the studio', () => {
    const onReport = vi.fn()
    render(<WarrantyCard warranty={active} trades={['木作', '水電', '木作', ' ']} studio={studio} canRepair onReport={onReport} />)

    expect(screen.getByRole('heading', { name: '保固卡' })).toBeInTheDocument()
    expect(screen.getByText('保固中')).toBeInTheDocument()
    expect(screen.getByText('還有 355 天')).toBeInTheDocument()
    expect(screen.getByText('2026/12/01')).toBeInTheDocument()
    expect(screen.getByText('2027/12/01')).toBeInTheDocument()
    expect(screen.getByText('12 個月')).toBeInTheDocument()
    expect(screen.getByText('木作、水電')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '撥打 0912-345-678' })).toHaveAttribute('href', 'tel:0912345678')
    expect(screen.getByText('LINE ID wood.light')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '我要報修' }))
    expect(onReport).toHaveBeenCalledOnce()
  })

  it('lists each trade warranty with its own end date and the rest of the work last', () => {
    const itemized = {
      ...active,
      startsOn: '2025-06-01',
      endsOn: '2026-06-01',
      daysLeft: -193,
      status: 'expired' as const,
      items: [
        { trade: '防水', months: 60, note: '浴室、陽台', startsOn: '2025-06-01', endsOn: '2030-06-01', daysLeft: 1268, status: 'active' as const },
        { trade: '油漆', months: 12, note: '', startsOn: '2025-06-01', endsOn: '2026-06-01', daysLeft: -193, status: 'expired' as const },
      ],
    }
    render(<WarrantyCard warranty={itemized} trades={['木作']} canRepair onReport={() => {}} />)

    expect(screen.getByText('保固中')).toBeInTheDocument()
    const lines = screen.getAllByRole('listitem')
    expect(lines.map((line) => line.textContent)).toEqual([
      '防水 60 個月還有 1268 天到期日 2030/06/01・浴室、陽台',
      '油漆 12 個月已到期到期日 2026/06/01',
      '其他工程 12 個月已到期到期日 2026/06/01',
    ])
    expect(screen.queryByText(/本案施作工種/)).not.toBeInTheDocument()
    expect(screen.getByText(/拍照報修即可/)).toBeInTheDocument()
  })

  it('flags a warranty that is about to end', () => {
    render(<WarrantyCard warranty={{ ...active, daysLeft: 0, status: 'expiring' }} trades={[]} canRepair onReport={() => {}} />)
    expect(screen.getByText('即將到期')).toBeInTheDocument()
    expect(screen.getByText('今天是保固最後一天')).toBeInTheDocument()
    expect(screen.queryByText(/本案施作工種/)).not.toBeInTheDocument()
  })

  it('says an expired warranty has ended but repairs can still be reported', () => {
    render(<WarrantyCard warranty={{ ...active, daysLeft: -10, status: 'expired' }} trades={[]} canRepair onReport={() => {}} />)
    expect(screen.getByText('已過保固')).toBeInTheDocument()
    expect(screen.getByText('已於 2027/12/01 到期')).toBeInTheDocument()
    expect(screen.getByText('已過保固期仍可報修，設計師會與您聯絡確認處理方式與費用。')).toBeInTheDocument()
  })

  it('hides the repair button when repairs cannot be reported', () => {
    render(<WarrantyCard warranty={active} trades={[]} canRepair={false} onReport={() => {}} />)
    expect(screen.queryByRole('button', { name: '我要報修' })).not.toBeInTheDocument()
  })
})

describe('ProgressView warranty card', () => {
  const progress: NonNullable<ShareView['progress']> = {
    siteLogs: [],
    changeOrders: [],
    payments: [],
    money: { contractReady: false, construction: { lines: [], total: 0, paid: 0, remaining: 0 }, retentionHeld: 0, designFees: { lines: [], total: 0, paid: 0, remaining: 0 }, advances: { lines: [], total: 0, paid: 0, remaining: 0 }, paidTotal: 0, remainingTotal: 0 },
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
    },
    upcoming: [],
    schedule: [{ trade: '泥作', startsOn: '2026-10-01', endsOn: '2026-10-05' }],
    selections: [],
    finishChanges: [],
    canRepair: true,
    documents: [],
    designFees: [],
    repairs: [],
    canRequest: false,
    requests: [],
    todos: [],
    warranty: active,
  }

  it('puts the client name of the case on one line of the repair form', () => {
    localStorage.clear()
    render(<ProgressView masthead={{ caseName: '林宅', address: '', period: '' }} token="abc" progress={progress} studio={studio} clientName="林先生" onUpdated={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: '我要報修' }))
    expect(screen.queryByLabelText('您的姓名')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '不是我，改名' }))
    expect(screen.getByLabelText('您的姓名')).toHaveValue('林先生')
  })

  it('opens the repair form from the warranty card', () => {
    render(<ProgressView masthead={{ caseName: '林宅', address: '', period: '' }} token="abc" progress={progress} studio={studio} onUpdated={() => {}} />)
    expect(screen.getByText('本案施作工種：').parentElement).toHaveTextContent('泥作')
    expect(screen.queryByRole('heading', { name: '保固報修' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '我要報修' }))
    expect(screen.getByRole('heading', { name: '保固報修' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '送出報修' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    expect(screen.queryByRole('button', { name: '送出報修' })).not.toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: '我要報修' })).toHaveLength(1)
  })

  it('shows no warranty card or care guide before acceptance', () => {
    const careGuides = [{ trade: '泥作/磁磚', tips: ['磁磚縫發黑可用軟毛刷刷洗。'] }]
    render(<ProgressView masthead={{ caseName: '林宅', address: '', period: '' }} token="abc" progress={{ ...progress, careGuides, warranty: null, canRepair: false }} onUpdated={() => {}} />)
    expect(screen.queryByRole('heading', { name: '保固卡' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: '保養與使用須知' })).not.toBeInTheDocument()
  })

  it('shows the care guide after acceptance', () => {
    const careGuides = [{ trade: '泥作/磁磚', tips: ['磁磚縫發黑可用軟毛刷刷洗。'] }]
    render(<ProgressView masthead={{ caseName: '林宅', address: '', period: '' }} token="abc" progress={{ ...progress, careGuides }} studio={studio} onUpdated={() => {}} />)
    expect(screen.getByRole('heading', { name: '保養與使用須知' })).toBeInTheDocument()
    expect(screen.getByText('泥作/磁磚')).toBeInTheDocument()
  })
})
