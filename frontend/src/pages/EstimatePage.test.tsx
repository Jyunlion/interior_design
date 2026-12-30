import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Estimate, EstimateInput, EstimateSuggestion } from '../api/types.ts'
import { clientEstimate } from '../lib/estimates.ts'
import EstimatePage from './EstimatePage.tsx'

const input: EstimateInput = {
  areaMilli: 28500,
  houseType: 'resale',
  level: 'standard',
  taxRate: 0,
  lines: [
    { name: '水電', included: true, low: 310000, high: 400000, basis: 'cases', cases: 3 },
    { name: '木作', included: true, low: 0, high: 0, basis: '', cases: 2 },
    { name: '冷氣', included: false, low: 0, high: 0, basis: '', cases: 0 },
  ],
  raises: '更換建材',
  lowers: '保留地板',
}

const estimateOf = (over: Partial<Estimate>, content = input): Estimate => {
  const { subtotal, tax, total } = clientEstimate(content)
  return { ...content, id: 3, caseId: 7, version: 1, status: 'draft', subtotal, tax, total, createdAt: '2026-12-10T02:00:00Z', updatedAt: '2026-12-10T02:00:00Z', sentAt: null, givenAt: null, superseded: false, latestId: 3, ...over }
}

const suggestionOf = (low: number, high: number): EstimateSuggestion => ({
  source: { cases: 3, sameHouseType: true, missingArea: 1, needed: 3, from: '2026-01-05', to: '2026-10-20' },
  lines: [{ name: '水電', included: true, low, high, basis: 'cases', cases: 3 }],
  raises: input.raises,
  lowers: input.lowers,
})

type Call = { method: string; path: string; body?: EstimateInput }

function stubServer(estimates: Estimate[], budget = 600000) {
  const calls: Call[] = []
  let current = estimates
  const answer = (method: string, path: string, body?: EstimateInput): unknown => {
    if (path.includes('/estimate-suggestion')) {
      return path.includes('level=premium') ? suggestionOf(340000, 460000) : suggestionOf(310000, 400000)
    }
    if (path === '/api/estimates/3' && method === 'PUT' && body) {
      current = [estimateOf({}, body)]
      return current[0]
    }
    if (path === '/api/estimates/3/send') {
      current = [{ ...current[0], status: 'sent', sentAt: '2026-12-11T02:00:00Z', shareToken: 'tok3' }]
      return current[0]
    }
    if (path === '/api/share-links/tok3/sent') {
      current = [{ ...current[0], givenAt: '2026-12-11T02:05:00Z' }]
      return {}
    }
    if (path === '/api/cases/7/estimates') {
      if (method === 'POST') {
        current = [estimateOf({})]
        return current[0]
      }
      return { budget, budgetText: '', estimates: current }
    }
    if (path === '/api/studio') {
      return { name: '林設計', phone: '02-1234', contactName: '', lineId: '' }
    }
    return path.endsWith('/link-states') ? [] : { id: 7, name: '林宅', clientName: '林小姐' }
  }
  vi.stubGlobal(
    'fetch',
    vi.fn((url: RequestInfo | URL, init?: RequestInit) => {
      const call: Call = { method: init?.method ?? 'GET', path: String(url), body: init?.body ? JSON.parse(String(init.body)) : undefined }
      calls.push(call)
      return Promise.resolve(new Response(JSON.stringify(answer(call.method, call.path, call.body)), { headers: { 'Content-Type': 'application/json' } }))
    }),
  )
  return calls
}

