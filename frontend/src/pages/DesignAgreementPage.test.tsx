import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DesignAgreement, DesignAgreementInput } from '../api/types.ts'
import DesignAgreementPage from './DesignAgreementPage.tsx'

const draft: DesignAgreement = {
  id: 5, caseId: 1, version: 1, latestId: 5, status: 'draft', feeMode: 'area', areaMilli: 28500, unitPrice: 0, lumpSum: 0, taxRate: 0,
  deliverables: [{ name: '施工圖', count: 1, unit: '套' }], includedRevisions: 2, extraRevisionFee: 0, expectedDays: 30, terms: '範例條款', validUntil: '', expired: false, creditMode: 'none', creditPercent: 0, creditAmount: 0, credit: 0,
  installments: [{ name: '設計簽約', percent: 30, amount: 0 }, { name: '施工圖交付', percent: 70, amount: 0 }],
  fee: 0, tax: 0, total: 0, billedBefore: 0, createdAt: '2026-12-20T01:00:00Z', updatedAt: '2026-12-20T01:00:00Z', sentAt: null, confirmedAt: null, confirmedBy: '', superseded: false,
}

type Call = { method: string; url: string; body?: DesignAgreementInput }

const calls: Call[] = []

function serve(agreement: DesignAgreement, versions: DesignAgreement[] = []) {
  vi.stubGlobal('fetch', vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    calls.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined })
    if (method === 'DELETE') {
      return new Response(null, { status: 204 })
    }
    const sent = { ...agreement, status: 'sent', sentAt: '2026-12-22T01:00:00Z', shareToken: 'tok' }
    const answers: [boolean, unknown][] = [
      [url.endsWith('/send'), sent],
      [url.endsWith('/withdraw'), { ...agreement, status: 'draft', sentAt: null, shareToken: undefined }],
      [url.endsWith('/cases/1/design-agreements'), versions],
      [url.endsWith('/valid-until'), { ...agreement, validUntil: '2027-01-21', expired: false }],
      [url.includes('/design-agreements/'), agreement],
      [url.endsWith('/cases/1'), { id: 1, name: '王宅', clientName: '林小姐' }],
      [url.endsWith('/studio'), { name: '木與光設計', phone: '0912345678', bankAccount: '123' }],
    ]
    return new Response(JSON.stringify(answers.find(([matches]) => matches)?.[1] ?? []), { status: 200 })
  }))
}

