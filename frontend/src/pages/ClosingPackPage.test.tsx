import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ShareClosing, ShareView } from '../api/types.ts'
import ClosingPackPage from './ClosingPackPage.tsx'

const line = { name: '第一期', amount: 300000, status: 'paid' as const, paidOn: '2026-12-01', receiptNo: 'AB-1' }
const section = { lines: [line, { name: '尾款', amount: 100000, status: 'pending' as const }], total: 400000, paid: 300000, remaining: 100000 }
const empty = { lines: [], total: 0, paid: 0, remaining: 0 }

const warranty = {
  status: 'active' as const,
  startsOn: '2026-12-10',
  endsOn: '2027-12-10',
  daysLeft: 355,
  months: 12,
  items: [{ status: 'active' as const, startsOn: '2026-12-10', endsOn: '2028-12-10', daysLeft: 720, trade: '水電', months: 24, note: '' }],
}

const view = {
  kind: 'progress',
  case: { name: '林宅', address: '台中市西區民生路 10 號', clientName: '林小姐' },
  studio: { name: '林設計', phone: '0225550000' },
  progress: {
    acceptedAt: '2026-12-10T02:00:00Z',
    acceptedBy: '林小姐',
    warranty,
    careGuides: [{ trade: '水電', tips: ['定期清理排水孔'] }],
    documents: [{ id: 9, groupId: 1, title: '平面圖', category: 'drawing', version: 2, createdAt: '2026-12-05T02:00:00Z' }],
    money: { contractReady: true, construction: section, retentionHeld: 0, designFees: empty, advances: empty, paidTotal: 300000, remainingTotal: 100000 },
  },
} as unknown as ShareView

const closing: ShareClosing = {
  handover: { signedAt: '2026-12-12T02:00:00Z', signedBy: '林小姐', items: [{ name: '大門鑰匙', quantity: 3, note: '含磁扣', receivedAt: '2026-12-12T01:00:00Z' }] },
  settlement: null,
}

function show(shared: ShareView, extra: ShareClosing) {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      const body = String(input).endsWith('/closing') ? extra : shared
      return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    }),
  )
  renderPage()
}

function renderPage() {
  render(
    <MemoryRouter initialEntries={['/s/abc/closing']}>
      <Routes>
        <Route path="/s/:token/closing" element={<ClosingPackPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('ClosingPackPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('gathers acceptance, warranty, care notes, handover, documents and payments', async () => {
    show(view, closing)
    expect(await screen.findByRole('heading', { level: 1, name: '林宅' })).toBeInTheDocument()
    expect(screen.getByText(/驗收日期 2026\/12\/10・林小姐 簽收驗收/)).toBeInTheDocument()
    expect(screen.getByText('到期日 2028/12/10')).toBeInTheDocument()
    expect(screen.getByText('水電 24 個月')).toBeInTheDocument()
    const care = screen.getByText('定期清理排水孔').closest('details')
    expect(care).not.toHaveAttribute('open')
    window.dispatchEvent(new Event('beforeprint'))
    expect(care).toHaveAttribute('open')
    expect(screen.getByText(/林小姐 於 2026\/12\/12 簽收交屋/)).toBeInTheDocument()
    expect(screen.getByText('大門鑰匙 ×3')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '平面圖' })).toHaveAttribute('href', '/api/share/abc/documents/9')
    expect(screen.getByText('合約總額（含變更單）')).toBeInTheDocument()
    expect(screen.getByText(/2026\/12\/01 已收款・收據 AB-1/)).toBeInTheDocument()
    expect(screen.getByText(/尚未收款/)).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: '完工結算單' })).toBeNull()
  })

  it('opens when the client tries again after opening too many times, and says when the link has none', async () => {
    const message = '短時間內開啟太多次，請等一分鐘再試'
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify({ error: 'too_many_requests', message }), { status: 429 }))))
    renderPage()
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify({ ...view, kind: 'quote' }), { status: 200 }))))
    fireEvent.click(screen.getByRole('button', { name: '再試一次' }))
    expect(await screen.findByText('這個連結沒有結案資料')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '再試一次' })).toBeNull()
  })

  it('leads back to the progress page while the case has no closing pack yet', async () => {
    vi.stubGlobal('fetch', vi.fn((url: string) => Promise.resolve(url.endsWith('/closing') ? new Response(JSON.stringify({ error: 'not_found', message: '驗收後才有結案資料' }), { status: 404 }) : new Response(JSON.stringify(view), { status: 200 }))))
    renderPage()
    expect(await screen.findByRole('heading', { name: '還沒有結案資料' })).toBeInTheDocument()
    expect(screen.getByText('驗收後才有結案資料')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '回進度頁' })).toHaveAttribute('href', expect.stringMatching(/^\/s\/[^/]+$/))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('says how much of a partly paid installment has arrived', async () => {
    const progress = view.progress as NonNullable<ShareView['progress']>
    const partly = { ...section, lines: [line, { name: '尾款', amount: 100000, status: 'partial' as const, paidAmount: 34000 }], paid: 334000, remaining: 66000 }
    show({ ...view, progress: { ...progress, money: { ...progress.money, construction: partly, paidTotal: 334000, remainingTotal: 66000 } } }, closing)
    expect(await screen.findByText(/已收 NT\$.34,000，還差 NT\$.66,000/)).toBeInTheDocument()
    expect(screen.queryByText(/尚未收款/)).toBeNull()
  })

  it('prints through window.print', async () => {
    const print = vi.fn()
    vi.stubGlobal('print', print)
    show(view, closing)
    const button = await screen.findByRole('button', { name: '列印或存成 PDF' })
    button.click()
    expect(print).toHaveBeenCalledTimes(1)
  })

  it('leaves out empty handover, drawings and care sections instead of telling the client there is nothing', async () => {
    const bare = { ...view, progress: { ...view.progress, careGuides: [], documents: [] } } as ShareView
    show(bare, { handover: null, settlement: null })
    expect(await screen.findByRole('heading', { name: '保固卡' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '付款紀錄' })).toBeInTheDocument()
    for (const name of ['交屋點交', '最終圖面與合約', '保養須知']) {
      expect(screen.queryByRole('heading', { name })).toBeNull()
    }
    expect(screen.queryByText(/尚無|沒有可下載|沒有對應/)).toBeNull()
  })

  it('says what the final drawing version changed without the earlier approval', async () => {
    const drawing = { ...view.progress?.documents[0], note: '位置：廚房插座右移', previousApproval: { version: 1, confirmedAt: '2026-12-01T02:00:00Z', confirmedBy: '林小姐' } }
    show({ ...view, progress: { ...view.progress, documents: [drawing] } } as ShareView, closing)
    expect(await screen.findByText('這版改了：位置：廚房插座右移')).toBeInTheDocument()
    expect(screen.queryByText(/上次確認的是/)).toBeNull()
  })

  it('states the retention that is not collected yet next to what was paid', async () => {
    const money = view.progress?.money
    const held = { name: '保固金', amount: 25000, status: 'pending', retention: true, retentionDueOn: '2027-12-10' }
    const lines = [...(money?.construction.lines ?? []), held]
    show({ ...view, progress: { ...view.progress, money: { ...money, retentionHeld: 25000, construction: { ...money?.construction, lines } } } } as ShareView, closing)
    expect((await screen.findByText('保留款，日後再付')).closest('div')).toHaveTextContent('保留款，日後再付2027/12/10 起NT$ 25,000')
  })
})
