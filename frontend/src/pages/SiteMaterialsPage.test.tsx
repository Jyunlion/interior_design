import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { OpenMaterialOrder, SiteMaterials } from '../api/types.ts'
import { pickFromRowMenu } from '../test/rowMenu.ts'
import SiteMaterialsPage from './SiteMaterialsPage.tsx'

const base: OpenMaterialOrder = {
  id: 1,
  caseId: 7,
  caseName: '林宅',
  caseAddress: '台北市信義路 1 號',
  item: '木皮',
  vendor: '林木行',
  note: '',
  trade: '木作',
  orderedOn: '2026-12-10',
  expectedOn: '2026-12-17',
  arrivedOn: '',
  crewStartsOn: '',
  warnings: ['overdue'],
  expenseId: null,
  expenseAmount: 0,
  selectionId: null,
  createdAt: '2026-12-10T02:00:00Z',
}

const orders: OpenMaterialOrder[] = [
  base,
  { ...base, id: 2, caseId: 8, caseName: '陳宅', item: '地磚', vendor: '大同建材', trade: '泥作', expectedOn: '2026-12-25', crewStartsOn: '2026-12-23', warnings: ['late_for_crew'] },
  { ...base, id: 3, item: '壁磚', vendor: '大同建材', trade: '', expectedOn: '2026-12-22', warnings: [] },
  { ...base, id: 4, caseId: 8, caseName: '陳宅', item: '乳膠漆', vendor: '', trade: '', expectedOn: '', warnings: [] },
]

const nothing: SiteMaterials = { orders: [], toOrder: [], undecided: [], selectionLinks: [], requests: [], clientItems: [] }

type Call = { method: string; url: string }

function stubApi(list: OpenMaterialOrder[], also: Partial<SiteMaterials> = {}) {
  const calls: Call[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      calls.push({ method, url })
      const body = method === 'GET' ? { ...nothing, orders: list, ...also } : list[0]
      return Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }))
    }),
  )
  return calls
}

function renderPage(path = '/materials') {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/materials" element={<SiteMaterialsPage />} />
        <Route path="/cases/:id" element={<CasePlace />} />
      </Routes>
    </MemoryRouter>,
  )
}

async function findRow(item: string): Promise<HTMLElement> {
  return (await screen.findByText(item)).closest('li') as HTMLElement
}

async function openRow(item: string) {
  fireEvent.click(within(await findRow(item)).getByRole('button', { expanded: false }))
}

function CasePlace() {
  const { pathname, search, hash } = useLocation()
  return <p>案件 {pathname.replace('/cases/', '') + search + hash}</p>
}

function lineText(link: HTMLElement): string {
  return decodeURIComponent((link.getAttribute('href') ?? '').split('text=')[1])
}

