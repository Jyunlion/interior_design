import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CrewIssue, CrewIssueFix } from '../../api/types.ts'
import CaseCrewIssues from './CaseCrewIssues.tsx'

const open: CrewIssue = {
  id: 4,
  caseId: 7,
  crewAssignmentId: 9,
  trade: '水電',
  crewName: '阿明',
  reporter: '阿明',
  description: '浴室牆內漏水',
  waiting: true,
  status: 'open',
  reply: '',
  todoId: null,
  todoDone: false,
  changeOrderId: null,
  changeOrderNumber: 0,
  changeOrderStatus: '',
  createdAt: '2026-12-13T02:00:00Z',
  handledAt: null,
  lineSentAt: null,
  photoIds: [5],
}

const decided: CrewIssue = { ...open, status: 'handled', waiting: false, changeOrderId: 22, changeOrderNumber: 1, changeOrderStatus: 'approved', resultUntold: true, payOffer: { agreedPay: 88000, added: 3000 } }

const withdrawn: CrewIssue = { ...open, id: 3, description: '看錯圖', status: 'withdrawn', photoIds: [] }

function json(body: unknown) {
  return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
}

function stubApi(issues: CrewIssue[], handled: Partial<CrewIssue> = {}) {
  const calls: { url: string; body?: unknown }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/cases/7/crew-issues')) {
        return json(issues)
      }
      calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined })
      return url.endsWith('/link') ? json({ token: 'crewtoken' }) : json({ ...open, status: 'handled', ...handled })
    }),
  )
  return calls
}

async function choose(label: string) {
  fireEvent.click(await screen.findByRole('button', { name: /^更多/ }))
  fireEvent.click(screen.getByRole('menuitem', { name: label }))
}

function renderIssues(props: { onChanged?: () => void; onFixChanged?: () => void; onTodosAdded?: () => void } = {}) {
  return render(
    <MemoryRouter>
      <CaseCrewIssues caseId={7} caseName="林宅" {...props} />
    </MemoryRouter>,
  )
}

