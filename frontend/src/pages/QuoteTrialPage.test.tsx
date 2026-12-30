import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { LineItem, Quote } from '../api/types.ts'
import QuoteTrialPage from './QuoteTrialPage.tsx'
import { printedText } from '../test/printed.ts'

const line = (trade: string, name: string, quantityMilli: number, unitPrice: number, unitCost: number): LineItem => ({ trade, name, unit: '尺', quantityMilli, unitPrice, unitCost, brandModel: '', note: '' })

const quote = {
  id: 4, caseId: 7, version: 1, status: 'sent', subtotal: 300_000, discount: 0, taxRate: 5, tax: 15_000, total: 315_000, terms: '', exclusions: [],
  items: [line('木作', '主臥衣櫃', 10_000, 10_000, 7_000), line('木作', '電視牆', 10_000, 8_000, 5_000), line('油漆', '全室油漆', 100_000, 1_200, 800)],
} as unknown as Quote

type Call = { method: string; path: string; body: Record<string, unknown> }

function serve({ status = 'sent', budget = 250_000, clientLimit = 0, updateFails = false } = {}): Call[] {
  const calls: Call[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input).replace('/api', '')
      const method = init?.method ?? 'GET'
      if (method !== 'GET') {
        calls.push({ method, path, body: init?.body ? JSON.parse(String(init.body)) : {} })
      }
      const failed = updateFails && method === 'PUT'
      const body = failed ? { error: 'invalid', message: '伺服器忙線中' } : path.startsWith('/cases/') ? (path.endsWith('/later-items') ? { items: [], earlier: [] } : { id: 7, name: '陳宅', clientName: '陳小姐', budget, clientLimit }) : path.endsWith('/next-version') ? { ...quote, id: 5, version: 2, status: 'draft' } : { ...quote, status }
      return Promise.resolve(new Response(JSON.stringify(body), { status: failed ? 500 : 200, headers: { 'Content-Type': 'application/json' } }))
    }),
  )
  return calls
}

function QuoteStop() {
  const { pathname, state } = useLocation()
  return <p>{`報價頁 ${pathname} ${(state as { quoteNotice?: string } | null)?.quoteNotice ?? ''}`}</p>
}

function show() {
  return render(
    <MemoryRouter initialEntries={['/quotes/4/trial']}>
      <Routes>
        <Route path="/quotes/:quoteId/trial" element={<QuoteTrialPage />} />
        <Route path="/quotes/:quoteId" element={<QuoteStop />} />
      </Routes>
    </MemoryRouter>,
  )
}

const gap = () => screen.getByRole('region', { name: '離業主的預算還差多少' })

function choose(item: RegExp, how: RegExp) {
  fireEvent.click(screen.getByRole('button', { name: item }))
  fireEvent.click(screen.getByRole('button', { name: how }))
}