describe('SiteMaterialsPage', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-19T02:00:00Z'))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('puts everything that will hold up a crew first, by the day it is needed, each with its next step', async () => {
    const calls = stubApi(orders, {
      toOrder: [
        { selectionId: 31, caseId: 8, caseName: '陳宅', location: '客廳', item: '磁磚', spec: '霧面灰', trade: '拆除', vendor: '', leadDays: 0, crewStartsOn: '2026-12-20', orderBy: '', priceUnsigned: false, previouslyItem: '', due: true },
        { selectionId: 32, caseId: 8, caseName: '陳宅', location: '主臥', item: '地板', spec: '橡木', trade: '木作', vendor: '', leadDays: 14, crewStartsOn: '2027-01-20', orderBy: '2027-01-06', priceUnsigned: true, previouslyItem: '', due: false },
      ],
      undecided: [
        { selectionId: 41, caseId: 7, caseName: '林宅', location: '客浴', item: '壁磚', trade: '泥作', crewStartsOn: '2026-12-24', decideBy: '2026-12-18', redo: false, due: true },
        { selectionId: 42, caseId: 7, caseName: '林宅', location: '主浴', item: '面盆', trade: '水電', crewStartsOn: '2026-12-26', decideBy: '', redo: true, due: true },
      ],
      selectionLinks: [{ caseId: 7, caseName: '林宅', clientName: '林小姐', token: 'sel', count: 1, decisions: [], lastRemindedAt: null }],
      requests: [{ id: 51, caseId: 7, caseName: '林宅', trade: '泥作', requester: '阿昌', item: '矽利康', quantity: '2 條', neededOn: '2026-12-15' }],
      clientItems: [{ id: 61, caseId: 8, caseName: '陳宅', name: '嵌燈', quantity: 12, trade: '水電', status: 'pending', neededBy: '2026-12-22', crewStartsOn: '2026-12-24' }],
    })
    renderPage()

    expect(await screen.findByRole('heading', { level: 1, name: '還沒到場的料' })).toBeInTheDocument()
    expect(await screen.findByText('2 個案件共 10 項還沒到場')).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['會拖到師傅 3 項', '快來不及 4 項', '下週要用 1 項', '之後要用 1 項', '還沒排進場日 1 項'])
    const late = within(screen.getByRole('region', { name: '會拖到師傅' }))
    const tight = within(screen.getByRole('region', { name: '快來不及' }))
    const rows = [late, tight].flatMap((group) => group.getAllByRole('listitem').map((row) => row.textContent))
    expect(rows).toEqual([
      expect.stringMatching(/^先處理這件矽利康（2 條） 林宅・泥作 阿昌 12\/15（二）要，已晚 4 天.*回師傅$/),
      expect.stringMatching(/^木皮.*原訂 12\/17（四）到・林宅・林木行 逾期未到 2 天.*問廠商$/),
      expect.stringMatching(/^地磚.*12\/25（五）到・陳宅・大同建材 泥作 12\/23（三）進場，晚 2 天到.*問廠商$/),
      expect.stringMatching(/^客廳・磁磚 陳宅・霧面灰 拆除 12\/20（日）進場，還沒填交期.*下訂$/),
      expect.stringMatching(/^嵌燈 ×12 陳宅・業主自備，未買 12\/22（二）前送到.*催業主$/),
      expect.stringMatching(/^客浴・壁磚 林宅・等業主選 泥作 12\/24（四）進場，12\/18（五）就該決定了.*催業主$/),
      expect.stringMatching(/^主浴・面盆 林宅・業主都不喜歡 水電 12\/26（六）進場.*補選項$/),
    ])
    expect(late.getByRole('link', { name: '回師傅：矽利康（2 條）' })).toHaveAttribute('href', '/cases/7#crew-requests')
    expect(screen.getByText('先處理這件').closest('li')).toHaveTextContent('矽利康')
    expect(tight.getByRole('link', { name: '下訂：客廳・磁磚' })).toHaveAttribute('href', '/cases/8?tab=selections#selections-to-order')
    expect(screen.getByText('之後要用').closest('details')).not.toHaveAttribute('open')

    const remind = tight.getByRole('link', { name: 'LINE 催業主選：客浴・壁磚' })
    expect(lineText(remind)).toContain('/s/sel')
    fireEvent.click(remind)
    expect(await tight.findByText('12/19 提醒過')).toBeInTheDocument()
    expect(calls.at(-1)).toMatchObject({ method: 'POST', url: '/api/cases/7/selections-reminded' })

    fireEvent.click(screen.getByRole('button', { name: '沒下訂 2' }))
    expect(screen.queryByText('木皮')).toBeNull()
    expect(screen.getByText('主臥・地板')).toBeInTheDocument()
    expect(screen.getByText('之後要用').closest('details')).toHaveAttribute('open')
  })

  it('marks every late step on its timeline, and leads with the most urgent row only', async () => {
    stubApi([base, { ...base, id: 9, item: '角材', expectedOn: '2026-12-18' }])
    renderPage()
    await screen.findByText('角材')
    expect([...document.querySelectorAll('.material-step--late')].map((step) => step.textContent)).toEqual(['!到貨12/17晚 2 天', '!到貨12/18晚 1 天'])
    expect(document.querySelectorAll('.order-row--first')).toHaveLength(1)
    expect(screen.getByText('逾期未到 2 天')).toBeInTheDocument()
  })

  it('keeps who was asked today for one order or a whole vendor, and undoes it', async () => {
    const list = [orders[1], orders[2]]
    const asks: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        const sent = init?.body ? JSON.parse(String(init.body)) : null
        if (sent) {
          asks.push(JSON.stringify(sent.orders))
        }
        const saved = sent && { orders: sent.orders.map((ask: { id: number; askedOn: string }) => ({ ...list.find(({ id }) => id === ask.id), askedOn: ask.askedOn })) }
        return Promise.resolve(new Response(JSON.stringify(saved ?? { ...nothing, orders: list }), { headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    renderPage()
    const row = await findRow('地磚')
    fireEvent.click(within(row).getByRole('link', { name: 'LINE 問廠商：地磚' }))
    expect(await within(row).findByText('12/19 問過')).toBeInTheDocument()
    expect(within(row).getByRole('button', { name: '改到貨日：地磚' })).toBeInTheDocument()
    expect(within(row).queryByRole('link', { name: 'LINE 問廠商：地磚' })).toBeNull()
    fireEvent.click(within(row).getByRole('button', { name: '復原問過：地磚' }))
    expect(await within(row).findByRole('link', { name: 'LINE 問廠商：地磚' })).toBeInTheDocument()

    await openRow('地磚')
    fireEvent.click(within(row).getByRole('link', { name: 'LINE 一次問大同建材（2 項）' }))
    expect(await screen.findByText('✓ 記下今天問過 2 項')).toBeInTheDocument()
    expect(screen.getAllByText('12/19 問過')).toHaveLength(2)
    expect(asks).toEqual(['[{"id":2,"askedOn":"2026-12-19"}]', '[{"id":2,"askedOn":""}]', '[{"id":2,"askedOn":"2026-12-19"},{"id":3,"askedOn":"2026-12-19"}]'])
  })

  it('brings an order back to be asked again when the vendor stays silent', async () => {
    stubApi([
      { ...orders[1], askedOn: '2026-12-16' },
      { ...base, id: 5, item: '門片', askedOn: '2026-12-18' },
    ])
    renderPage()

    const silent = await findRow('地磚')
    expect(within(silent).getByText('12/16 問過，3 天沒回')).toBeInTheDocument()
    expect(within(silent).getByRole('link', { name: 'LINE 問廠商：地磚' })).toBeInTheDocument()
    const answered = await findRow('門片')
    expect(within(answered).getByText('12/18 問過')).toBeInTheDocument()
    expect(within(answered).queryByRole('link', { name: 'LINE 問廠商：門片' })).toBeNull()
    expect(silent.compareDocumentPosition(answered) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('opens the actions in place, asks about every order of the vendor and leads to the case', async () => {
    stubApi(orders)
    renderPage()

    const row = await findRow('壁磚')
    const toggle = within(row).getByRole('button', { name: /^壁磚/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(toggle)
    expect(within(row).getByRole('button', { name: '已到貨：壁磚' })).toBeInTheDocument()
    expect(within(row).getByRole('link', { name: 'LINE 問廠商：壁磚' })).toBeInTheDocument()
    expect(lineText(within(row).getByRole('link', { name: 'LINE 一次問大同建材（2 項）' }))).toContain('陳宅：地磚')
    pickFromRowMenu('只看大同建材', { within: row })
    expect(screen.queryByText('木皮')).toBeNull()
    pickFromRowMenu('到案件修改', { within: row })
    expect(await screen.findByText('案件 7?tab=selections#material-orders')).toBeInTheDocument()
  })

  it('shows the photo of the matching selection when there is one', async () => {
    stubApi([{ ...base, photoId: 31 }, orders[1]])
    renderPage()

    expect((await findRow('木皮')).querySelector('img')).toHaveAttribute('src', expect.stringContaining('/photos/31'))
    expect((await findRow('地磚')).querySelector('img')).toBeNull()
  })

  it('marks an order arrived in one tap and can undo it', async () => {
    const calls = stubApi(orders)
    renderPage()

    await openRow('木皮')
    fireEvent.click(screen.getByRole('button', { name: '已到貨：木皮' }))
    expect(await screen.findByRole('button', { name: '復原（改回未到）：木皮' })).toBeInTheDocument()
    expect(screen.getByText('今天到貨')).toBeInTheDocument()
    expect(screen.getByText('2 個案件共 3 項還沒到場')).toBeInTheDocument()
    expect(calls.at(-1)).toEqual({ method: 'POST', url: '/api/material-orders/1/arrived' })

    fireEvent.click(screen.getByRole('button', { name: '復原（改回未到）：木皮' }))
    expect(await screen.findByRole('button', { name: '已到貨：木皮' })).toBeInTheDocument()
    expect(calls.at(-1)).toEqual({ method: 'POST', url: '/api/material-orders/1/reopen' })
  })

  it('records a just-arrived order as an expense with the vendor prefilled', async () => {
    const arrived = { ...base, arrivedOn: '2026-12-19', warnings: [] }
    const bodies: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.body) {
          bodies.push(String(init.body))
        }
        const body = url.endsWith('/expense') ? { ...arrived, expenseId: 5, expenseAmount: 9000 } : url.endsWith('/arrived') ? arrived : { ...nothing, orders: [base] }
        return Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    renderPage()
    await openRow('木皮')
    expect(screen.queryByRole('button', { name: '記成支出：木皮' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '已到貨：木皮' }))
    fireEvent.click(await screen.findByRole('button', { name: '記成支出：木皮' }))
    expect(await screen.findByLabelText('付給誰')).toHaveValue('林木行')
    expect(screen.getByLabelText('備註（選填）')).toHaveValue('木皮')
    fireEvent.change(screen.getByLabelText('金額（NT$）'), { target: { value: '9000' } })
    fireEvent.click(screen.getByRole('button', { name: '記成支出' }))
    expect(await screen.findByText('已記支出 NT$ 9,000')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /記成支出/ })).toBeNull()
    expect(screen.getByRole('button', { name: '復原（改回未到）：木皮' })).toBeInTheDocument()
    expect(JSON.parse(bodies.at(-1) ?? '{}')).toMatchObject({ payee: '林木行', trade: '木作', amount: 9000, spentOn: '2026-12-19' })
  })

  it('filters by vendor and asks that vendor about all of its orders at once', async () => {
    stubApi(orders)
    renderPage()

    await openRow('地磚')
    pickFromRowMenu('只看大同建材', { within: await findRow('地磚') })
    expect(screen.queryByText('木皮')).not.toBeInTheDocument()
    expect(screen.getByText('地磚')).toBeInTheDocument()
    const ask = lineText(screen.getByRole('link', { name: 'LINE 一次問大同建材（2 項）' }))
    expect(ask).toContain('1. 陳宅：地磚')
    expect(ask).toContain('2. 林宅：壁磚')

    fireEvent.click(screen.getByRole('button', { name: '全部 4' }))
    expect(screen.getByText('木皮')).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: '依廠商篩選' })).toBeNull()
  })

  it('changes the arrival day in place, warns about the crew and undoes it', async () => {
    const tile: OpenMaterialOrder = { ...orders[2], trade: '泥作', crewStartsOn: '2026-12-23', crewVisitId: 40 }
    const days: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        const sent = init?.body ? JSON.parse(String(init.body)) : null
        if (sent) {
          days.push(sent.expectedOn)
        }
        const saved = sent && { ...tile, ...sent, warnings: sent.expectedOn > '2026-12-23' ? ['late_for_crew'] : [] }
        return Promise.resolve(new Response(JSON.stringify(saved ?? { ...nothing, orders: [tile] }), { headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    renderPage()
    await openRow('壁磚')
    const row = await findRow('壁磚')
    fireEvent.click(within(row).getByRole('button', { name: '改到貨日：壁磚' }))
    const day = within(row).getByLabelText('預計到貨日')
    expect(day).toHaveValue('2026-12-22')
    fireEvent.change(day, { target: { value: '2026-12-01' } })
    fireEvent.blur(day)
    expect(within(row).getByText('不能早於下訂日 12/10（四）')).toBeInTheDocument()

    fireEvent.change(day, { target: { value: '2026-12-23' } })
    expect(await within(row).findByText('泥作 12/23（三）進場，當天才到')).toBeInTheDocument()
    fireEvent.change(day, { target: { value: '2026-12-25' } })
    expect(await within(row).findByText('泥作 12/23（三）進場，晚 2 天到')).toBeInTheDocument()
    expect(within(row).getByText('✓ 到貨日改成 12/25（五）')).toBeInTheDocument()
    expect(within(row).getByRole('link', { name: '改泥作進場日' })).toHaveAttribute('href', '/cases/7?tab=schedule#schedule-40')

    fireEvent.click(within(row).getByRole('button', { name: '復原到貨日：壁磚' }))
    expect(await within(row).findByText('✓ 已改回 12/22（二）')).toBeInTheDocument()
    expect(within(row).queryByRole('link', { name: '改泥作進場日' })).toBeNull()
    expect(days).toEqual(['2026-12-23', '2026-12-25', '2026-12-22'])
  })

  it('says everything has arrived when nothing is open', async () => {
    stubApi([])
    renderPage()

    expect(await screen.findByText(/排了進場的案件，料都到了/)).toBeInTheDocument()
  })
})