describe('CaseCrewIssues', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('renders nothing when no crew reported a problem', async () => {
    stubApi([])
    const { container } = renderIssues()
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })

  it('shows open reports first and folds the withdrawn one without actions', async () => {
    stubApi([open, withdrawn])
    renderIssues()
    expect(await screen.findAllByText('水電・阿明')).toHaveLength(2)
    expect(screen.getByText('（1 件待處理）')).toBeInTheDocument()
    expect(screen.getByText('停下來等你')).toBeInTheDocument()
    expect(screen.getByText('已處理 1 件')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: '回覆師傅' })).toHaveLength(1)
  })

  it('saves a reply, then offers to send it on LINE', async () => {
    const calls = stubApi([open], { reply: '往左移 10 公分' })
    const onChanged = vi.fn()
    renderIssues({ onChanged })
    fireEvent.click(await screen.findByRole('button', { name: '回覆師傅' }))
    fireEvent.click(screen.getByRole('button', { name: '存回覆' }))
    expect(screen.getByText('請寫給師傅的回覆')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('回覆師傅'), { target: { value: '往左移 10 公分' } })
    fireEvent.click(screen.getByRole('button', { name: '存回覆' }))
    expect(await screen.findByText('傳 LINE 告訴師傅')).toBeInTheDocument()
    expect(calls).toEqual([
      { url: '/api/crew-issues/4/reply', body: { reply: '往左移 10 公分' } },
      { url: '/api/schedule/9/link', body: undefined },
    ])
    expect(screen.getByText('已回覆：往左移 10 公分')).toBeInTheDocument()
    expect(onChanged).toHaveBeenCalled()
  })

  const extra: CrewIssue = { ...open, description: '排水管爛掉，追加 6000', asksExtra: true, extraTotal: 6000 }

  async function replyTo(issue: CrewIssue, updates: Partial<CrewIssue>[]) {
    const calls: string[] = []
    let current = issue
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/cases/7/crew-issues')) {
        return json([issue])
      }
      calls.push(url)
      if (url.endsWith('/link')) {
        return json({ token: 'crewtoken' })
      }
      current = { ...current, ...updates.shift() }
      return json(current)
    }))
    renderIssues()
    fireEvent.click(await screen.findByRole('button', { name: '回覆師傅' }))
    fireEvent.change(screen.getByLabelText('回覆師傅'), { target: { value: '可以換' } })
    fireEvent.click(screen.getByRole('button', { name: '存回覆' }))
    return { calls, asked: await screen.findByRole('group', { name: '師傅要加錢' }) }
  }

  it('shows the change order right on the card when the crew asks for more money, next to one main button', async () => {
    const calls = stubApi([extra], { changeOrderId: 21, changeOrderNumber: 2, changeOrderStatus: 'draft' })
    renderIssues()
    const convert = await screen.findByRole('button', { name: '轉成變更單' })
    expect(convert.parentElement).toHaveTextContent(/阿明要加 NT\$ 6,000/)
    expect(document.querySelectorAll('.button--primary')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: /^更多/ }))
    expect(screen.queryByRole('menuitem', { name: '轉成變更單草稿' })).toBeNull()
    fireEvent.click(convert)
    expect(await screen.findByText('變更單 #2：草稿還沒傳給業主')).toBeInTheDocument()
    expect(calls[0].url).toBe('/api/crew-issues/4/change-order')
  })

  it('leaves the change order in the menu when nobody asks for money', async () => {
    stubApi([open])
    renderIssues()
    await screen.findByRole('button', { name: '回覆師傅' })
    expect(screen.queryByRole('button', { name: '轉成變更單' })).toBeNull()
  })

  it('asks whether the client signs for the extra right after the reply, and turns it into a change order in one tap', async () => {
    const { calls, asked } = await replyTo(extra, [{ status: 'handled', reply: '可以換' }, { changeOrderId: 21, changeOrderNumber: 2, changeOrderStatus: 'draft' }])
    expect(asked).toHaveTextContent(/阿明要加 NT\$ 6,000，要請業主簽變更單嗎？/)
    expect(screen.queryByText('傳 LINE 告訴師傅')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '開變更單' }))
    expect(await screen.findByText('變更單草稿開好了，先告訴師傅')).toBeInTheDocument()
    const line = screen.getByRole('link', { name: 'LINE 傳給水電師傅' })
    expect(decodeURIComponent(line.getAttribute('href') ?? '')).toContain('可以換\n要加的錢我先問業主')
    expect(calls).toEqual(['/api/crew-issues/4/reply', '/api/crew-issues/4/change-order', '/api/schedule/9/link'])
  })

  it('goes on to LINE without a change order when the designer says not now', async () => {
    const { calls } = await replyTo(extra, [{ status: 'handled', reply: '可以換' }])
    fireEvent.click(screen.getByRole('button', { name: '先不開' }))
    const line = await screen.findByRole('link', { name: /^LINE 傳給.+師傅$/ })
    expect(decodeURIComponent(line.getAttribute('href') ?? '')).not.toContain('問業主')
    expect(calls).toEqual(['/api/crew-issues/4/reply', '/api/schedule/9/link'])
  })

  const taken: CrewIssue = {
    ...open, trade: '木作', crewName: '老林', reporter: '老林', description: '出線盒歪了', takenOverFrom: '水電',
    fixers: [
      { assignmentId: 12, trade: '水電', crewName: '老陳', startsOn: '2026-12-05', endsOn: '2026-12-08' },
      { assignmentId: 11, trade: '水電', crewName: '阿昌', startsOn: '2026-12-01', endsOn: '2026-12-03' },
    ],
  }
  const fix: CrewIssueFix = { assignmentId: 12, trade: '水電', crewName: '老陳', state: 'unsent', note: '木作進場時看到：出線盒歪了', askedAt: '2026-12-13T03:00:00Z', sentAt: null, reportedAt: null, doneAt: null }
  const asked = (extra: Partial<CrewIssueFix> = {}): CrewIssue => ({ ...taken, status: 'handled', fix: { ...fix, ...extra } })

  it('asks the crew who did the previous work back with one tap and goes straight to LINE', async () => {
    const calls = stubApi([taken], asked())
    const onFixChanged = vi.fn()
    renderIssues({ onFixChanged })
    fireEvent.click(await screen.findByRole('button', { name: '請水電 老陳回來改' }))
    const line = await screen.findByRole('link', { name: /^LINE 傳給.+師傅$/ })
    expect(decodeURIComponent(line.getAttribute('href') ?? '')).toContain('老陳師傅您好，「林宅」水電還有地方要麻煩補做：\n木作進場時看到：出線盒歪了\n照片在連結裡')
    expect(calls).toEqual([
      { url: '/api/crew-issues/4/fix', body: { assignmentId: 12 } },
      { url: '/api/schedule/12/link', body: undefined },
    ])
    expect(screen.getByText('還沒傳給水電')).toBeInTheDocument()
    expect(onFixChanged).toHaveBeenCalledOnce()
  })

  it('offers an earlier crew of the same trade in the menu, with the days they were there', async () => {
    const calls = stubApi([taken], asked({ assignmentId: 11, crewName: '阿昌' }))
    renderIssues()
    await choose('請水電 阿昌回來改（12/1 進場）')
    await screen.findByRole('link', { name: /^LINE 傳給.+師傅$/ })
    expect(calls[0]).toEqual({ url: '/api/crew-issues/4/fix', body: { assignmentId: 11 } })
  })

  it('counts a fix somebody else has to do apart from what the designer has to do', async () => {
    stubApi([asked({ state: 'waiting', sentAt: '2026-12-13T03:00:00Z', neededOn: '2026-12-13' })])
    renderIssues()
    expect(await screen.findByText('（1 件等師傅回來改）')).toBeInTheDocument()
    expect(screen.getByText(/^水電 老陳還沒回報改好，木作在場等。/)).toHaveClass('notice--warning')
    expect(screen.getByRole('button', { name: 'LINE 再問水電師傅' })).toBeInTheDocument()
  })

  it('confirms the reported fix and offers to tell the crew that was waiting', async () => {
    const calls = stubApi([asked({ state: 'reported', sentAt: '2026-12-13T03:00:00Z', reportedAt: '2026-12-14T03:00:00Z' })], asked({ state: 'done', doneAt: '2026-12-14T04:00:00Z' }))
    renderIssues()
    expect(await screen.findByRole('link', { name: '看師傅拍的照片 ›' })).toHaveAttribute('href', expect.stringContaining('schedule-12'))
    expect(screen.getByRole('button', { name: '還沒改好' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '看過了，改好了' }))
    const line = await screen.findByRole('link', { name: /^LINE 傳給.+師傅$/ })
    expect(decodeURIComponent(line.getAttribute('href') ?? '')).toContain('您回報的「出線盒歪了」：水電師傅改好了，可以繼續做。')
    expect(calls.map(({ url }) => url)).toEqual(['/api/crew-issues/4/fix/done', '/api/schedule/9/link'])
  })

  it('calls the fix off from the menu', async () => {
    const calls = stubApi([asked()], { ...taken, status: 'open' })
    renderIssues()
    await choose('不用水電改了')
    expect(await screen.findByRole('button', { name: '請水電 老陳回來改' })).toBeInTheDocument()
    expect(calls).toEqual([{ url: '/api/crew-issues/4/fix/cancel', body: undefined }])
  })

  it('links to the change-order draft it created and stops offering another', async () => {
    const calls = stubApi([open], { changeOrderId: 21, changeOrderNumber: 2, changeOrderStatus: 'draft' })
    renderIssues()
    await choose('轉成變更單草稿')
    expect(await screen.findByText('變更單 #2：草稿還沒傳給業主')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '看變更單' })).toHaveAttribute('href', '/change-orders/21')
    expect(calls[0].url).toBe('/api/crew-issues/4/change-order')
    fireEvent.click(await screen.findByRole('button', { name: '完成' }))
    fireEvent.click(screen.getByRole('button', { name: /^更多/ }))
    expect(screen.queryByRole('menuitem', { name: '轉成變更單草稿' })).toBeNull()
  })

  it('keeps an unsent draft and an untold decision out of the collapsed list', async () => {
    const draft: CrewIssue = { ...open, status: 'handled', changeOrderId: 21, changeOrderNumber: 2, changeOrderStatus: 'draft' }
    const untold: CrewIssue = { ...draft, id: 5, description: '插座位置', changeOrderId: 22, changeOrderStatus: 'approved', resultUntold: true }
    const told: CrewIssue = { ...untold, id: 6, resultUntold: false }
    const parked: CrewIssue = { ...draft, id: 7, changeOrderParked: true }
    const calls = stubApi([draft, untold, told, parked], { ...untold, resultUntold: false })
    renderIssues()
    expect(await screen.findByText('（2 件待處理）')).toBeInTheDocument()
    expect(screen.getByText('草稿還沒傳')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '下一件問題' }))
    expect(screen.getByText('還沒告訴師傅')).toBeInTheDocument()
    expect(screen.getByText('已處理 2 件')).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: /^更多/ })[0])
    fireEvent.click(screen.getByRole('menuitem', { name: '不用通知' }))
    expect(await screen.findByText('（1 件待處理）')).toBeInTheDocument()
    expect(calls[0].url).toBe('/api/crew-issues/5/dismiss-result')
  })

  it('shows one report at a time, the crew standing still first, and goes on to the next once one is answered', async () => {
    const calm: CrewIssue = { ...open, id: 8, description: '門框色號要用哪個', waiting: false }
    stubApi([calm, open], { reply: '往左移 10 公分' })
    renderIssues()
    expect(await screen.findByText('浴室牆內漏水')).toBeInTheDocument()
    expect(screen.queryByText('門框色號要用哪個')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '回覆師傅' }))
    fireEvent.change(screen.getByLabelText('回覆師傅'), { target: { value: '往左移 10 公分' } })
    fireEvent.click(screen.getByRole('button', { name: '存回覆' }))
    fireEvent.click(await screen.findByRole('button', { name: '下一件 ›' }))
    expect(screen.getByText('門框色號要用哪個')).toBeInTheDocument()
    expect(screen.getByText('（1 件待處理）')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '上一件問題' }))
    expect(screen.getByText('已回覆：往左移 10 公分')).toBeInTheDocument()
  })

  it('refreshes the case todos after turning a report into one', async () => {
    stubApi([open], { todoId: 31 })
    const onTodosAdded = vi.fn()
    renderIssues({ onTodosAdded })
    await choose('轉成待辦')
    expect(await screen.findByText('已加入待辦')).toBeInTheDocument()
    expect(onTodosAdded).toHaveBeenCalledTimes(1)
  })

  it('changes the pay and tells the crew the result in one message', async () => {
    const calls = stubApi([decided])
    renderIssues()
    fireEvent.click(await screen.findByRole('button', { name: 'LINE 告訴師傅' }))
    expect(await screen.findByLabelText('新的議定工錢（水電）')).toHaveValue('91000')
    expect(calls).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: '改工錢並告訴師傅' }))
    const line = await screen.findByRole('link', { name: /^LINE 傳給.+師傅$/ })
    expect(calls[0]).toEqual({ url: '/api/schedule/9/agreed-pay', body: { agreedPay: 91000, extras: [{ issueId: 4, included: true }] } })
    const message = decodeURIComponent(line.getAttribute('href') ?? '')
    expect(message).toContain('業主同意變更了')
    expect(message).toContain('工錢加 NT$ 3,000，議定工錢改為 NT$ 91,000')
  })
})
