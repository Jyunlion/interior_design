import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { Case, PeerCase, Quote } from '../../api/types.ts'
import PeerView from './PeerView.tsx'

const caseData = {
  id: 7,
  name: '林宅',
  clientName: '林小姐',
  clientPhone: '0912000111',
  address: '台北市',
  areaPing: 30,
  notes: '',
  siteRules: '',
  startOn: '',
  finishOn: '',
  summary: { contractTotal: 1000000, paidTotal: 300000 },
} as unknown as Case

const quote = {
  id: 1,
  version: 2,
  status: 'confirmed',
  discount: 0,
  total: 1000000,
  items: [
    { trade: '水電', name: '全室配線', unit: '式', quantityMilli: 1000, unitPrice: 400000, unitCost: 300000, brandModel: '', note: '', amount: 400000 },
    { trade: '木作', name: '系統櫃', unit: '式', quantityMilli: 1000, unitPrice: 600000, brandModel: '', note: '', amount: 600000 },
  ],
} as unknown as Quote

const peer: PeerCase = {
  case: caseData,
  quotes: [quote],
  changeOrders: [],
  payments: [],
  designFees: [],
  siteLogs: [{ id: 3, caseId: 7, logDate: '2026-12-05', summary: '水電配管完成', concealedWork: true, photoIds: [9], createdAt: '' }],
  selections: [],
  expenses: [
    { id: 4, caseId: 7, advanceId: null, createdAt: '', spentOn: '2026-12-02', payee: '冠軍建材', trade: '泥作', amount: 380000, note: '', paid: true, paidOn: '', photoIds: [11], reimbursable: false, expectedPayOn: '', invoiceNo: '' },
  ],
  punchItems: [],
  schedule: [],
  documents: [],
  meetings: [],
}

describe('PeerView', () => {
  it('shows costs, money and photos read-only without any edit control', () => {
    render(<PeerView token="peer-token" peer={peer} />)

    expect(screen.getByText(/唯讀檢視/)).toBeInTheDocument()
    expect(screen.getByText('林小姐・0912000111')).toBeInTheDocument()
    expect(screen.queryByText(/實際毛利/)).toBeNull()
    fireEvent.click(screen.getByText('報價單（1）'))
    expect(screen.getByText(/^報價成本/)).toHaveTextContent('報價成本 NT$ 300,000・報價毛利 最多 NT$ 700,000（1 項沒填成本）')
    expect(screen.getByRole('img', { name: '冠軍建材 收據' })).toHaveAttribute('src', '/api/share/peer-token/photos/11?size=thumb')
    expect(screen.getByRole('img', { name: '2026-12-05 施工照片' })).toBeInTheDocument()
    expect(screen.queryByText('工程請款（0）')).not.toBeInTheDocument()
    expect(screen.queryAllByRole('button')).toHaveLength(0)
    expect(screen.queryAllByRole('textbox')).toHaveLength(0)
  })

  it('takes tax, discount and credit off the quote margin, and shows the actual margin once accepted', () => {
    const costed = { ...quote, discount: 20000, designCredit: 50000, tax: 46500, total: 976500, items: quote.items.map((item) => ({ ...item, unitCost: 350000 })) } as Quote
    render(<PeerView token="peer-token" peer={{ ...peer, case: { ...caseData, acceptedAt: '2026-12-20T00:00:00Z' }, quotes: [costed] }} />)
    expect(screen.getByText('實際毛利（62%）')).toBeInTheDocument()
    expect(screen.getByText(/^報價成本/)).toHaveTextContent(/^報價成本 NT\$ 700,000・報價毛利 NT\$ 230,000$/)
  })

  it('takes off what is not recorded yet and gives no percentage', () => {
    render(<PeerView token="peer-token" peer={{ ...peer, case: { ...caseData, acceptedAt: '2026-12-20T00:00:00Z' }, finishedMargin: { cost: 700000, costsIncomplete: true } }} />)
    expect(screen.queryByText(/實際毛利/)).toBeNull()
    expect(screen.getByText('毛利（支出還沒記齊）').parentElement).toHaveTextContent('約 NT$ 300,000')
  })

  it('says what the latest drawing version changed, but not the first version note', () => {
    const drawing = { id: 9, caseId: 7, groupId: 1, title: '配電圖', category: 'drawing', version: 2, contentType: 'application/pdf', size: 1, note: '位置：廚房插座右移', clientVisible: false, createdAt: '2026-12-05T02:00:00Z', latest: true } as const
    const first = { ...drawing, id: 10, groupId: 2, title: '平面圖', version: 1, note: '內部備註' }
    const old = { ...drawing, id: 8, version: 1, note: '初版', latest: false }
    render(<PeerView token="peer-token" peer={{ ...peer, documents: [old, drawing, first] }} />)
    expect(screen.getByText('這版改了：位置：廚房插座右移')).toBeInTheDocument()
    expect(screen.queryByText(/內部備註|初版/)).toBeNull()
  })

  it('shows each drawing as a picture that opens it', () => {
    const drawing = { id: 9, caseId: 7, groupId: 1, title: '客廳立面', category: 'drawing', version: 1, contentType: 'image/png', size: 1, note: '', clientVisible: false, createdAt: '2026-12-05T02:00:00Z', latest: true } as const
    const documents = [drawing, { ...drawing, id: 10, groupId: 2, title: '合約', contentType: 'application/pdf' }]
    const { container } = render(<PeerView token="peer-token" peer={{ ...peer, documents }} />, { wrapper: MemoryRouter })
    expect(container.querySelector('img.own-drawing__preview')).toHaveAttribute('src', expect.stringContaining('/api/share/peer-token/documents/9'))
    expect(screen.getByRole('button', { name: '客廳立面' })).toBeInTheDocument()
    expect(screen.getByText('PDF')).toHaveClass('own-drawing__preview--file')
  })

  it.each([
    [1000000, 300000, ['100%', '30%', '38%']],
    [190000, 95000, ['50%', '25%', '100%']],
    [0, 0, ['0%', '0%', '100%']],
  ])('draws contract %d, received %d and spent on one scale', (contractTotal, paidTotal, widths) => {
    const { container } = render(<PeerView token="peer-token" peer={{ ...peer, case: { ...caseData, summary: { ...caseData.summary, contractTotal, paidTotal } } }} />)
    expect([...container.querySelectorAll<HTMLElement>('.peer-tape__lane')].map((lane) => lane.style.width)).toEqual(widths)
    expect(screen.getByText('合約金額').closest('dl')).toHaveTextContent('支出NT$ 380,000')
  })

  it('draws no tape while there is no money yet', () => {
    const { container } = render(<PeerView token="peer-token" peer={{ ...peer, expenses: [], case: { ...caseData, summary: { ...caseData.summary, contractTotal: 0, paidTotal: 0 } } }} />)
    expect(container.querySelector('.peer-tape__lanes')).toBeNull()
  })
})