function renderPage() {
  render(
    <MemoryRouter initialEntries={['/design-agreements/5']}>
      <Routes>
        <Route path="/design-agreements/:agreementId" element={<DesignAgreementPage />} />
        <Route path="/cases/:caseId" element={<p>案件頁</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

const sends = () => calls.filter((call) => call.url.endsWith('/send'))
const updates = () => calls.filter((call) => call.method === 'PUT')

describe('DesignAgreementPage', () => {
  beforeEach(() => {
    calls.length = 0
  })
  afterEach(() => vi.unstubAllGlobals())

  it('shows live amounts, saves before sending and then shows the link', async () => {
    serve(draft)
    renderPage()
    const send = await screen.findByRole('button', { name: '傳給業主' })
    expect(send).toHaveClass('button--secondary')
    fireEvent.click(send)
    expect(screen.getByLabelText('每坪單價')).toHaveAccessibleDescription('請填每坪單價（整數）')
    fireEvent.change(screen.getByLabelText('每坪單價'), { target: { value: '3500' } })
    expect(screen.getByText('NT$ 29,925')).toBeInTheDocument()
    expect(send).toHaveClass('button--primary')
    fireEvent.click(screen.getByRole('button', { name: '傳給業主' }))
    expect(await screen.findByRole('region', { name: '業主連結' })).toBeInTheDocument()
    expect(updates()).toHaveLength(1)
    expect(updates()[0].body).toMatchObject({ unitPrice: 3500, installments: [{ name: '設計簽約', percent: 30 }, { name: '施工圖交付', percent: 70 }] })
    expect(sends()).toHaveLength(1)
  })

  it('stops when the installments do not add up to 100 percent', async () => {
    serve({ ...draft, unitPrice: 3500 })
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: '刪除第 2 期施工圖交付' }))
    expect(screen.getByText('合計 30%，還差 70%')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '傳給業主' }))
    expect(screen.getByText('各期加起來要 100%，現在是 30%')).toBeInTheDocument()
    expect(sends()).toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: '加一期' }))
    expect(screen.getByLabelText('第 2 期比例 %')).toHaveValue('70')
  })

  it('names the manual design fees that stay beside the agreement', async () => {
    serve({ ...draft, manualFees: [{ name: '丈量費', amount: 3000 }] })
    renderPage()
    expect(await screen.findByText(/帳務已有手動加的：丈量費 NT\$ 3,000/)).toBeInTheDocument()
  })

  it('saves an optional valid-until date with the draft', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-22T02:00:00Z') })
    try {
      serve({ ...draft, unitPrice: 3500, validUntil: '2026-12-20' })
      renderPage()
      fireEvent.click(await screen.findByRole('button', { name: '傳給業主' }))
      expect(screen.getByLabelText('有效至（可不填）')).toHaveAccessibleDescription('這個日期已經過了，請改日期或清除')
      expect(sends()).toHaveLength(0)
      fireEvent.click(screen.getByRole('button', { name: '清除' }))
      fireEvent.click(screen.getByRole('button', { name: '設為 30 天' }))
      fireEvent.click(screen.getByRole('button', { name: '傳給業主' }))
      await waitFor(() => expect(sends()).toHaveLength(1))
      expect(updates().at(-1)?.body).toMatchObject({ validUntil: '2027-01-21' })
    } finally {
      vi.useRealTimers()
    }
  })

  it('extends an expired agreement and reminds with a message that says so', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-22T02:00:00Z') })
    try {
      serve({ ...draft, status: 'sent', total: 50000, sentAt: '2026-12-10T01:00:00Z', shareToken: 'tok', validUntil: '2026-12-20', expired: true })
      renderPage()
      const box = await screen.findByRole('region', { name: '委託單有效期限' })
      expect(box).toHaveTextContent('委託單有效至 2026/12/20已過期')
      expect(decodeURIComponent((await within(box).findByRole('link', { name: 'LINE 提醒業主' })).getAttribute('href') ?? '')).toContain('已經過期了')
      fireEvent.click(within(box).getByRole('button', { name: '延長 30 天' }))
      expect(await within(box).findByText('委託單有效至 2027/01/21')).toBeInTheDocument()
      expect(updates()).toMatchObject([{ url: '/api/design-agreements/5/valid-until', body: { validUntil: '2027-01-21' } }])
    } finally {
      vi.useRealTimers()
    }
  })

  const sent: DesignAgreement = { ...draft, id: 4, status: 'sent', total: 50000, sentAt: '2026-12-21T01:00:00Z', shareToken: 'old' }

  it('takes a sent agreement back to a draft after asking', async () => {
    serve({ ...sent, id: 5 })
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: '收回來改' }))
    expect(screen.getByRole('alertdialog', { name: '收回委託單來改' })).toHaveTextContent('業主手上的連結會失效')
    fireEvent.click(screen.getByRole('button', { name: '確定收回' }))
    expect(await screen.findByRole('button', { name: '傳給業主' })).toBeInTheDocument()
    expect(calls.filter((call) => call.method === 'POST').map((call) => call.url)).toEqual(['/api/design-agreements/5/withdraw'])
  })

  it('warns that the old version is still signable while drafting and stops it in one tap', async () => {
    const second = { ...draft, version: 2 }
    serve(second, [second, sent])
    renderPage()
    expect(await screen.findByText('業主現在仍能簽第 1 版，新版還沒傳。')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '停用第 1 版' }))
    expect(await screen.findByText(/第 1 版已停用/)).toBeInTheDocument()
    expect(calls.filter((call) => call.method === 'POST').map((call) => call.url)).toEqual(['/api/design-agreements/4/stop'])
  })

  it('does not warn when the older version is signed or already stopped', async () => {
    const second = { ...draft, version: 2 }
    serve(second, [second, { ...sent, shareToken: undefined }, { ...sent, id: 3, status: 'confirmed', confirmedAt: '2026-12-21T02:00:00Z' }])
    renderPage()
    expect(await screen.findByText(/業主簽過的舊版不會變/)).toBeInTheDocument()
    expect(screen.queryByText(/業主現在仍能簽/)).toBeNull()
  })

  it('says the older version stays closed before a newer one is deleted', async () => {
    const second = { ...sent, id: 5, version: 2, shareToken: 'new' }
    serve(second, [second, { ...sent, superseded: true }])
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: '刪除這一版' }))
    expect(await screen.findByText('第 1 版不會自動重新開放簽名；要請業主改簽第 1 版，刪除後打開它按「重新傳給業主」。')).toBeInTheDocument()
  })

  it('says a signed older version keeps applying before the newer one is deleted', async () => {
    const second = { ...sent, id: 5, version: 2, shareToken: 'new' }
    serve(second, [second, { ...sent, superseded: true, status: 'confirmed' }])
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: '刪除這一版' }))
    expect(await screen.findByText('業主簽過的第 1 版不變，繼續有效。')).toBeInTheDocument()
  })

  it('reopens a closed version with a new link only when the designer resends it', async () => {
    serve({ ...sent, id: 5, shareToken: undefined })
    renderPage()
    expect(await screen.findByText('這一版的連結已停用，業主現在不能簽。')).toBeInTheDocument()
    expect(sends()).toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: '重新傳給業主' }))
    expect(await screen.findByRole('region', { name: '業主連結' })).toBeInTheDocument()
    expect(sends()).toHaveLength(1)
  })

  it('asks to fill in the blank left in the sample terms before sending', async () => {
    serve({ ...draft, unitPrice: 3500, terms: '5. 如果中途停止委託，已完成的部分怎麼計費、圖面怎麼交付：＿＿＿＿' })
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: '傳給業主' }))
    expect(screen.getByLabelText(/備註與條款/)).toHaveAccessibleDescription(/還有「＿＿＿＿」沒填/)
    expect(sends()).toHaveLength(0)
    fireEvent.change(screen.getByLabelText(/備註與條款/), { target: { value: '5. 已完成的部分依交付項目計費' } })
    fireEvent.click(screen.getByRole('button', { name: '傳給業主' }))
    await waitFor(() => expect(sends()).toHaveLength(1))
  })

  it('deletes a draft without saving it again', async () => {
    serve(draft)
    renderPage()
    fireEvent.change(await screen.findByLabelText('每坪單價'), { target: { value: '4000' } })
    fireEvent.click(screen.getByRole('button', { name: '刪除這一版' }))
    fireEvent.click(screen.getByRole('button', { name: '確定刪除' }))
    expect(await screen.findByText('案件頁')).toBeInTheDocument()
    await waitFor(() => expect(calls.some((call) => call.method === 'DELETE')).toBe(true))
    expect(updates()).toHaveLength(0)
  })

  it('locks a signed version and leads to billing', async () => {
    serve({ ...draft, status: 'confirmed', total: 50000, billedBefore: 60000, sentAt: '2026-12-21T01:00:00Z', confirmedAt: '2026-12-22T01:00:00Z', confirmedBy: '林小姐' })
    renderPage()
    expect(await screen.findByRole('link', { name: '去帳務請款' })).toHaveAttribute('href', '/cases/1?tab=payments')
    expect(screen.getByRole('img', { name: '林小姐 的簽名' })).toBeInTheDocument()
    expect(screen.getByText(/比這一版多 NT\$ 10,000/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '傳給業主' })).toBeNull()
    expect(screen.queryByRole('button', { name: '刪除這一版' })).toBeNull()
  })
})
