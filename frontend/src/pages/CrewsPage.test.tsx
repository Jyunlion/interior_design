import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CrewContact, CrewContactDetail, CrewRecord } from '../api/types.ts'
import CrewRecordPanel from '../components/crews/CrewRecordPanel.tsx'
import CrewsPage from './CrewsPage.tsx'

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const ming: CrewContact = { id: 1, name: '阿明', trades: ['水電', '冷氣'], phone: '0912-345-678', lineId: 'aming', note: '週日不接', aliases: [], lastWorkedOn: '2026-12-11', caseCount: 2 }
const noRecord: CrewRecord = { jobs: 0, kept: 0, asked: 0, reworks: 0, defects: 0, failedRechecks: 0, lastMemo: '', lastMemoCase: '', cases: [] }
const chen: CrewContact = { id: 2, name: '陳師傅', trades: [], phone: '', lineId: '', note: '', aliases: [], lastWorkedOn: '', caseCount: 0 }

function stubScroll(): Element[] {
  const scrolled: Element[] = []
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this)
  }
  return scrolled
}

describe('CrewsPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
  })

  it('groups crews by trade with call and LINE actions, and imports from the schedule', async () => {
    const requests: string[] = []
    let contacts: CrewContact[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        requests.push(`${init?.method ?? 'GET'} ${String(input)}`)
        if (String(input).endsWith('/import')) {
          contacts = [{ ...ming, lastWorkedOn: '2020-01-06' }, chen]
          return Promise.resolve(jsonResponse({ imported: 2, payeeCandidates: [] }))
        }
        return Promise.resolve(jsonResponse(String(input).endsWith('/crew-book') ? [] : contacts))
      }),
    )
    render(
      <MemoryRouter>
        <CrewsPage />
      </MemoryRouter>,
    )
    expect(await screen.findByText(/通訊錄還是空的/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '匯入排過工的' }))
    expect(await screen.findByText('已從排程匯入 2 位師傅')).toBeInTheDocument()
    expect(requests).toContain('POST /api/crew-contacts/import')

    const idle = await screen.findByRole('region', { name: '水電' })
    expect(within(idle).getByRole('link', { name: '撥打給阿明' })).toHaveAttribute('href', 'tel:0912345678')
    expect(within(screen.getByRole('region', { name: '未分類' })).getByText('還沒排過工')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '冷氣 1' }))
    expect(within(screen.getByRole('region', { name: '冷氣' })).getByRole('link', { name: '阿明' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: '未分類' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '全部 2' }))
    fireEvent.change(screen.getByLabelText('搜尋師傅'), { target: { value: '陳' } })
    const found = screen.getByRole('region', { name: '找到的師傅' })
    expect(within(found).getAllByRole('listitem')).toHaveLength(1)
    expect(within(found).getByRole('link', { name: '陳師傅' })).toHaveAttribute('href', '/crews/2')

    fireEvent.click(screen.getByRole('button', { name: '匯入排過工的' }))
    await vi.waitFor(() => expect(requests.filter((request) => request.endsWith('/import'))).toHaveLength(2))
  })

  it('shows where each crew is, what is unpaid, and keeps the list when that cannot be read', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-16T04:00:00Z') })
    let bookWorks = true
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        if (!String(input).endsWith('/crew-book')) {
          return Promise.resolve(jsonResponse([ming, chen]))
        }
        return Promise.resolve(
          bookWorks
            ? jsonResponse([{ contactId: 1, unpaid: 5700, lastCase: '林辦公室', visits: [{ id: 4, caseId: 7, caseName: '王宅', trade: '水電', startsOn: '2026-12-15', endsOn: '2026-12-18', confirmed: true }] }])
            : jsonResponse({ message: '壞了' }, 500),
        )
      }),
    )
    const page = (
      <MemoryRouter>
        <CrewsPage />
      </MemoryRouter>
    )
    try {
      const { unmount } = render(page)
      const recent = await screen.findByRole('region', { name: '最近合作' })
      expect(await within(recent).findByText('在 王宅，到 12/18（五）')).toBeInTheDocument()
      expect(within(recent).getByText('NT$ 5,700')).toBeInTheDocument()
      unmount()
      bookWorks = false
      render(page)
      expect(await screen.findByText('現在讀不到誰有空和未付的錢')).toBeInTheDocument()
      expect(await screen.findByText('最近 12/11（五）')).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('draws the two weeks only for the booked, and folds the trades of a long book', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-16T04:00:00Z') })
    const book = [
      { contactId: 1, unpaid: 0, lastCase: '', visits: [{ id: 4, caseId: 7, caseName: '王宅', trade: '水電', startsOn: '2026-12-20', endsOn: '2026-12-22', confirmed: true }] },
      { contactId: 11, unpaid: 5700, lastCase: '', visits: [{ id: 5, caseId: 8, caseName: '林宅', trade: '木作', startsOn: '2027-01-14', endsOn: '2027-01-15', confirmed: true }] },
    ]
    const contacts = [ming, ...Array.from({ length: 11 }, (_, i) => ({ ...chen, id: i + 11, name: `木作${i + 1}`, trades: ['木作'], phone: '0911' }))]
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(String(input).endsWith('/crew-book') ? book : contacts))))
    try {
      const { container } = render(
        <MemoryRouter>
          <CrewsPage />
        </MemoryRouter>,
      )
      await vi.waitFor(() => expect(container.querySelectorAll('.weeks-tape')).toHaveLength(1))
      expect(within(screen.getByRole('region', { name: '最近合作' })).getByText('12/20（日）進 王宅')).toBeInTheDocument()
      const wood = screen.getByRole('region', { name: '木作' })
      const fold = wood.querySelector('details')!
      expect(fold.open).toBe(false)
      expect(fold.querySelector('summary')).toHaveTextContent('木作未付 NT$ 5,700今天 11 位都沒排')
      const booked = within(wood).getByRole('link', { name: '木作1', hidden: true }).closest('li')!
      expect(booked).toHaveTextContent('未付 NT$ 5,7001/14（四）進 林宅')
      expect(within(booked).getByRole('link', { name: '撥打給木作1', hidden: true })).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('creates a crew with trades split from one field', async () => {
    const posted: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') {
          posted.push(JSON.parse(String(init.body)))
          return Promise.resolve(jsonResponse(ming, 201))
        }
        return Promise.resolve(jsonResponse([]))
      }),
    )
    render(
      <MemoryRouter>
        <CrewsPage />
      </MemoryRouter>,
    )
    fireEvent.click(await screen.findByRole('button', { name: '＋ 新增師傅' }))
    fireEvent.change(screen.getByLabelText('師傅'), { target: { value: '阿明' } })
    fireEvent.change(screen.getByLabelText('工種'), { target: { value: '水電、冷氣' } })
    fireEvent.change(screen.getByLabelText('LINE ID'), { target: { value: 'aming' } })
    fireEvent.click(screen.getByRole('button', { name: '加入通訊錄' }))
    await vi.waitFor(() => expect(posted).toHaveLength(1))
    expect(posted[0]).toEqual({ name: '阿明', trades: ['水電', '冷氣'], phone: '', lineId: 'aming', note: '', aliases: [] })
  })

  it('offers expense payees that are not in the directory after importing', async () => {
    const posted: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input).endsWith('/import')) {
          return Promise.resolve(jsonResponse({ imported: 0, payeeCandidates: [{ payee: '水電阿明', count: 2, trades: ['水電'] }] }))
        }
        if (init?.method === 'POST') {
          posted.push(JSON.parse(String(init.body)))
          return Promise.resolve(jsonResponse(ming, 201))
        }
        return Promise.resolve(jsonResponse([]))
      }),
    )
    render(
      <MemoryRouter>
        <CrewsPage />
      </MemoryRouter>,
    )
    fireEvent.click(await screen.findByRole('button', { name: '匯入排過工的' }))
    expect(await screen.findByText(/排程裡沒有新的師傅/)).toBeInTheDocument()
    const payees = screen.getByRole('region', { name: '支出裡的付款對象' })
    expect(within(payees).getByText('2 筆支出・水電')).toBeInTheDocument()
    fireEvent.click(within(payees).getByRole('button', { name: '把水電阿明加入通訊錄' }))
    await vi.waitFor(() => expect(posted).toEqual([{ name: '水電阿明', trades: ['水電'], phone: '', lineId: '', note: '', aliases: [] }]))
    await vi.waitFor(() => expect(screen.queryByRole('region', { name: '支出裡的付款對象' })).toBeNull())
  })

  it('says everyone is imported when the schedule and expenses have no one new', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(String(input).endsWith('/import') ? { imported: 0, payeeCandidates: [] } : []))),
    )
    render(
      <MemoryRouter>
        <CrewsPage />
      </MemoryRouter>,
    )
    fireEvent.click(await screen.findByRole('button', { name: '匯入排過工的' }))
    expect(await screen.findByText('排程和支出裡的付款對象都已經在通訊錄了')).toBeInTheDocument()
  })
})

