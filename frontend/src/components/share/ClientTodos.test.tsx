import { fireEvent, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ClientTodo, ShareAppointment } from '../../api/types.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { addDays } from '../../lib/schedule.ts'
import { renderInRouter as render } from '../../test/router.tsx'
import ClientTodos from './ClientTodos.tsx'

describe('ClientTodos', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('says nothing is waiting, and stays away once the case is accepted', () => {
    const { container, rerender } = render(<ClientTodos token="t" onUpdated={() => undefined} todos={[]} />)
    expect(screen.getByRole('region', { name: '待您處理' })).toHaveTextContent('目前沒有需要您處理的事。')
    rerender(<ClientTodos token="t" onUpdated={() => undefined} todos={[]} accepted />)
    expect(container).toBeEmptyDOMElement()
  })

  it('links each open action to its own share link with amount and deadline', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-06T04:00:00Z') })
    const todos: ClientTodo[] = [
      { kind: 'quote', title: '報價單 第 2 版', amount: 500000, dueOn: '2026-12-31', overdue: false, token: 'q1' },
      { kind: 'change_order', title: '#3 追加插座', amount: 3000, dueOn: '2026-12-04', overdue: true, token: 'c3' },
      { kind: 'payment', title: '第 1 期', amount: 300000, dueOn: '2026-12-08', overdue: false, token: 'p1' },
      { kind: 'selections', title: '選材確認', count: 2, overdue: false, token: 's1' },
      { kind: 'meeting', title: '2026-12-01 廚房討論', overdue: false },
    ]
    render(<ClientTodos token="t" onUpdated={() => undefined} todos={todos} />)

    const section = screen.getByRole('region', { name: /待您處理/ })
    expect(within(section).getByText('共 5 件')).toBeInTheDocument()
    fireEvent.click(within(section).getByRole('button', { name: '還有 3 件，1 件有期限：最近 12/31（四）' }))
    const links = within(section).getAllByRole('link')
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/s/c3', '/s/p1', '/s/s1', '/s/q1'])
    expect(links[0]).toHaveTextContent('回覆期限 12/4（五），日期已過')
    expect(links[1]).toHaveTextContent('付款期限 12/8（二）')
    expect(links[1]).not.toHaveTextContent('已過')
    expect(links[2]).toHaveTextContent('2 項待選')
    expect(links[3]).toHaveTextContent('確認報價')
    expect(links[3]).toHaveTextContent('NT$ 500,000')
    expect(links[3]).toHaveTextContent('報價有效至 12/31（四）')
    expect(section).not.toHaveTextContent('逾期')
    expect(within(section).getByText('確認會議紀錄').closest('a')).toBeNull()
    expect(within(section).getByText('請向設計師索取連結')).toBeInTheDocument()
    vi.useRealTimers()
  })

  it('shows the two most urgent and keeps the rest behind a count', () => {
    const todos: ClientTodo[] = Array.from({ length: 7 }, (_, index) => ({ kind: 'drawing', title: `圖 ${index + 1}`, overdue: false, token: `d${index}` }))
    render(<ClientTodos token="t" onUpdated={() => undefined} todos={todos} />)
    expect(screen.getByRole('heading', { name: '先處理這 2 件，其他不急 共 7 件' })).toBeInTheDocument()
    expect(document.querySelector('.badge--attention')).toBeNull()
    expect(screen.getAllByRole('link')).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: '還有 5 件' }))
    expect(screen.getAllByRole('link')).toHaveLength(7)
    expect(screen.getByRole('heading', { name: '待您處理 共 7 件' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '只看最急的' }))
    expect(screen.getAllByRole('link')).toHaveLength(2)
  })

  it('keeps an expired quote out of the count, in one calm place with a way to ask', () => {
    const expired: ClientTodo = { kind: 'quote', title: '報價單 第 2 版', amount: 500000, dueOn: '2026-12-16', overdue: true, token: 'q1' }
    render(<ClientTodos token="t" onUpdated={() => undefined} todos={[expired, { kind: 'needs', title: '需求清單', overdue: false, token: 'n1' }]} />)
    expect(screen.getByRole('heading', { name: '待您處理 1' })).toBeInTheDocument()
    const waiting = screen.getByRole('region', { name: '等設計師' })
    expect(waiting).toHaveTextContent('報價單 第 2 版有效期限 12/16（三）已過，要簽的話請先請設計師更新')
    expect(within(waiting).getByRole('link', { name: '先問設計師' })).toHaveAttribute('href', '/s/q1')
    expect(screen.getAllByText(/報價單 第 2 版/)).toHaveLength(1)
  })

  it('says nothing is left for the client when only the designer can move on', () => {
    render(<ClientTodos token="t" onUpdated={() => undefined} todos={[{ kind: 'payment', title: '第 1 期', amount: 300, overdue: false, token: 'p1', transferReported: true, reportedAmount: 300 }]} />)
    expect(screen.getByText('目前沒有需要您處理的事。')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: '等設計師' })).getByRole('link')).toHaveTextContent('已回報匯款 NT$ 300，等待設計師確認')
  })

  it('asks for the name once for several visits and says what was sent', async () => {
    const today = todayInTaipei()
    const visit = (id: number, title: string): ShareAppointment => ({ id, startsOn: addDays(today, id), startsAt: '', title, place: '', note: '', agreed: false, reply: null })
    const bodies: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        bodies.push(JSON.parse(String(init?.body)))
        return Promise.resolve(new Response(JSON.stringify({ kind: 'progress' }), { headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    const onUpdated = vi.fn()
    const { rerender } = render(<ClientTodos token="t" onUpdated={onUpdated} todos={[]} appointments={[visit(1, '丈量'), visit(2, '選材')]} />)
    fireEvent.click(screen.getAllByRole('button', { name: '可以到' })[0])
    expect(await screen.findByText('請先在最上面填您的姓名')).toBeInTheDocument()
    expect(screen.getByLabelText('您的姓名')).toHaveFocus()
    fireEvent.change(screen.getByLabelText('您的姓名'), { target: { value: '王太太' } })
    fireEvent.click(screen.getAllByRole('button', { name: '可以到' })[0])
    await vi.waitFor(() => expect(onUpdated).toHaveBeenCalled())
    const answered = { ...visit(1, '丈量'), reply: { status: 'ok' as const, startsOn: '', startsAt: '', message: '', by: '王太太', at: '' } }
    rerender(<ClientTodos token="t" onUpdated={onUpdated} todos={[]} appointments={[answered, visit(2, '選材')]} />)
    const [first, second] = screen.getAllByRole('listitem')
    expect(within(first).getByRole('status')).toHaveTextContent(/已告訴設計師：.*丈量，您可以到/)
    expect(within(first).getByRole('button', { name: '想改時間' })).toBeInTheDocument()
    expect(within(first).queryByRole('button', { name: '可以到' })).toBeNull()
    expect(screen.getAllByRole('status')).toHaveLength(1)
    expect(screen.getByRole('heading', { name: '待您處理 1' })).toBeInTheDocument()
    expect(screen.queryByLabelText('您的姓名')).toBeNull()
    fireEvent.click(within(second).getByRole('button', { name: '可以到' }))
    await vi.waitFor(() => expect(bodies).toHaveLength(2))
    expect(bodies.map((body) => (body as { name: string }).name)).toEqual(['王太太', '王太太'])
  })

  it('thanks the client after the new design dates were seen', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify({ kind: 'progress' }), { headers: { 'Content-Type': 'application/json' } }))))
    const onUpdated = vi.fn()
    const changes = [{ stepId: 5, name: '施工圖', from: '2026-12-28', dueOn: '2026-12-30' }]
    const { rerender } = render(<ClientTodos token="t" onUpdated={onUpdated} todos={[]} designChanges={changes} />)
    expect(screen.getByRole('heading', { name: '待您處理 1' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '知道了' }))
    await vi.waitFor(() => expect(onUpdated).toHaveBeenCalled())
    rerender(<ClientTodos token="t" onUpdated={onUpdated} todos={[]} designChanges={[]} />)
    expect(within(screen.getByRole('listitem')).getByRole('status')).toHaveTextContent('已告訴設計師您知道了')
    expect(screen.getByText('目前沒有需要您處理的事。')).toBeInTheDocument()
  })

  it('leaves a list sent back for changes to the designer', () => {
    render(<ClientTodos token="t" onUpdated={() => undefined} todos={[{ kind: 'cabinets', title: '櫃體的尺寸和材質', overdue: false, token: 'cab', asked: true }]} />)
    expect(screen.getByText('目前沒有需要您處理的事。')).toBeInTheDocument()
    const link = within(screen.getByRole('region', { name: '等設計師' })).getByRole('link')
    expect(link).toHaveTextContent('已請設計師修改櫃體表')
    expect(link).toHaveTextContent('改好會再請您確認')
    expect(link).toHaveAttribute('href', '/s/cab')
  })

  it('leaves a quote being revised to the designer, with the version the client already has', () => {
    render(<ClientTodos token="t" onUpdated={() => undefined} todos={[{ kind: 'quote', title: '報價單 第 1 版', overdue: false, token: 'q1', revising: true }]} />)
    expect(screen.getByText('目前沒有需要您處理的事。')).toBeInTheDocument()
    const link = within(screen.getByRole('region', { name: '等設計師' })).getByRole('link')
    expect(link).toHaveTextContent('設計師正在改報價第 1 版先不用簽，改好會再請您確認')
    expect(link).toHaveAttribute('href', '/s/q1')
  })

  it('lists when each selection should be decided without calling it overdue', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-09T04:00:00Z') })
    const decisions = [
      { location: '客浴', item: '地磚', by: '2027-01-08', changedFrom: '2027-01-12' },
      { location: '主臥', item: '木地板', by: '2027-01-09' },
      { location: '', item: '窗簾', by: '', changedFrom: '2027-01-20' },
    ]
    render(<ClientTodos token="t" onUpdated={() => undefined} todos={[{ kind: 'selections', title: '選材確認', count: 4, overdue: false, token: 's1', decisions }]} />)
    const link = screen.getByRole('link')
    expect(link).toHaveTextContent('4 項待選')
    expect(link).toHaveTextContent('客浴・地磚最好在 1/8（五）前決定，要先訂貨。現在可能會影響進度，請跟設計師說一聲日期改了，原本是 1/12（二）')
    expect(link).toHaveTextContent('主臥・木地板：1/9（六）前')
    expect(link).toHaveTextContent('窗簾：1/20（三）的期限取消了')
    expect(link).not.toHaveTextContent(/逾期|NT\$/)
    vi.useRealTimers()
  })

  it('points the feedback request to the feedback card without asking for a link', () => {
    render(<ClientTodos token="t" onUpdated={() => undefined} todos={[{ kind: 'feedback', title: '完工回饋', overdue: false }]} />)
    const link = screen.getByRole('link')
    expect(link).toHaveAttribute('href', '#client-feedback')
    expect(link).toHaveTextContent('留下完工回饋')
    expect(link).toHaveTextContent('有空時給我們評分與幾句話')
    expect(screen.queryByText('請向設計師索取連結')).not.toBeInTheDocument()
  })
  it('sends the client to the handover link with how many items are left', () => {
    render(<ClientTodos token="t" onUpdated={() => undefined} todos={[{ kind: 'handover', title: '交屋點交簽收', count: 3, token: 'hand', overdue: false }]} />)
    const link = screen.getByRole('link')
    expect(link).toHaveAttribute('href', '/s/hand')
    expect(link).toHaveTextContent('交屋點交簽收')
    expect(link).toHaveTextContent('還有 3 項等您確認收到')
  })
  it('points a due client supplied item to the list below', () => {
    render(<ClientTodos token="t" onUpdated={() => undefined} todos={[{ kind: 'client_item', id: 4, title: '嵌燈', count: 12, dueOn: '2026-12-16', overdue: false }]} />)
    const link = screen.getByRole('link')
    expect(link).toHaveAttribute('href', '#client-items')
    expect(link).toHaveTextContent('自備品送到工地')
    expect(link).toHaveTextContent('嵌燈 ×12')
    expect(link).toHaveTextContent('請於 12/16（三）前送到工地')
    expect(screen.queryByText('請向設計師索取連結')).toBeNull()
  })

  it('tells the client a transfer report was not confirmed', () => {
    const dismissedReport = { amount: 30000, transferredOn: '2026-12-09', reportedAt: '2026-12-09T02:00:00Z', reason: '金額不符', dismissedAt: '2026-12-11T02:00:00Z' }
    render(<ClientTodos token="t" onUpdated={() => undefined} todos={[{ kind: 'payment', title: '第 1 期', amount: 300000, dueOn: '2026-12-18', overdue: false, token: 'p1', dismissedReport }]} />)
    expect(screen.getByRole('link')).toHaveTextContent('設計師尚未確認您 12/9 回報的 NT$ 30,000：金額不符，可打開重新回報')
  })

  it('shows a reported transfer as waiting for the designer instead of a deadline', () => {
    render(<ClientTodos token="t" onUpdated={() => undefined} todos={[{ kind: 'payment', title: '第 1 期', amount: 300000, dueOn: '2026-12-08', overdue: false, token: 'p1', transferReported: true, reportedAmount: 300000 }]} />)
    const link = screen.getByRole('link')
    expect(link).toHaveTextContent('已回報匯款 NT$ 300,000，等待設計師確認')
    expect(link).not.toHaveTextContent('付款期限')
  })
  it('keeps the deadline and the remaining amount after a partial transfer report', () => {
    render(<ClientTodos token="t" onUpdated={() => undefined} todos={[{ kind: 'payment', title: '第 1 期', amount: 98700, dueOn: '2026-12-08', overdue: true, token: 'p1', transferReported: true, reportedAmount: 50000 }]} />)
    const link = screen.getByRole('link')
    expect(link).toHaveTextContent('已回報匯款 NT$ 50,000，等待設計師確認')
    expect(link).toHaveTextContent('尚差 NT$ 48,700・付款期限 12/8（二），日期已過')
    expect(link.querySelector('.group__aside')).toHaveTextContent('NT$ 48,700')
  })
  it('writes a reducing change order as 減少 instead of a negative amount', () => {
    render(<ClientTodos token="t" onUpdated={() => undefined} todos={[{ kind: 'change_order', title: '#1 客房改不鋪地板', amount: -14000, overdue: false, token: 'c1' }]} />)
    const aside = screen.getByRole('link').querySelector('.group__aside')
    expect(aside).toHaveTextContent('減少 NT$ 14,000')
    expect(aside).not.toHaveTextContent('-NT$')
  })
  it('links an issued settlement to its confirmation page', () => {
    render(<ClientTodos token="t" onUpdated={() => undefined} todos={[{ kind: 'settlement', title: '結算單 第 1 版', amount: 40000, overdue: false, token: 'st1' }]} />)
    const link = screen.getByRole('link')
    expect(link).toHaveAttribute('href', '/s/st1')
    expect(link).toHaveTextContent('確認結算單')
    expect(link).toHaveTextContent('結算單 第 1 版')
    expect(link).toHaveTextContent('NT$ 40,000')
  })
  it('lets the client mark a designer task done with a short reply', async () => {
    const calls: { url: string; body: unknown }[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        calls.push({ url: String(input), body: JSON.parse(String(init?.body)) })
        return Promise.resolve(new Response(JSON.stringify({ kind: 'progress' }), { headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    const onUpdated = vi.fn()
    render(<ClientTodos token="tok" onUpdated={onUpdated} todos={[{ kind: 'task', id: 7, title: '請挑選浴室磁磚花色', dueOn: '2026-12-04', overdue: true }]} />)
    const section = screen.getByRole('region', { name: /待您處理/ })
    expect(section).toHaveTextContent('設計師請您')
    expect(section).toHaveTextContent('請挑選浴室磁磚花色')
    expect(section).toHaveTextContent('請於 12/4（五）前完成，日期已過')
    expect(section).not.toHaveTextContent('請向設計師索取連結')
    expect(within(section).queryByRole('link')).toBeNull()

    fireEvent.click(within(section).getByRole('button', { name: '我完成了' }))
    fireEvent.click(within(section).getByRole('button', { name: '送出，我完成了' }))
    expect(await within(section).findByText('請先在最上面填您的姓名')).toBeInTheDocument()
    fireEvent.change(within(section).getByLabelText('您的姓名'), { target: { value: '王太太' } })
    fireEvent.change(within(section).getByLabelText('想跟設計師說的話（選填）'), { target: { value: ' 選 B 款 ' } })
    fireEvent.click(within(section).getByRole('button', { name: '送出，我完成了' }))
    await vi.waitFor(() => expect(onUpdated).toHaveBeenCalled())
    expect(calls).toEqual([{ url: '/api/share/tok/todos/7/done', body: { name: '王太太', reply: '選 B 款', photoIds: [] } }])
  })

  it('attaches photos to 我完成了 through the progress link upload', async () => {
    const bodies: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input) === '/api/share/tok/photos') {
          expect(init?.body).toBeInstanceOf(FormData)
          return Promise.resolve(new Response(JSON.stringify({ id: 41 }), { status: 201, headers: { 'Content-Type': 'application/json' } }))
        }
        bodies.push(JSON.parse(String(init?.body)))
        return Promise.resolve(new Response(JSON.stringify({ kind: 'progress' }), { headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    const onUpdated = vi.fn()
    render(<ClientTodos token="tok" onUpdated={onUpdated} todos={[{ kind: 'task', id: 7, title: '請挑選浴室磁磚花色', overdue: false }]} />)
    fireEvent.click(screen.getByRole('button', { name: '我完成了' }))
    const tile = new File(['jpg'], 'tile.jpg', { type: 'image/jpeg' })
    fireEvent.change(screen.getByLabelText('附照片（選填，最多 3 張）'), { target: { files: [tile] } })
    expect(await screen.findByAltText('請挑選浴室磁磚花色 的照片')).toHaveAttribute('src', expect.stringContaining('/api/share/tok/photos/41'))
    fireEvent.change(screen.getByLabelText('您的姓名'), { target: { value: '王太太' } })
    fireEvent.click(screen.getByRole('button', { name: '送出，我完成了' }))
    await vi.waitFor(() => expect(onUpdated).toHaveBeenCalled())
    expect(bodies).toEqual([{ name: '王太太', reply: '', photoIds: [41] }])
  })

  it('keeps tasks the client finished as 已完成 without counting them', () => {
    const doneTasks = [{ id: 9, title: '確認冷氣位置', doneOn: '2026-12-15', photoIds: [41], acked: false, ackNote: '' }]
    render(<ClientTodos token="tok" onUpdated={() => undefined} todos={[]} doneTasks={doneTasks} />)
    const section = screen.getByRole('region', { name: /待您處理/ })
    expect(section.querySelector('.badge')).toBeNull()
    expect(section).toHaveTextContent('確認冷氣位置')
    expect(section).toHaveTextContent('已完成 12/15')
    expect(within(section).queryByRole('button')).toBeNull()
    expect(within(section).getByRole('link')).toHaveAttribute('href', '/api/share/tok/photos/41')
    expect(section).not.toHaveTextContent('設計師已收到')
  })

  it('shows the designer acknowledgement under a finished task', () => {
    const doneTasks = [
      { id: 9, title: '確認冷氣位置', doneOn: '2026-12-15', photoIds: [], acked: true, ackNote: 'B 款下週叫貨' },
      { id: 10, title: '挑磁磚', doneOn: '2026-12-15', photoIds: [], acked: true, ackNote: '' },
    ]
    render(<ClientTodos token="tok" onUpdated={() => undefined} todos={[]} doneTasks={doneTasks} />)
    const section = screen.getByRole('region', { name: /待您處理/ })
    expect(within(section).getByText('設計師已收到：B 款下週叫貨')).toBeTruthy()
    expect(within(section).getByText('設計師已收到')).toBeTruthy()
  })
})
