import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case, ClientItem, ClientItemSize } from '../../api/types.ts'
import { todayInTaipei } from '../../lib/format.ts'
import CaseClientItems from './CaseClientItems.tsx'
import { addDays } from '../../lib/dateText.ts'

const caseData = { id: 3, name: '信義區 陳宅', clientName: '王太太' } as Case

const noSize: ClientItemSize = { plan: '', brandModel: '', widthMm: 0, depthMm: 0, heightMm: 0, voltage: '', photoIds: [], gaps: [], revision: 0, by: '', at: null, used: null, changed: false }

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function item(overrides: Partial<ClientItem>): ClientItem {
  return { id: 1, caseId: 3, name: '嵌燈', quantity: 12, specNote: '', neededBy: '', trade: '', status: 'pending', statusBy: '', statusAt: null, createdAt: '', needsSize: false, size: noSize, ...overrides }
}

function stubApi(items: ClientItem[], progressToken: string, trades: { trade: string; startsOn: string }[] = []) {
  const requests: { method: string; url: string; body?: unknown }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      const url = String(input)
      const body = init?.body ? JSON.parse(String(init.body)) : undefined
      requests.push({ method, url, body })
      if (method === 'POST' && url.endsWith('/client-items')) {
        return Promise.resolve(jsonResponse(item({ ...body, id: 9 }), 201))
      }
      if (method === 'POST' && url.endsWith('/progress-link')) {
        return Promise.resolve(jsonResponse({ token: 'tok123' }))
      }
      return Promise.resolve(jsonResponse({ items, progressToken, trades }))
    }),
  )
  return requests
}

function renderSection(onChanged = vi.fn()) {
  render(
    <MemoryRouter>
      <CaseClientItems caseData={caseData} onChanged={onChanged} />
    </MemoryRouter>,
  )
  return screen.findByRole('region', { name: /業主自備品/ })
}