describe('QuoteTrialPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('leaves cost and margin off the printed trial', async () => {
    serve()
    show()
    await screen.findByRole('region', { name: '離業主的預算還差多少' })
    choose(/^主臥衣櫃/, /^改便宜/)
    expect(screen.getByRole('group', { name: '主臥衣櫃的成本' })).toBeInTheDocument()
    expect(screen.getAllByText(/毛利/).length).toBeGreaterThan(0)
    expect(printedText()).toContain('主臥衣櫃')
    expect(printedText()).not.toMatch(/成本|毛利/)
  })

  it('shrinks the gap as items go, keeps the trial after leaving, and touches nothing on the server', async () => {
    const calls = serve()
    const first = show()
    await waitFor(() => expect(gap()).toHaveTextContent('超出 NT$ 65,000'))
    choose(/^主臥衣櫃/, /^之後再做/)
    expect(gap()).toHaveTextContent('放得下，還剩 NT$ 40,000')
    first.unmount()

    show()
    await waitFor(() => expect(gap()).toHaveTextContent('放得下，還剩 NT$ 40,000'))
    expect(calls).toEqual([])
  })

  it('turns a sent quote into the next version with the same total and keeps the postponed item', async () => {
    const calls = serve()
    show()
    await waitFor(() => expect(gap()).toBeInTheDocument())
    choose(/^主臥衣櫃/, /^之後再做/)
    choose(/^電視牆/, /^拿掉/)
    expect(screen.getByRole('contentinfo')).toHaveTextContent('NT$ 126,000')
    fireEvent.click(screen.getByRole('button', { name: '改成第 2 版' }))

    expect(await screen.findByText('報價頁 /quotes/5 已照試算改好，少 NT$ 189,000，1 項留在案件的「之後再做」，「不含這些」多了 2 條待確認')).toBeInTheDocument()
    expect(calls.map(({ method, path }) => `${method} ${path}`)).toEqual(['POST /cases/7/later-items', 'POST /quotes/4/next-version', 'PUT /quotes/5'])
    expect(calls[0].body.items).toEqual([expect.objectContaining({ item: expect.objectContaining({ name: '主臥衣櫃', unitPrice: 10_000 }) })])
    expect((calls[2].body.items as LineItem[]).map(({ name }) => name)).toEqual(['全室油漆'])
    expect(calls[2].body.exclusions).toEqual(['主臥衣櫃（之後再做）', '電視牆（這次不做）'])
    expect(calls[2].body.leftOut).toEqual([
      { trade: '木作', name: '主臥衣櫃', space: '', how: 'later', left: 0, line: '主臥衣櫃（之後再做）', pending: true },
      { trade: '木作', name: '電視牆', space: '', how: 'drop', left: 0, line: '電視牆（這次不做）', pending: true },
    ])
    expect(localStorage).toHaveLength(0)
  })

  it('leaves the draft and the trial alone when saving fails', async () => {
    serve({ status: 'draft', updateFails: true })
    show()
    await waitFor(() => expect(gap()).toBeInTheDocument())
    choose(/^電視牆/, /^拿掉/)
    fireEvent.click(screen.getByRole('button', { name: '放進報價草稿' }))
    expect(await screen.findByText(/伺服器忙線中/)).toBeInTheDocument()
    expect(gap()).toHaveTextContent('放得下，還剩 NT$ 19,000')
  })

  it('says nothing about costs and margin before a change or while the client is sitting there, also on the next visit', async () => {
    serve()
    const first = show()
    await waitFor(() => expect(gap()).toBeInTheDocument())
    expect(document.body).not.toHaveTextContent(/毛利|成本/)
    fireEvent.click(screen.getByRole('button', { name: '業主在旁邊' }))
    choose(/^主臥衣櫃/, /^改便宜/)
    fireEvent.click(screen.getByRole('button', { name: '8 折' }))
    expect(document.body).not.toHaveTextContent(/毛利|成本/)
    first.unmount()

    show()
    await waitFor(() => expect(gap()).toBeInTheDocument())
    expect(document.body).not.toHaveTextContent(/毛利|成本/)
    fireEvent.click(screen.getByRole('button', { name: '業主在旁邊' }))
    expect(screen.getByRole('group', { name: '報價毛利' })).toHaveTextContent('1 項的新成本還不知道')
  })

  it('asks for the cost with the new price, shows the margin of the whole quote, and saves the answer', async () => {
    const calls = serve()
    show()
    await waitFor(() => expect(gap()).toBeInTheDocument())
    choose(/^主臥衣櫃/, /^改便宜/)
    const margin = screen.getByRole('group', { name: '報價毛利' })
    const cost = within(screen.getByRole('group', { name: '主臥衣櫃的成本' }))
    expect(margin).toHaveTextContent('報價毛利（33.3%） NT$ 100,000原本 33.3%')
    expect(cost.queryByRole('button', { name: '照原本毛利率估' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: '8 折' }))
    expect(cost.getByLabelText('單價改了，成本單價呢？（原本 7,000）')).toHaveValue('')
    expect(margin).toHaveTextContent(/^成本沒變的話，報價毛利（28.6%） NT\$ 80,000原本 33.3%，少賺 NT\$ 20,0001 項的新成本還不知道，放進報價後會先寫最多 53.6%$/)

    fireEvent.click(cost.getByRole('button', { name: '照原本毛利率估' }))
    expect(cost.getByLabelText('成本單價（原本 7,000）')).toHaveValue('5600')
    expect(margin).toHaveTextContent('報價毛利（33.6%） NT$ 94,000原本 33.3%，少賺 NT$ 6,000')
    expect(screen.getByText('只降給這位客人，平常 NT$ 10,000，項目庫不變。')).toBeInTheDocument()
    expect(screen.getByText('這項毛利 NT$ 30,000，調了之後少賺 NT$ 6,000，剩 NT$ 24,000')).toBeInTheDocument()

    fireEvent.change(cost.getByLabelText('成本單價（原本 7,000）'), { target: { value: '12500' } })
    expect(margin).toHaveTextContent('報價毛利（8.9%）')
    expect(margin).toHaveTextContent('低於目標 20%')

    fireEvent.click(cost.getByRole('button', { name: '還不知道' }))
    expect(margin).not.toHaveTextContent('低於目標')
    fireEvent.click(screen.getByRole('button', { name: '改成第 2 版' }))
    expect(await screen.findByText(/已照試算改好，少 NT\$ 21,000，1 項的成本還沒填，降的單價只算這位客人，項目庫不變/)).toBeInTheDocument()
    const saved = calls.at(-1)?.body.items as LineItem[]
    expect(saved.map(({ name, unitPrice, unitCost, usualPrice }) => [name, unitPrice, unitCost, usualPrice])).toEqual([['主臥衣櫃', 8_000, undefined, 10_000], ['電視牆', 8_000, 5_000, undefined], ['全室油漆', 1_200, 800, undefined]])
  })

  it('asks for the total first when the case has no budget', async () => {
    const calls = serve({ budget: 0 })
    show()
    const box = await screen.findByLabelText(/業主說最多多少/)
    fireEvent.click(screen.getByRole('button', { name: '開始試算' }))
    expect(screen.getByText('請填業主說的總價，例如 120 或 1,200,000')).toBeInTheDocument()
    fireEvent.change(box, { target: { value: '30' } })
    fireEvent.click(screen.getByRole('button', { name: '開始試算' }))
    expect(gap()).toHaveTextContent('超出 NT$ 15,000')
    await waitFor(() => expect(calls).toEqual([{ method: 'PUT', path: '/cases/7/client-limit', body: { limit: 300_000, asBudget: false } }]))
  })

  it('starts from the limit the client said, and moves the budget only when asked', async () => {
    const calls = serve({ clientLimit: 300_000 })
    show()
    await waitFor(() => expect(gap()).toHaveTextContent('超出 NT$ 15,000'))
    fireEvent.click(screen.getByRole('button', { name: '試算的其他動作' }))
    fireEvent.click(screen.getByRole('menuitem', { name: '業主預算也改成 30 萬' }))
    expect(await screen.findByText('案件的業主預算已改成 30 萬')).toBeInTheDocument()
    expect(calls).toEqual([{ method: 'PUT', path: '/cases/7/client-limit', body: { limit: 300_000, asBudget: true } }])
  })

  it('asks whether the case budget follows when the client says another limit', async () => {
    const calls = serve({ clientLimit: 300_000 })
    show()
    await waitFor(() => expect(gap()).toBeInTheDocument())
    expect(screen.queryByRole('group', { name: '要不要改案件的業主預算' })).toBeNull()
    const say = (wan: string) => {
      fireEvent.click(screen.getByRole('button', { name: /改業主說的總價/ }))
      fireEvent.change(screen.getByLabelText(/業主說最多多少/), { target: { value: wan } })
      fireEvent.click(screen.getByRole('button', { name: '開始試算' }))
    }
    say('28')
    expect(screen.getByText('案件的業主預算還是 25 萬，也改成 28 萬嗎？')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '不用' }))
    expect(screen.queryByRole('group', { name: '要不要改案件的業主預算' })).toBeNull()
    say('29')
    fireEvent.click(screen.getByRole('button', { name: '一起改' }))
    expect(await screen.findByText('案件的業主預算已改成 29 萬')).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: '要不要改案件的業主預算' })).toBeNull()
    expect(calls.map(({ body }) => body)).toEqual([{ limit: 280_000, asBudget: false }, { limit: 290_000, asBudget: false }, { limit: 290_000, asBudget: true }])
    say('29')
    expect(screen.queryByRole('group', { name: '要不要改案件的業主預算' })).toBeNull()
  })

  it('names which amounts include tax where they meet', async () => {
    serve()
    show()
    await waitFor(() => expect(gap()).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: /^主臥衣櫃/ }))
    expect(screen.getByRole('button', { name: /^拿掉/ })).toHaveTextContent('含稅 −105,000')
    expect(screen.getByText(/項目是未稅價/)).toBeInTheDocument()
  })

  it('cuts one trade by a percentage and can undo everything', async () => {
    serve()
    show()
    await waitFor(() => expect(gap()).toBeInTheDocument())
    fireEvent.click(within(screen.getByRole('group', { name: '木作整個降價' })).getByRole('button', { name: '10%' }))
    expect(gap()).toHaveTextContent('超出 NT$ 46,100')
    fireEvent.click(screen.getByRole('button', { name: '試算的其他動作' }))
    fireEvent.click(screen.getByRole('menuitem', { name: '全部回到原本' }))
    expect(gap()).toHaveTextContent('超出 NT$ 65,000')
    fireEvent.click(screen.getByRole('button', { name: '復原' }))
    expect(gap()).toHaveTextContent('超出 NT$ 46,100')
  })

  it('sends a signed quote to a change order instead', async () => {
    serve({ status: 'confirmed' })
    show()
    expect(await screen.findByRole('link', { name: '開變更單' })).toHaveAttribute('href', '/cases/7/change-orders/new')
  })
})