describe('one crew member', () => {
  it('shows only the case of the picked visit, and all of them again on a second tap', () => {
    const jobOf = (id: number, startsOn: string, rework = false) => ({ id, trade: '水電', startsOn, endsOn: startsOn, reported: true, dates: 'kept' as const, rework, agreedPay: null, dayRate: null, workerDays: 0, memo: '' })
    const caseOf = (caseId: number, caseName: string, ...jobs: ReturnType<typeof jobOf>[]) => ({ caseId, caseName, jobs, defects: 0, failedRechecks: 0, defectsShared: false })
    const record = { ...noRecord, jobs: 3, cases: [caseOf(7, '王宅', jobOf(4, '2026-11-01')), caseOf(8, '林宅', jobOf(5, '2026-10-01', true), jobOf(6, '2026-09-01'))] }
    render(
      <MemoryRouter>
        <CrewRecordPanel name="阿明" record={record} today="2026-12-01" onChanged={() => undefined} />
      </MemoryRouter>,
    )
    const cases = () => screen.getAllByRole('link').map((link) => link.querySelector('.group__title')?.textContent)
    expect(cases()).toEqual(['王宅', '林宅'])
    const rework = screen.getByRole('button', { name: /林宅 水電 10\/1.*：補做/ })
    fireEvent.click(rework)
    expect(cases()).toEqual(['林宅'])
    fireEvent.click(rework)
    expect(cases()).toEqual(['王宅', '林宅'])
  })

  it('offers one private line per case, about the latest visit, and keeps the ones already written', () => {
    const jobOf = (id: number, startsOn: string, memo = '') => ({ id, trade: '水電', startsOn, endsOn: startsOn, reported: true, dates: 'kept' as const, rework: false, agreedPay: null, dayRate: null, workerDays: 0, memo })
    const caseOf = (caseId: number, caseName: string, ...jobs: ReturnType<typeof jobOf>[]) => ({ caseId, caseName, jobs, defects: 0, failedRechecks: 0, defectsShared: false })
    const record = { ...noRecord, jobs: 7, cases: [caseOf(7, '王宅', jobOf(1, '2026-10-01'), jobOf(3, '2026-11-01'), jobOf(2, '2026-10-20')), caseOf(8, '林宅', jobOf(4, '2026-09-01', '收邊細'), jobOf(5, '2026-09-20')), caseOf(9, '陳宅', jobOf(6, '2026-08-20', '會準時'), jobOf(7, '2026-08-01'))] }
    render(
      <MemoryRouter>
        <CrewRecordPanel name="阿明" record={record} today="2026-12-01" onChanged={() => undefined} />
      </MemoryRouter>,
    )
    expect(screen.getAllByRole('button', { name: /記一句/ }).map((button) => button.getAttribute('aria-label'))).toEqual(['＋ 記一句：王宅 水電', '＋ 記一句：林宅 水電'])
    expect(screen.getAllByRole('button', { name: /改這句/ }).map((button) => button.getAttribute('aria-label'))).toEqual(['改這句：林宅 水電', '改這句：陳宅 水電'])
  })

  afterEach(() => vi.unstubAllGlobals())

  it('shows past work and money paid to the crew', async () => {
    const detail: CrewContactDetail = {
      contact: ming,
      assignments: [
        { id: 5, caseId: 8, caseName: '林辦公室', trade: '冷氣', startsOn: '2099-12-11', endsOn: '2099-12-11', doneAt: null, archived: false, confirmed: false },
        { id: 4, caseId: 7, caseName: '王宅', trade: '水電', startsOn: '2026-11-01', endsOn: '2026-11-03', doneAt: '2026-11-03T09:00:00Z', archived: false, confirmed: true },
      ],
      payments: [{ caseId: 7, caseName: '王宅', paid: 30000, unpaid: 5000 }],
      paidTotal: 30000,
      unpaidTotal: 5000,
      payeeSuggestions: [],
      lastPays: [
        { amount: 65000, trade: '水電', caseId: 7, caseName: '王宅', startsOn: '2026-11-01' },
        { amount: 30000, trade: '泥作', caseId: 9, caseName: '陳宅', startsOn: '2026-09-15' },
      ],
      workPhotos: [{ photoId: 91, caseName: '王宅', trade: '水電', takenOn: '2026-11-02' }],
      record: {
        ...noRecord,
        jobs: 1,
        kept: 1,
        cases: [{ caseId: 7, caseName: '王宅', defects: 0, failedRechecks: 0, defectsShared: false, jobs: [{ id: 4, trade: '水電', startsOn: '2026-11-01', endsOn: '2026-11-03', reported: true, dates: 'kept', rework: false, agreedPay: 65000, dayRate: null, workerDays: 0, memo: '收邊細' }] }],
      },
      recentPaid: [{ expenseId: 3, caseId: 7, caseName: '王宅', payee: '阿明', trade: '水電', amount: 30000, spentOn: '2026-12-01', paidOn: '2026-12-10', note: '' }],
      claims: [
        { id: 21, caseId: 8, caseName: '林辦公室', crewAssignmentId: 31, crewName: '阿明', claimant: '阿明', resubmitted: false, trade: '冷氣', amount: 12000, description: '室內機安裝', status: 'pending', returnReason: '', createdAt: '2026-12-12T02:00:00Z' },
        { id: 20, caseId: 7, caseName: '王宅', crewAssignmentId: 30, crewName: '阿明', claimant: '阿明', resubmitted: true, trade: '水電', amount: 800, description: '材料代墊', status: 'returned', returnReason: '已含在第一期', createdAt: '2026-12-01T02:00:00Z' },
        { id: 19, caseId: 7, caseName: '王宅', crewAssignmentId: 30, crewName: '', claimant: '阿明', resubmitted: false, trade: '水電', amount: 30000, description: '第一期', status: 'paid', returnReason: '', createdAt: '2026-11-30T02:00:00Z' },
      ],
      statementToken: '',
      statementOpens: { firstOpenedAt: null, lastOpenedAt: null, openCount: 0 },
      latestStatementReply: null,
      scheduleToken: '',
      scheduleLastOpenedAt: null,
    }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse(detail))))
    render(
      <MemoryRouter initialEntries={['/crews/1']}>
        <Routes>
          <Route path="/crews/:crewId?" element={<CrewsPage />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(await screen.findByRole('heading', { name: '阿明' })).toBeInTheDocument()
    expect(screen.getByText('週日不接')).toBeInTheDocument()
    const lastPays = within(screen.getByRole('list', { name: '上次議定工錢' })).getAllByRole('listitem')
    expect(lastPays.map((item) => item.textContent)).toEqual(['水電 上次議定 NT$ 65,000（王宅 11/1）', '泥作 上次議定 NT$ 30,000（陳宅 9/15）'])
    const ahead = screen.getByRole('region', { name: '接下來的行程' })
    expect(within(ahead).getByRole('link', { name: /林辦公室/ })).toHaveTextContent('還沒確認')
    expect(within(screen.getByRole('region', { name: '師傅的施工照片' })).getByRole('button', { name: '看大圖：王宅 水電 第 1 張' })).toBeInTheDocument()
    const history = screen.getByRole('region', { name: '合作紀錄' })
    expect(within(history).getByText('合作 1 案，做過 1 次')).toBeInTheDocument()
    const dot = within(history).getByRole('button', { name: /王宅 水電 11\/1.*：準時/ })
    expect(within(history).getByText('準時 1')).toBeInTheDocument()
    expect(dot).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(dot)
    expect(dot).toHaveAttribute('aria-pressed', 'true')
    expect(within(history).getByText('「收邊細」')).toBeInTheDocument()
    fireEvent.click(within(history).getByRole('button', { name: '改這句：王宅 水電' }))
    fireEvent.change(within(history).getByRole('textbox'), { target: { value: '收邊細、會準時' } })
    fireEvent.click(within(history).getByRole('button', { name: '儲存' }))
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/schedule/4/crew-memo', expect.objectContaining({ method: 'PUT', body: JSON.stringify({ memo: '收邊細、會準時' }) })))
    expect(within(history).getByRole('link', { name: /王宅/ })).toHaveAttribute('href', '/cases/7?tab=schedule#schedule-4')
    const money = screen.getByRole('region', { name: '付給師傅的款項' })
    expect(within(money).getAllByText('NT$ 30,000').length).toBeGreaterThan(0)
    expect(within(money).getAllByText('NT$ 5,000').length).toBeGreaterThan(0)
    fireEvent.click(within(money).getByRole('button', { name: '傳付款通知' }))
    expect(decodeURIComponent(within(money).getByRole('link', { name: '傳到 LINE' }).getAttribute('href') ?? '')).toContain(
      '阿明師傅您好，以下款項已於 12/10 匯出，共 NT$ 30,000：\n・王宅 水電 NT$ 30,000（12/1）',
    )
    const claims = screen.getByRole('region', { name: '師傅請款' })
    expect(within(claims).getByText('3 筆・1 筆待核對')).toBeInTheDocument()
    const links = within(claims).getAllByRole('link')
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/cases/8', '/cases/7', '/cases/7'])
    expect(within(links[0]).getByText('待核對')).toBeInTheDocument()
    expect(within(links[0]).getByText('NT$ 12,000')).toBeInTheDocument()
    expect(within(links[0]).getByText('冷氣・12/12・室內機安裝')).toBeInTheDocument()
    expect(within(links[1]).getByText('退回原因：已含在第一期')).toBeInTheDocument()
    expect(within(links[1]).getByText('師傅已修改後重送')).toBeInTheDocument()
    expect(within(links[2]).getByText('已付款')).toBeInTheDocument()
    expect(within(claims).getAllByRole('button', { name: '記成支出' })).toHaveLength(1)
  })

  it('records or returns a pending claim right from the crew page', async () => {
    const pendingClaim = { id: 21, caseId: 8, caseName: '林辦公室', crewAssignmentId: 31, crewName: '', claimant: '明哥', resubmitted: false, trade: '冷氣', amount: 12000, description: '室內機安裝', status: 'pending' as const, returnReason: '', createdAt: '2026-12-12T02:00:00Z' }
    const detail: CrewContactDetail = {
      contact: ming,
      assignments: [],
      payments: [],
      paidTotal: 0,
      unpaidTotal: 0,
      payeeSuggestions: [],
      lastPays: [],
      workPhotos: [],
      record: noRecord,
      recentPaid: [],
      claims: [pendingClaim],
      statementToken: '',
      statementOpens: { firstOpenedAt: null, lastOpenedAt: null, openCount: 0 },
      latestStatementReply: null,
      scheduleToken: '',
      scheduleLastOpenedAt: null,
    }
    const calls: { url: string; body?: string }[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        calls.push({ url, body: init?.body ? String(init.body) : undefined })
        if (url.endsWith('/crew-claims/21/record')) {
          return Promise.resolve(jsonResponse({ ...pendingClaim, status: 'recorded', expenseId: 5, expensePaid: false, photoIds: [], resolvedAt: null, resubmittedFrom: null }))
        }
        if (url.endsWith('/schedule/31/link')) {
          return Promise.resolve(jsonResponse({ token: 'crewtoken' }))
        }
        return Promise.resolve(jsonResponse(detail))
      }),
    )
    render(
      <MemoryRouter initialEntries={['/crews/1']}>
        <Routes>
          <Route path="/crews/:crewId?" element={<CrewsPage />} />
        </Routes>
      </MemoryRouter>,
    )
    const claims = await screen.findByRole('region', { name: '師傅請款' })
    expect(within(claims).getByText('1 筆・1 筆待核對')).toBeInTheDocument()
    expect(within(claims).getByRole('button', { name: '退回' })).toBeInTheDocument()
    fireEvent.click(within(claims).getByRole('button', { name: '記成支出' }))
    expect(within(claims).getByLabelText('付給誰')).toHaveValue('明哥')
    expect(within(claims).getByText('會記成「冷氣」未付款支出。')).toBeInTheDocument()
    fireEvent.click(within(claims).getByRole('button', { name: '確定記成支出' }))
    expect(await within(claims).findByText('傳 LINE 告訴師傅')).toBeInTheDocument()
    const record = calls.find((call) => call.url.endsWith('/crew-claims/21/record'))
    expect(JSON.parse(record?.body ?? '{}')).toMatchObject({ amount: 12000, payee: '明哥', note: '室內機安裝' })
    expect(within(claims).getByText('1 筆')).toBeInTheDocument()
    expect(within(claims).getByText('已記帳')).toBeInTheDocument()
    const loads = calls.filter((call) => call.url.endsWith('/crew-contacts/1')).length
    fireEvent.click(within(claims).getByRole('button', { name: '完成' }))
    await vi.waitFor(() => expect(calls.filter((call) => call.url.endsWith('/crew-contacts/1')).length).toBe(loads + 1))
  })

  it('keeps the bank account on the page of the person and asks before deleting it', async () => {
    const account = { bankCode: '822', bankName: '中國信託', accountNo: '901540123456', holder: '王大明' }
    const detail: CrewContactDetail = {
      contact: ming,
      assignments: [],
      payments: [],
      paidTotal: 0,
      unpaidTotal: 0,
      payeeSuggestions: [],
      lastPays: [],
      workPhotos: [],
      record: noRecord,
      recentPaid: [],
      claims: [],
      statementToken: '',
      statementOpens: { firstOpenedAt: null, lastOpenedAt: null, openCount: 0 },
      latestStatementReply: null,
      scheduleToken: '',
      scheduleLastOpenedAt: null,
      bankAccount: null,
    }
    const requests: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input).endsWith('/bank-account')) {
          requests.push(`${init?.method} ${String(init?.body ?? '')}`)
          detail.bankAccount = init?.method === 'PUT' ? account : null
          return Promise.resolve(init?.method === 'PUT' ? jsonResponse(account) : new Response(null, { status: 204 }))
        }
        return Promise.resolve(jsonResponse(detail))
      }),
    )
    render(
      <MemoryRouter initialEntries={['/crews/1']}>
        <Routes>
          <Route path="/crews/:crewId?" element={<CrewsPage />} />
        </Routes>
      </MemoryRouter>,
    )
    const card = () => screen.getByRole('region', { name: '匯款帳號' })
    await screen.findByRole('region', { name: '匯款帳號' })
    expect(card()).toHaveTextContent('還沒填')
    fireEvent.click(within(card()).getByRole('button', { name: '填寫' }))
    fireEvent.change(within(card()).getByLabelText('銀行'), { target: { value: '中信' } })
    fireEvent.change(within(card()).getByLabelText('帳號'), { target: { value: '9015-4012-3456' } })
    fireEvent.change(within(card()).getByLabelText('戶名（選填）'), { target: { value: '王大明' } })
    fireEvent.click(within(card()).getByRole('button', { name: '存帳號' }))
    expect(await screen.findByText('9015 4012 3456')).toBeInTheDocument()
    fireEvent.click(within(card()).getByRole('button', { name: '刪除帳號' }))
    expect(requests).toEqual([`PUT ${JSON.stringify(account)}`])
    fireEvent.click(within(card()).getByRole('button', { name: /^確定刪除/ }))
    await vi.waitFor(() => expect(card()).toHaveTextContent('還沒填'))
    expect(requests[1]).toBe('DELETE ')
  })

  it('records all pending claims as paid expenses in one step and drafts one LINE note', async () => {
    const claim = { crewAssignmentId: 31, crewName: '阿明', claimant: '阿明', resubmitted: false, returnReason: '', createdAt: '2026-12-12T02:00:00Z' }
    const pendingClaims = [
      { ...claim, id: 21, caseId: 8, caseName: '林辦公室', trade: '冷氣', amount: 12000, description: '室內機安裝', status: 'pending' as const },
      { ...claim, id: 22, caseId: 7, caseName: '王宅', trade: '水電', amount: 3000, description: '追加插座', status: 'pending' as const },
    ]
    const detail: CrewContactDetail = {
      contact: ming,
      assignments: [],
      payments: [],
      paidTotal: 0,
      unpaidTotal: 0,
      payeeSuggestions: [],
      lastPays: [],
      workPhotos: [],
      record: noRecord,
      recentPaid: [],
      claims: [...pendingClaims, { ...claim, id: 23, caseId: 7, caseName: '王宅', trade: '水電', amount: 9000, description: '超過的那筆', status: 'pending' as const, pay: { agreed: 8000, dayRate: null, workerDays: 0, charged: 9000, recorded: 0, paid: 0, elsewhere: 0 } }, { ...claim, id: 19, caseId: 7, caseName: '王宅', trade: '水電', amount: 800, description: '材料', status: 'returned' as const }],
      statementToken: 'stmttoken',
      statementOpens: { firstOpenedAt: null, lastOpenedAt: null, openCount: 0 },
      latestStatementReply: null,
      scheduleToken: '',
      scheduleLastOpenedAt: null,
    }
    let current = detail
    const calls: { url: string; body?: string }[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        calls.push({ url, body: init?.body ? String(init.body) : undefined })
        if (url.endsWith('/crew-contacts/1/claims/record')) {
          current = { ...detail, claims: detail.claims.map((item) => (item.status === 'pending' && item.id !== 23 ? { ...item, status: 'paid' as const } : item)) }
          return Promise.resolve(jsonResponse([]))
        }
        return Promise.resolve(jsonResponse(current))
      }),
    )
    render(
      <MemoryRouter initialEntries={['/crews/1']}>
        <Routes>
          <Route path="/crews/:crewId?" element={<CrewsPage />} />
        </Routes>
      </MemoryRouter>,
    )
    const claims = await screen.findByRole('region', { name: '師傅請款' })
    expect(within(claims).getByText('這筆超過 NT$ 1,000')).toBeInTheDocument()
    fireEvent.click(within(claims).getByRole('button', { name: '一次記成支出（2 筆・NT$ 15,000）' }))
    const confirm = within(claims).getByRole('group', { name: '一次記成支出' })
    expect(within(confirm).getByText('另外 1 筆超過議定的工錢，請單筆核對。')).toBeInTheDocument()
    expect(within(confirm).getByText('NT$ 15,000')).toBeInTheDocument()
    fireEvent.click(within(confirm).getByLabelText('已付款（這幾筆都已經匯給師傅）'))
    fireEvent.change(within(confirm).getByLabelText(/付款日/), { target: { value: '2026-12-01' } })
    fireEvent.click(within(confirm).getByRole('button', { name: '確定記成 2 筆支出' }))
    const done = await within(claims).findByRole('status', { name: '全部記成支出完成' })
    const record = calls.find((call) => call.url.endsWith('/crew-contacts/1/claims/record'))
    expect(JSON.parse(record?.body ?? '{}')).toEqual({ claimIds: [21, 22], paid: true, paidOn: '2026-12-01', expectedPayOn: '' })
    expect(decodeURIComponent(within(done).getByRole('link', { name: '傳到 LINE' }).getAttribute('href') ?? '')).toContain(
      '阿明師傅您好，您請款的 2 筆我核對好也付款了（12/1 匯出）：\n・林辦公室 冷氣 NT$ 12,000 室內機安裝\n・王宅 水電 NT$ 3,000 追加插座\n合計 NT$ 15,000，對帳單會顯示「已付」。對帳單：\n',
    )
    await vi.waitFor(() => expect(within(claims).queryAllByRole('button', { name: '記成支出' })).toHaveLength(1))
    expect(within(claims).getByText('4 筆・1 筆待核對')).toBeInTheDocument()
    fireEvent.click(within(done).getByRole('button', { name: '完成' }))
    expect(within(claims).queryByRole('button', { name: /[部次]記成支出/ })).not.toBeInTheDocument()
  })

  it('sets one expected pay date for all claims recorded as unpaid', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-15T04:00:00Z') })
    const claim = { crewAssignmentId: 31, crewName: '阿明', claimant: '阿明', resubmitted: false, returnReason: '', createdAt: '2026-12-12T02:00:00Z', status: 'pending' as const }
    const detail: CrewContactDetail = {
      contact: ming,
      assignments: [],
      payments: [],
      paidTotal: 0,
      unpaidTotal: 0,
      payeeSuggestions: [],
      lastPays: [],
      workPhotos: [],
      record: noRecord,
      recentPaid: [],
      claims: [
        { ...claim, id: 21, caseId: 8, caseName: '林辦公室', trade: '冷氣', amount: 12000, description: '室內機安裝' },
        { ...claim, id: 22, caseId: 7, caseName: '王宅', trade: '水電', amount: 3000, description: '追加插座' },
      ],
      statementToken: '',
      statementOpens: { firstOpenedAt: null, lastOpenedAt: null, openCount: 0 },
      latestStatementReply: null,
      scheduleToken: '',
      scheduleLastOpenedAt: null,
    }
    const bodies: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input).endsWith('/crew-contacts/1/claims/record')) {
          bodies.push(String(init?.body))
          return Promise.resolve(jsonResponse([]))
        }
        return Promise.resolve(jsonResponse(detail))
      }),
    )
    try {
      render(
        <MemoryRouter initialEntries={['/crews/1']}>
          <Routes>
            <Route path="/crews/:crewId?" element={<CrewsPage />} />
          </Routes>
        </MemoryRouter>,
      )
      const claims = await screen.findByRole('region', { name: '師傅請款' })
      fireEvent.click(within(claims).getByRole('button', { name: /全部記成支出/ }))
      const confirm = within(claims).getByRole('group', { name: '全部記成支出' })
      const expected = within(confirm).getByLabelText(/預計付款日/)
      fireEvent.change(expected, { target: { value: '2026-12-14' } })
      fireEvent.click(within(confirm).getByRole('button', { name: '確定記成 2 筆支出' }))
      expect(await within(confirm).findByText('預計付款日不能早於支出日期')).toBeInTheDocument()
      expect(bodies).toHaveLength(0)
      fireEvent.change(expected, { target: { value: '2026-12-20' } })
      fireEvent.click(within(confirm).getByRole('button', { name: '確定記成 2 筆支出' }))
      const done = await within(claims).findByRole('status', { name: '全部記成支出完成' })
      expect(JSON.parse(bodies[0])).toEqual({ claimIds: [21, 22], paid: false, paidOn: '', expectedPayOn: '2026-12-20' })
      expect(decodeURIComponent(within(done).getByRole('link', { name: '傳到 LINE' }).getAttribute('href') ?? '')).toContain('我核對好也記帳了，預計 12/20 匯款：')
    } finally {
      vi.useRealTimers()
    }
  })

  it('offers recording all claims only when two or more are pending', async () => {
    const detail: CrewContactDetail = {
      contact: ming,
      assignments: [],
      payments: [],
      paidTotal: 0,
      unpaidTotal: 0,
      payeeSuggestions: [],
      lastPays: [],
      workPhotos: [],
      record: noRecord,
      recentPaid: [],
      claims: [{ id: 21, caseId: 8, caseName: '林辦公室', crewAssignmentId: 31, crewName: '阿明', claimant: '阿明', resubmitted: false, trade: '冷氣', amount: 12000, description: '室內機安裝', status: 'pending', returnReason: '', createdAt: '2026-12-12T02:00:00Z' }],
      statementToken: '',
      statementOpens: { firstOpenedAt: null, lastOpenedAt: null, openCount: 0 },
      latestStatementReply: null,
      scheduleToken: '',
      scheduleLastOpenedAt: null,
    }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse(detail))))
    render(
      <MemoryRouter initialEntries={['/crews/1']}>
        <Routes>
          <Route path="/crews/:crewId?" element={<CrewsPage />} />
        </Routes>
      </MemoryRouter>,
    )
    const claims = await screen.findByRole('region', { name: '師傅請款' })
    expect(within(claims).getByRole('button', { name: '記成支出' })).toBeInTheDocument()
    expect(within(claims).queryByRole('button', { name: /全部記成支出/ })).not.toBeInTheDocument()
  })

  it('creates, sends, renews and revokes the crew statement link', async () => {
    const requests: string[] = []
    let token = ''
    const detail = (): CrewContactDetail => ({
      contact: ming,
      assignments: [],
      payments: [],
      paidTotal: 30000,
      unpaidTotal: 0,
      recentPaid: [],
      claims: [],
      payeeSuggestions: [],
      lastPays: [],
      workPhotos: [],
      record: noRecord,
      statementToken: token,
      statementOpens: { firstOpenedAt: null, lastOpenedAt: null, openCount: 0 },
      latestStatementReply: null,
      scheduleToken: '',
      scheduleLastOpenedAt: null,
    })
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        requests.push(`${method} ${String(input)}`)
        if (String(input).endsWith('/statement-link')) {
          if (method === 'DELETE') {
            token = ''
            return Promise.resolve(new Response(null, { status: 204 }))
          }
          token = token ? 'tok2' : 'tok1'
          return Promise.resolve(jsonResponse({ token }))
        }
        return Promise.resolve(jsonResponse(detail()))
      }),
    )
    render(
      <MemoryRouter initialEntries={['/crews/1']}>
        <Routes>
          <Route path="/crews/:crewId?" element={<CrewsPage />} />
        </Routes>
      </MemoryRouter>,
    )
    const scrolled = stubScroll()
    const card = await screen.findByRole('region', { name: '師傅對帳單' })
    fireEvent.click(within(card).getByRole('button', { name: '產生對帳連結' }))
    const line = await within(card).findByRole('link', { name: '傳到 LINE' })
    await vi.waitFor(() => expect(scrolled).toEqual([line.closest('.share-actions')]))
    expect(requests).toContain('POST /api/crew-contacts/1/statement-link')
    const message = decodeURIComponent(line.getAttribute('href') ?? '')
    expect(message).toContain('阿明師傅您好，這是您的對帳單')
    expect(message).toContain(`${window.location.origin}/s/tok1`)
    expect(within(card).getByRole('link', { name: '預覽師傅畫面' })).toHaveAttribute('href', `${window.location.origin}/s/tok1`)

    fireEvent.click(within(card).getByRole('button', { name: '重新產生連結' }))
    fireEvent.click(within(card).getByRole('button', { name: '確定重新產生' }))
    await vi.waitFor(() => expect(within(card).getByRole('link', { name: '預覽師傅畫面' })).toHaveAttribute('href', `${window.location.origin}/s/tok2`))

    fireEvent.click(within(card).getByRole('button', { name: '停用連結' }))
    expect(await within(card).findByRole('button', { name: '產生對帳連結' })).toBeInTheDocument()
    expect(requests).toContain('DELETE /api/crew-contacts/1/statement-link')
  })

  it('creates, sends and revokes the crew schedule link', async () => {
    const requests: string[] = []
    let token = ''
    const detail = (): CrewContactDetail => ({
      contact: ming,
      assignments: [],
      payments: [],
      paidTotal: 0,
      unpaidTotal: 0,
      recentPaid: [],
      claims: [],
      payeeSuggestions: [],
      lastPays: [],
      workPhotos: [],
      record: noRecord,
      statementToken: '',
      statementOpens: { firstOpenedAt: null, lastOpenedAt: null, openCount: 0 },
      latestStatementReply: null,
      scheduleToken: token,
      scheduleLastOpenedAt: token === 'sched2' ? '2026-12-11T01:30:00Z' : null,
    })
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        requests.push(`${method} ${String(input)}`)
        if (String(input).endsWith('/schedule-link')) {
          if (method === 'DELETE') {
            token = ''
            return Promise.resolve(new Response(null, { status: 204 }))
          }
          token = token ? 'sched2' : 'sched1'
          return Promise.resolve(jsonResponse({ token }))
        }
        return Promise.resolve(jsonResponse(detail()))
      }),
    )
    render(
      <MemoryRouter initialEntries={['/crews/1']}>
        <Routes>
          <Route path="/crews/:crewId?" element={<CrewsPage />} />
        </Routes>
      </MemoryRouter>,
    )
    const scrolled = stubScroll()
    const card = await screen.findByRole('region', { name: '師傅的行程連結' })
    fireEvent.click(within(card).getByRole('button', { name: '產生行程連結' }))
    const line = await within(card).findByRole('link', { name: '傳到 LINE' })
    await vi.waitFor(() => expect(scrolled).toEqual([line.closest('.share-actions')]))
    expect(requests).toContain('POST /api/crew-contacts/1/schedule-link')
    const message = decodeURIComponent(line.getAttribute('href') ?? '')
    expect(message).toContain('阿明師傅您好，這是您在我這邊所有案子接下來的進場行程')
    expect(message).toContain(`${window.location.origin}/s/sched1`)
    expect(within(card).getByText('師傅還沒開行程連結')).toBeInTheDocument()

    fireEvent.click(within(card).getByRole('button', { name: '重新產生連結' }))
    fireEvent.click(within(card).getByRole('button', { name: '確定重新產生' }))
    await vi.waitFor(() => expect(within(card).getByRole('link', { name: '預覽師傅畫面' })).toHaveAttribute('href', `${window.location.origin}/s/sched2`))
    expect(within(card).getByText('師傅 12/11 09:30 看過行程')).toBeInTheDocument()

    fireEvent.click(within(card).getByRole('button', { name: '停用連結' }))
    expect(await within(card).findByRole('button', { name: '產生行程連結' })).toBeInTheDocument()
    expect(requests).toContain('DELETE /api/crew-contacts/1/schedule-link')
  })

  it('calls or sends the schedule from the card, edits from a button and deletes from the menu', async () => {
    const requests: string[] = []
    const detail = { contact: ming, assignments: [], payments: [], paidTotal: 0, unpaidTotal: 0, recentPaid: [], claims: [], payeeSuggestions: [], lastPays: [], workPhotos: [], record: noRecord, statementToken: '', statementOpens: { firstOpenedAt: null, lastOpenedAt: null, openCount: 0 }, latestStatementReply: null, scheduleToken: 'sched1', scheduleLastOpenedAt: null }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        requests.push(`${init?.method ?? 'GET'} ${String(input)}`)
        if (init?.method === 'DELETE') {
          return Promise.resolve(new Response(null, { status: 204 }))
        }
        return Promise.resolve(jsonResponse(String(input).endsWith('/crew-contacts/1') ? detail : []))
      }),
    )
    render(
      <MemoryRouter initialEntries={['/crews/1']}>
        <Routes>
          <Route path="/crews/:crewId?" element={<CrewsPage />} />
        </Routes>
      </MemoryRouter>,
    )
    const card = await screen.findByRole('region', { name: '聯絡資料' })
    expect(within(card).getByRole('link', { name: '撥打 0912-345-678' })).toHaveAttribute('href', 'tel:0912345678')
    expect(decodeURIComponent(within(card).getByRole('link', { name: 'LINE 傳行程' }).getAttribute('href') ?? '')).toContain(`${window.location.origin}/s/sched1`)
    expect([...card.querySelectorAll('.button--primary, .button--line')].map((button) => button.textContent)).toEqual(['撥打 0912-345-678'])
    expect(within(card).getByRole('button', { name: '複製阿明的 LINE ID' })).toBeInTheDocument()
    expect(requests).toEqual(['GET /api/crew-contacts/1'])

    fireEvent.click(within(card).getByRole('button', { name: '編輯阿明' }))
    expect(screen.getByLabelText('師傅')).toHaveValue('阿明')
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    fireEvent.click(screen.getByRole('button', { name: '更多：阿明' }))
    fireEvent.click(screen.getByRole('menuitem', { name: '刪除' }))
    fireEvent.click(screen.getByRole('button', { name: '確定刪除' }))
    expect(await screen.findByText(/通訊錄還是空的/)).toBeInTheDocument()
    expect(requests).toContain('DELETE /api/crew-contacts/1')
  })

  it('shows when the crew opened the statement and their latest reply', async () => {
    const detail: CrewContactDetail = {
      contact: ming,
      assignments: [],
      payments: [],
      paidTotal: 30000,
      unpaidTotal: 17000,
      recentPaid: [],
      claims: [],
      payeeSuggestions: [],
      lastPays: [],
      workPhotos: [],
      record: noRecord,
      statementToken: 'tok1',
      statementOpens: { firstOpenedAt: '2026-12-09T01:00:00Z', lastOpenedAt: '2026-12-10T06:05:00Z', openCount: 2 },
      latestStatementReply: { status: 'question', note: '尾款少算 500', by: '阿明', repliedAt: '2026-12-10T06:10:00Z', paidTotal: 30000, unpaidTotal: 12000 },
      scheduleToken: '',
      scheduleLastOpenedAt: null,
    }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse(detail))))
    render(
      <MemoryRouter initialEntries={['/crews/1']}>
        <Routes>
          <Route path="/crews/:crewId?" element={<CrewsPage />} />
        </Routes>
      </MemoryRouter>,
    )
    const card = await screen.findByRole('region', { name: '師傅對帳單' })
    expect(within(card).getByText('師傅 12/10 14:05 看過')).toBeInTheDocument()
    expect(within(card).getByText('阿明 12/10 14:10 回覆：對帳有疑問：尾款少算 500')).toBeInTheDocument()
    expect(within(card).getByText('回覆時已付 NT$ 30,000・未付 NT$ 12,000・之後款項有變動')).toBeInTheDocument()
  })

  it('warns about an empty statement and suggests payees to set as aliases', async () => {
    const requests: string[] = []
    let aliases: string[] = []
    const detail = (): CrewContactDetail => ({
      contact: { ...ming, aliases },
      assignments: [],
      payments: [],
      paidTotal: aliases.length > 0 ? 35000 : 0,
      unpaidTotal: 0,
      recentPaid: [],
      claims: [],
      lastPays: [],
      workPhotos: [],
      record: noRecord,
      payeeSuggestions: aliases.length > 0 ? [] : [{ payee: '水電阿明', count: 2, trades: ['水電'] }],
      statementToken: '',
      statementOpens: { firstOpenedAt: null, lastOpenedAt: null, openCount: 0 },
      latestStatementReply: null,
      scheduleToken: '',
      scheduleLastOpenedAt: null,
    })
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        requests.push(`${init?.method ?? 'GET'} ${String(input)} ${String(init?.body ?? '')}`.trim())
        if (String(input).endsWith('/aliases')) {
          aliases = ['水電阿明']
          return Promise.resolve(jsonResponse({ ...ming, aliases }))
        }
        return Promise.resolve(jsonResponse(detail()))
      }),
    )
    render(
      <MemoryRouter initialEntries={['/crews/1']}>
        <Routes>
          <Route path="/crews/:crewId?" element={<CrewsPage />} />
        </Routes>
      </MemoryRouter>,
    )
    const card = await screen.findByRole('region', { name: '師傅對帳單' })
    expect(within(card).getByText('這張對帳單目前沒有款項')).toBeInTheDocument()
    expect(within(card).queryByRole('button', { name: '產生對帳連結' })).toBeNull()
    fireEvent.click(within(card).getByRole('button', { name: '仍要傳對帳單' }))
    expect(within(card).getByRole('button', { name: '產生對帳連結' })).toBeInTheDocument()

    const suggestions = screen.getByRole('region', { name: '可能是他的付款對象' })
    expect(within(suggestions).getByText('支出裡有這些付款對象可能是阿明：水電阿明（2 筆）')).toBeInTheDocument()
    fireEvent.click(within(suggestions).getByRole('button', { name: '把「水電阿明」設為別名' }))
    await vi.waitFor(() => expect(requests).toContain('POST /api/crew-contacts/1/aliases {"alias":"水電阿明"}'))
    expect(await screen.findByText('別名：水電阿明')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: '可能是他的付款對象' })).toBeNull()
    expect(screen.queryByText('這張對帳單目前沒有款項')).toBeNull()
  })
})