function renderPage(state?: object) {
  render(
    <MemoryRouter initialEntries={[{ pathname: '/cases/7/estimate', state }]}>
      <Routes>
        <Route path="/cases/:caseId/estimate" element={<EstimatePage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('EstimatePage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('starts only when asked, or straight away when the designer came for it', async () => {
    const calls = stubServer([])
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: '開始抓概算' }))
    expect(await screen.findByLabelText('水電最低金額')).toHaveValue('310,000')
    expect(calls.filter((call) => call.method === 'POST')).toHaveLength(1)
  })

  it('creates the first draft after the case was made for an estimate', async () => {
    stubServer([])
    renderPage({ startEstimate: true })
    expect(await screen.findByLabelText('水電最低金額')).toBeInTheDocument()
  })

  it('follows the level for suggested numbers and keeps the ones the designer typed', async () => {
    stubServer([estimateOf({})])
    renderPage()
    const low = await screen.findByLabelText('水電最低金額')
    expect(screen.getByText('依 3 個舊案')).toBeInTheDocument()
    expect(screen.getByText('只有 2 個舊案，請自己填')).toBeInTheDocument()
    expect(await screen.findByText(/建議金額來自你簽過的報價：3 個中古屋舊案，簽約時間 2026\/01 到 2026\/10/)).toHaveTextContent('另有 1 個簽過的案件沒填坪數')
    fireEvent.click(screen.getByRole('button', { name: '講究' }))
    await waitFor(() => expect(low).toHaveValue('340,000'))

    fireEvent.change(low, { target: { value: '350000' } })
    fireEvent.blur(low)
    expect(low).toHaveValue('350,000')
    fireEvent.click(screen.getByRole('button', { name: '中等' }))
    expect(await screen.findByRole('button', { name: '改回舊案的 310,000～400,000' })).toBeInTheDocument()
    expect(low).toHaveValue('350,000')
    expect(screen.getByText(/自己填的金額不會跟著/)).toBeInTheDocument()
  })

  it('asks for size, condition and grade first, then lists the trades with their amounts', async () => {
    const unpriced = { ...input, areaMilli: 0, houseType: '' as const, lines: [{ name: '水電', included: true, low: 0, high: 0, basis: '' as const, cases: 3 }] }
    stubServer([estimateOf({}, unpriced)])
    renderPage()
    const send = await screen.findByRole('button', { name: '傳給業主' })
    expect(send).toHaveClass('button--secondary')
    expect(document.querySelector('.estimate-bar')).toBeNull()
    expect(screen.queryByRole('region', { name: /包含的項目/ })).toBeNull()
    fireEvent.change(screen.getByLabelText('坪數'), { target: { value: '28.5' } })
    expect(screen.queryByRole('region', { name: /包含的項目/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '中古屋' }))
    expect(screen.getByRole('region', { name: /^包含的項目/ })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByLabelText('水電最低金額')).toHaveValue('310,000'))
    expect(send).toHaveClass('button--primary')
    expect(document.querySelector('.estimate-bar')).toHaveTextContent('310,000～400,000')
  })

  it('keeps the trades in sight while a filled estimate gets another size', async () => {
    stubServer([estimateOf({})])
    renderPage()
    fireEvent.change(await screen.findByLabelText('坪數'), { target: { value: '' } })
    expect(screen.getByRole('region', { name: /^包含的項目/ })).toBeInTheDocument()
  })

  it('understands 萬 and never saves an unreadable amount as 0', async () => {
    const calls = stubServer([estimateOf({})])
    renderPage()
    const low = await screen.findByLabelText('水電最低金額')
    fireEvent.change(low, { target: { value: '32萬' } })
    fireEvent.blur(low)
    expect(low).toHaveValue('320,000')
    fireEvent.change(low, { target: { value: '33k' } })
    fireEvent.blur(low)
    expect(screen.getByText('「水電」的金額看不懂，請填整數金額，例如 300,000 或 30 萬')).toBeInTheDocument()
    await waitFor(() => expect(calls.filter((call) => call.method === 'PUT').at(-1)?.body?.lines[0].low).toBe(320000), { timeout: 3000 })
  })

  it('shows the budget next to the range as it changes', async () => {
    stubServer([estimateOf({})])
    renderPage()
    const budget = await screen.findByRole('region', { name: '概算範圍與業主預算' })
    expect(budget).toHaveTextContent('最高也在預算內')
    fireEvent.change(screen.getByLabelText('木作最低金額'), { target: { value: '200000' } })
    fireEvent.change(screen.getByLabelText('木作最高金額'), { target: { value: '300000' } })
    expect(budget).toHaveTextContent('NT$ 510,000～700,000')
    expect(budget).toHaveTextContent('最高會超出預算 NT$ 100,000')
  })

  it('points at an upside down range right away, keeps what was typed and does not count it', async () => {
    const calls = stubServer([estimateOf({})])
    renderPage()
    const low = await screen.findByLabelText('水電最低金額')
    fireEvent.focus(low)
    fireEvent.change(low, { target: { value: '500000' } })
    fireEvent.blur(low)
    expect(screen.getByRole('alert')).toHaveTextContent('「水電」的最高金額不能比最低少')
    expect(low).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText('「水電」金額還沒填對，沒有算進去')).toBeInTheDocument()
    expect(document.querySelector('.estimate-bar')).toHaveTextContent('概算（未稅）0～0')
    fireEvent.click(screen.getByRole('button', { name: '預覽' }))
    expect(low).toBeVisible()
    await waitFor(() => expect(calls.findLast((call) => call.method === 'PUT')?.body?.lines[0]).toMatchObject({ low: 500000, high: 400000 }), { timeout: 4000 })
    fireEvent.change(screen.getByLabelText('水電最高金額'), { target: { value: '600000' } })
    expect(screen.queryByRole('alert')).toBeNull()
    expect(document.querySelector('.estimate-bar')).toHaveTextContent('500,000～600,000')
  })

  it('asks about groups without a number, then sends and shows the link', async () => {
    const calls = stubServer([estimateOf({})])
    renderPage()
    await screen.findByLabelText('水電最低金額')
    fireEvent.click(screen.getByRole('button', { name: '傳給業主' }))
    const notice = await screen.findByRole('alert')
    expect(notice).toHaveTextContent('還有 1 項沒填金額：木作')
    fireEvent.click(within(notice).getByRole('button', { name: '移除沒填的' }))
    expect(screen.queryByLabelText('木作最低金額')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '傳給業主' }))

    expect(await screen.findByRole('region', { name: '業主連結' })).toBeInTheDocument()
    const saved = calls.findLast((call) => call.method === 'PUT')
    expect(saved?.body?.lines.map((line) => line.name)).toEqual(['水電', '冷氣'])
    expect(calls.findIndex((call) => call.path.endsWith('/send'))).toBeGreaterThan(calls.findLastIndex((call) => call.method === 'PUT'))
    expect(screen.getByText('這是概算，不是報價')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '改成第 2 版' })).toBeInTheDocument()
  })

  it('says it was given to the client only after the link left for LINE', async () => {
    const calls = stubServer([estimateOf({ status: 'sent', sentAt: '2026-12-11T02:00:00Z', shareToken: 'tok3' })])
    renderPage()
    const card = within(await screen.findByRole('region', { name: '業主連結' }))
    expect(card.getByText('還沒傳給業主')).toBeInTheDocument()
    expect(card.queryByText('業主還沒開啟連結')).toBeNull()
    fireEvent.click(await card.findByRole('link', { name: '傳到 LINE' }))
    await waitFor(() => expect(calls.filter((call) => call.path.endsWith('/tok3/sent'))).toHaveLength(1))
  })

  it('switches a group off and adds a line that is not included', async () => {
    stubServer([estimateOf({})])
    renderPage()
    await screen.findByLabelText('水電最低金額')
    fireEvent.click(screen.getByRole('button', { name: '木作改成不包含' }))
    fireEvent.click(screen.getByRole('button', { name: '＋ 家電' }))
    fireEvent.change(screen.getByLabelText('加其他項目'), { target: { value: '水電工程' } })
    fireEvent.click(screen.getByRole('button', { name: '加到包含' }))
    expect(await screen.findByText('已經有「水電」了')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '預覽' }))
    const excluded = screen.getByRole('region', { name: '不包含哪些' })
    expect(within(excluded).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['木作', '冷氣', '家電'])
  })
})