describe('CaseClientItems', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('adds an item with the needed-by date suggested from the trade start', async () => {
    const requests = stubApi([], '', [{ trade: '水電', startsOn: '2026-12-22' }])
    const onChanged = vi.fn()
    const section = await renderSection(onChanged)
    fireEvent.click(within(section).getByRole('button', { name: '＋ 新增自備品' }))
    expect(within(section).getByLabelText(/^需送到工地日期（選填）\s*業主看得到/)).toBeInTheDocument()
    fireEvent.change(within(section).getByLabelText('品名'), { target: { value: '嵌燈' } })
    fireEvent.change(within(section).getByLabelText('數量'), { target: { value: '12' } })
    fireEvent.change(within(section).getByLabelText(/^規格提醒（選填）/), { target: { value: '開孔 9.5 cm' } })
    fireEvent.change(within(section).getByLabelText('配合工種（選填）'), { target: { value: '水電' } })
    fireEvent.click(within(section).getByRole('button', { name: '帶入 水電 進場前 2 天（12/20（日））' }))
    fireEvent.click(within(section).getByRole('button', { name: '已買' }))
    fireEvent.click(within(section).getByRole('button', { name: '儲存' }))

    await vi.waitFor(() => expect(onChanged).toHaveBeenCalled())
    const created = requests.find((r) => r.method === 'POST' && r.url.endsWith('/cases/3/client-items'))
    expect(created?.body).toEqual({ name: '嵌燈', quantity: 12, specNote: '開孔 9.5 cm', neededBy: '2026-12-20', trade: '水電', status: 'bought', needsSize: false })
  })

  it('sends the status only when the designer changed it, so the client\'s own report stays', async () => {
    const requests = stubApi([item({})], '')
    const section = await renderSection()
    const puts = () => requests.filter((r) => r.method === 'PUT').map((r) => r.body)
    fireEvent.click(await within(section).findByRole('button', { name: '編輯：嵌燈' }))
    fireEvent.change(within(section).getByLabelText(/^規格提醒（選填）/), { target: { value: '開孔 9.5 cm' } })
    fireEvent.click(within(section).getByRole('button', { name: '儲存' }))
    await vi.waitFor(() => expect(puts()).toEqual([{ name: '嵌燈', quantity: 12, specNote: '開孔 9.5 cm', neededBy: '', trade: '', needsSize: false }]))

    fireEvent.click(await within(section).findByRole('button', { name: '編輯：嵌燈' }))
    fireEvent.click(within(section).getByRole('button', { name: '已送到工地' }))
    fireEvent.click(within(section).getByRole('button', { name: '儲存' }))
    await vi.waitFor(() => expect(puts()[1]).toMatchObject({ status: 'delivered' }))
  })

  it.each([
    ['only the note', false],
    ['the status too', true],
  ])('undoes an edit that changed %s without touching a status it did not change', async (_, changesStatus) => {
    const requests = stubApi([item({}), item({ id: 2, name: '窗簾' })], '')
    const section = await renderSection()
    const puts = () => requests.filter((r) => r.method === 'PUT').map((r) => r.body as { specNote: string; status?: string })
    fireEvent.click(await within(section).findByRole('button', { name: '編輯：嵌燈' }))
    fireEvent.change(within(section).getByLabelText(/^規格提醒（選填）/), { target: { value: '開孔 9.5 cm' } })
    if (changesStatus) {
      fireEvent.click(within(section).getByRole('button', { name: '已買' }))
    }
    fireEvent.click(within(section).getByRole('button', { name: '編輯：窗簾' }))
    fireEvent.click(await within(section).findByRole('button', { name: '復原「嵌燈」' }))
    await vi.waitFor(() => expect(puts()).toHaveLength(2))
    expect(puts().map(({ specNote, status }) => [specNote, status])).toEqual([
      ['開孔 9.5 cm', changesStatus ? 'bought' : undefined],
      ['', changesStatus ? 'pending' : undefined],
    ])
  })

  it('suggests the needed-by date when the trade is written differently from the schedule', async () => {
    stubApi([], '', [{ trade: '水電工程', startsOn: '2026-12-22' }])
    const section = await renderSection(vi.fn())
    fireEvent.click(within(section).getByRole('button', { name: '＋ 新增自備品' }))
    fireEvent.change(within(section).getByLabelText('配合工種（選填）'), { target: { value: '水電' } })
    expect(within(section).getByRole('button', { name: '帶入 水電工程 進場前 2 天（12/20（日））' })).toBeInTheDocument()
  })

  it('lists items due within three days in a LINE reminder and shows what the client reported', async () => {
    const today = todayInTaipei()
    stubApi(
      [
        item({ id: 1, neededBy: addDays(today, 2), specNote: '開孔 9.5 cm', status: 'bought', statusBy: 'client', statusAt: '2026-12-13T02:00:00Z' }),
        item({ id: 2, name: '窗簾', quantity: 3, neededBy: addDays(today, 10) }),
        item({ id: 3, name: '冰箱', quantity: 1, neededBy: addDays(today, -1), status: 'delivered', statusBy: 'designer' }),
      ],
      'tok123',
    )
    const section = await renderSection()

    expect(within(section).getByText('2 項未送到')).toBeInTheDocument()
    expect(within(section).getByText('1 項自備品 3 天內要送到工地，還沒送到。')).toBeInTheDocument()
    const line = within(section).getByRole('link', { name: 'LINE 提醒業主' })
    const text = decodeURIComponent(line.getAttribute('href') ?? '')
    expect(text).toContain('王太太您好，「信義區 陳宅」有 1 項您自備的物品')
    expect(text).toContain('・嵌燈 ×12（開孔 9.5 cm）')
    expect(text).not.toContain('窗簾')
    expect(text).toContain('/s/tok123')
    expect(within(section).getByText(/業主 .* 回報已買/)).toBeInTheDocument()
  })

  it('stops reminding the client about delivery after acceptance', async () => {
    stubApi([item({ neededBy: addDays(todayInTaipei(), -2) })], 'tok123')
    render(
      <MemoryRouter>
        <CaseClientItems caseData={{ ...caseData, acceptedAt: '2026-12-10T02:00:00Z' }} onChanged={vi.fn()} />
      </MemoryRouter>,
    )
    expect(await screen.findByText('1 項未送到')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'LINE 提醒業主' })).toBeNull()
  })

  it('says how many days an undelivered item is overdue', async () => {
    const today = todayInTaipei()
    stubApi([item({ id: 1, name: '冰箱', quantity: 1, neededBy: addDays(today, -2), trade: '木作' }), item({ id: 2, name: '吊燈', quantity: 1, neededBy: addDays(today, 1) })], 'tok123')
    const section = await renderSection()

    expect(within(section).getByText('冰箱已逾期 2 天，還沒送到工地。')).toBeInTheDocument()
    expect(within(section).getByText('1 項自備品 3 天內要送到工地，還沒送到。')).toBeInTheDocument()
    expect(within(section).getByText(/前送到・已逾期 2 天・木作進場用/)).toHaveClass('text-danger')
    const text = decodeURIComponent(within(section).getByRole('link', { name: 'LINE 提醒業主' }).getAttribute('href') ?? '')
    expect(text).toContain('・冰箱，請儘快送到工地\n')
  })

  it('creates the progress link first when there is none', async () => {
    stubApi([item({ neededBy: todayInTaipei() })], '')
    const section = await renderSection()
    fireEvent.click(within(section).getByRole('button', { name: '產生進度連結以提醒業主' }))
    expect(await within(section).findByRole('link', { name: 'LINE 提醒業主' })).toBeInTheDocument()
  })

  it('lists asked sizes apart from what must be delivered, and asks only for the missing ones', async () => {
    const fridge = item({ id: 1, name: '冰箱', quantity: 1, needsSize: true, size: { ...noSize, plan: 'keep', widthMm: 685, depthMm: 700, heightMm: 1800, voltage: '110', revision: 2 } })
    const bed = item({ id: 2, name: '床', quantity: 1, needsSize: true, size: { ...noSize, gaps: ['plan', 'width', 'depth', 'height'] } })
    const requests = stubApi([fridge, bed], 'tok123')
    const delivered = await renderSection()
    expect(within(delivered).queryByText('冰箱')).toBeNull()
    const sizes = screen.getByRole('region', { name: '家電家具尺寸2 項，還缺 1 項' })
    expect(within(sizes).getByText('68.5×70×180 cm・110V・沿用舊的')).toBeInTheDocument()
    fireEvent.click(within(sizes).getByRole('button', { name: '請業主填還缺的 1 項' }))
    const line = await within(sizes).findByRole('link', { name: '傳到 LINE' })
    const text = decodeURIComponent(line.getAttribute('href') ?? '')
    expect(text).toContain('・床：還缺尺寸、沿用或新買')
    expect(text).not.toContain('冰箱')
    fireEvent.click(within(sizes).getByRole('button', { name: '標記 1 項已用在圖上' }))
    await vi.waitFor(() => expect(requests).toContainEqual({ method: 'POST', url: '/api/cases/3/client-items/sizes-used', body: { items: [{ id: 1, seen: 2 }], used: true } }))
  })

  it('shows what the drawing used when the client changed it afterwards', async () => {
    const used = { plan: 'keep', brandModel: '', widthMm: 685, depthMm: 700, heightMm: 1800, voltage: '' } as const
    stubApi([item({ id: 1, name: '冰箱', needsSize: true, size: { ...noSize, ...used, widthMm: 910, used, changed: true } })], 'tok123')
    await renderSection()
    expect(screen.getByText('圖上用的是 68.5×70×180 cm・沿用舊的，業主改了。')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '圖已照新的改：冰箱' })).toBeEnabled()
  })
})
