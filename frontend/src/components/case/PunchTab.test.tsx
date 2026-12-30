import { act, fireEvent, render as renderAlone, screen, waitFor, within } from '@testing-library/react'
import type { ReactElement } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case, PunchItem } from '../../api/types.ts'
import PunchTab from './PunchTab.tsx'
import { settleEffects } from '../../test/settle.ts'

const render = (page: ReactElement) => renderAlone(<MemoryRouter>{page}</MemoryRouter>)

const caseData: Case = {
  id: 7,
  name: '王宅',
  clientName: '王先生',
  clientPhone: '',
  address: '台北市信義區松仁路 100 號',
  areaPing: 30,
  needsPermit: false,
  permitStage: '',
  warrantyStart: '',
  warrantyMonths: 12,
  startOn: '',
  finishOn: '',
  siteRules: '',
  offWeekdays: [0],
  workOnHolidays: false,
  extraOffDates: [],
  workHours: '',
  warranty: null,
  notes: '',
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
  archivedAt: null,
  acceptedAt: null,
  acceptedBy: '',
  acceptanceSigned: false,
  summary: {} as Case['summary'],
}

const crack: PunchItem = {
  id: 1,
  caseId: 7,
  location: '主臥',
  description: '天花板裂縫',
  trade: '油漆',
  status: 'open',
  createdAt: '2026-12-01T00:00:00Z',
  fixedAt: null,
  photoIds: [],
  fixReport: null,
}

const door: PunchItem = {
  ...crack,
  id: 2,
  location: '客浴',
  description: '門關不緊',
  trade: '木作',
  fixReport: { by: '阿明', note: '鉸鏈調好了', at: '2026-12-10T02:00:00Z', photoIds: [9] },
}

const noAcceptance = { holds: [], cancelled: [] }

function json(body: unknown) {
  return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
}

function stubApi(items: PunchItem[], onRequest: (url: string, init?: RequestInit) => unknown = () => undefined) {
  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const answer = onRequest(url, init)
    if (answer !== undefined) {
      return json(answer)
    }
    return json(url.endsWith('/punch-items') ? items : url.endsWith('/acceptance') ? noAcceptance : [])
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const openStep = async (name: string) => fireEvent.click(await screen.findByRole('button', { name: new RegExp(`^${name}`) }))

describe('PunchTab', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('sends a trade to its crew with a greeting by name and a link', async () => {
    const fetchMock = stubApi([crack], (url, init) => {
      if (url.endsWith('/cases/7/punch-dispatch')) {
        expect(JSON.parse(String(init?.body))).toEqual({ trade: '油漆' })
        return { kind: 'crew', token: 'tok123', trade: '油漆', crewName: '阿明' }
      }
      return undefined
    })
    render(<PunchTab caseData={caseData} onChanged={() => undefined} />)

    fireEvent.click(await screen.findByRole('button', { name: '傳給油漆師傅（1）' }))

    const line = await screen.findByRole('link', { name: '傳到 LINE' })
    const message = decodeURIComponent(line.getAttribute('href') ?? '')
    expect(message).toContain('阿明師傅您好，「王宅」驗收有 1 項油漆要麻煩修改')
    expect(message).toContain('/s/tok123')
    expect(screen.getByText('傳給阿明')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/punch-dispatch'), expect.anything())
  })

  it('never names a crew for a defect without a trade', async () => {
    stubApi([{ ...crack, trade: '' }], (url) => (url.endsWith('/punch-dispatch') ? { kind: 'punch', token: 'tok123', trade: '', crewName: '' } : undefined))
    render(<PunchTab caseData={caseData} onChanged={() => undefined} />)
    expect(await screen.findByRole('button', { name: '傳沒填工種的缺失（1）' })).toHaveTextContent('沒填工種的缺失（1）')
    expect(screen.queryByText(/^師傅（/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '傳沒填工種的缺失（1）' }))
    expect(await screen.findByText('傳沒填工種的缺失')).toBeInTheDocument()
  })

  it('shows a crew fix report and lets the designer confirm or send it back', async () => {
    const calls: string[] = []
    stubApi([door], (url, init) => {
      if (init?.method === 'POST') {
        calls.push(url)
        return { ...door, status: url.endsWith('/fixed') ? 'fixed' : 'open' }
      }
      return undefined
    })
    render(<PunchTab caseData={caseData} onChanged={() => undefined} />)

    expect(await screen.findByText('1 項待複驗')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '複驗 1 項' })).toHaveAttribute('href', '/cases/7/walk/recheck')
    expect(screen.queryByRole('button', { name: /傳給木作師傅/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /門關不緊/ }))
    const detail = within(screen.getByRole('dialog', { name: '缺失 門關不緊' }))
    expect(detail.getByText(/阿明 於 .* 回報已改善：鉸鏈調好了/)).toBeInTheDocument()
    expect(detail.getByRole('img', { name: '客浴 改善後照片' })).toBeInTheDocument()

    fireEvent.click(detail.getByRole('button', { name: '通過' }))
    await vi.waitFor(() => expect(calls).toContain('/api/punch-items/2/fixed'))
    await waitFor(() => expect(detail.getByRole('button', { name: '還要改' })).toBeEnabled())
    fireEvent.click(detail.getByRole('button', { name: '還要改' }))
    await vi.waitFor(() => expect(calls).toContain('/api/punch-items/2/reopen'))
    fireEvent.click(detail.getByRole('button', { name: '關閉' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('groups the photos by room or by trade and remembers the choice', async () => {
    stubApi([crack, { ...crack, id: 4, location: '客浴', photoIds: [3], mark: { photoId: 3, x: 0.5, y: 0.5 } }, door])
    const { unmount } = render(<PunchTab caseData={caseData} onChanged={() => undefined} />)
    await screen.findByRole('region', { name: '主臥' })
    const names = () => screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)
    expect(names()).toEqual(['客浴 2', '主臥 1'])
    fireEvent.click(screen.getByRole('button', { name: '依工種' }))
    expect(names()).toEqual(['木作 1', '油漆 2傳給師傅（2）'])
    expect(screen.getByRole('button', { name: '傳給油漆師傅（2）' })).toBeInTheDocument()
    unmount()
    render(<PunchTab caseData={caseData} onChanged={() => undefined} />)
    expect(await screen.findByRole('region', { name: '油漆' })).toBeInTheDocument()
  })

  it('keeps the open items first, folds earlier fixes and only opens the form when asked, again and again', async () => {
    const old: PunchItem = { ...crack, id: 3, description: '開關面板歪', status: 'fixed', fixedAt: '2026-12-05T00:00:00Z' }
    let items = [crack, old]
    const created: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'POST' && url.endsWith('/punch-items')) {
          const body = JSON.parse(String(init.body))
          created.push(body)
          items = [...items, { ...crack, ...body, id: 10 + created.length }]
          return json(items.at(-1))
        }
        if (init?.method === 'POST') {
          items = items.map((item) => (url.includes(`/punch-items/${item.id}/`) ? { ...item, status: 'fixed', fixedAt: '2026-12-13T00:00:00Z' } : item))
          return json({})
        }
        return json(url.endsWith('/punch-items') ? items : url.endsWith('/acceptance') ? noAcceptance : [])
      }),
    )
    render(<PunchTab caseData={caseData} onChanged={() => undefined} />)
    const open = (await screen.findByRole('button', { name: /天花板裂縫/ })).closest('ul') as HTMLElement
    expect(within(open).queryByRole('button', { name: /開關面板歪/ })).toBeNull()
    expect(screen.getByText('複驗通過 1 項').closest('details')).not.toHaveAttribute('open')
    expect(screen.queryByRole('group', { name: '新增缺失' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: '新增缺失' }))
    const form = within(screen.getByRole('group', { name: '新增缺失' }))
    fireEvent.click(form.getByRole('button', { name: '其他位置' }))
    fireEvent.change(form.getByLabelText('位置'), { target: { value: '客浴' } })
    fireEvent.change(form.getByLabelText('缺失說明'), { target: { value: '磁磚空心' } })
    fireEvent.click(form.getByRole('button', { name: '新增缺失' }))
    expect(await form.findByText(/已記下 1 項/)).toBeInTheDocument()
    expect(form.getByLabelText('位置')).toHaveValue('客浴')
    expect(form.getByLabelText('缺失說明')).toHaveValue('')
    fireEvent.click(form.getByRole('button', { name: '完成' }))
    expect(created).toHaveLength(1)
    expect(screen.queryByRole('group', { name: '新增缺失' })).toBeNull()

    fireEvent.click(within(open).getByRole('button', { name: /天花板裂縫/ }))
    const detail = within(screen.getByRole('dialog', { name: '缺失 天花板裂縫' }))
    fireEvent.click(detail.getByRole('button', { name: '已改善' }))
    expect(await detail.findByRole('button', { name: '重新列為待改善' })).toBeVisible()
    expect(screen.getByText('複驗通過 2 項')).toBeInTheDocument()
  })

  it('ignores a reload that answers after a newer one when marking items fixed quickly', async () => {
    let items: PunchItem[] = [crack, { ...crack, id: 2, location: '客浴', description: '門關不緊' }]
    const reloads: (() => void)[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'POST') {
          const id = Number(url.split('/')[3])
          items = items.map((item) => (item.id === id ? { ...item, status: 'fixed', fixedAt: '2026-12-13T00:00:00Z' } : item))
          return json(items.find((item) => item.id === id))
        }
        if (url.endsWith('/acceptance')) {
          return json(noAcceptance)
        }
        if (!url.includes('/punch-items')) {
          return json([])
        }
        const snapshot = items
        if (snapshot.every((item) => item.status === 'open')) {
          return json(snapshot)
        }
        return new Promise<Response>((resolve) => {
          reloads.push(() => resolve(new Response(JSON.stringify(snapshot), { status: 200, headers: { 'Content-Type': 'application/json' } })))
        })
      }),
    )
    render(<PunchTab caseData={caseData} onChanged={() => undefined} />)
    const markFixed = async (name: RegExp) => {
      fireEvent.click(await screen.findByRole('button', { name }))
      const detail = within(screen.getByRole('dialog'))
      fireEvent.click(detail.getByRole('button', { name: '已改善' }))
      fireEvent.click(detail.getByRole('button', { name: '關閉' }))
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    }
    await markFixed(/天花板裂縫/)
    await vi.waitFor(() => expect(reloads).toHaveLength(1))
    await markFixed(/門關不緊/)
    await vi.waitFor(() => expect(reloads).toHaveLength(2))

    await act(async () => reloads[1]())
    expect(await screen.findByText('複驗通過 2 項')).toBeInTheDocument()
    await act(async () => reloads[0]())
    await settleEffects()
    expect(screen.getByText('複驗通過 2 項')).toBeInTheDocument()
  })

  it('reminds the client to sign acceptance once the fixes waited 3 days', async () => {
    const posts: string[] = []
    const fixed: PunchItem = { ...crack, status: 'fixed', fixedAt: '2026-12-11T02:00:00Z' }
    stubApi([fixed], (url, init) => {
      if (init?.method === 'POST') {
        posts.push(url)
        return { lastRemindedAt: '2026-12-15T02:00:00Z', remindCount: 2 }
      }
      if (url.endsWith('/client-todos')) {
        return [{ kind: 'acceptance', title: '完工驗收簽名', overdue: false, token: 'acc', targetId: 7, since: '2026-12-11T02:00:00Z', waitingDays: 4, fixedCount: 1, lastRemindedAt: '2026-12-13T02:00:00Z', remindCount: 1 }]
      }
      return undefined
    })
    const onChanged = vi.fn()
    render(<PunchTab caseData={caseData} onChanged={onChanged} />)

    const reminder = await screen.findByRole('region', { name: '驗收簽名提醒' })
    expect(reminder).toHaveTextContent('缺失都改善完 4 天，業主還沒簽認驗收')
    expect(within(reminder).getByText('上次提醒 12/13・共 1 次')).toBeTruthy()
    const link = within(reminder).getByRole('link', { name: 'LINE 提醒業主' })
    const text = decodeURIComponent(link.getAttribute('href') ?? '')
    expect(text).toContain('王先生您好，「王宅」驗收時提到的 1 項缺失都已經改善完成')
    expect(text).toContain('/s/acc')
    fireEvent.click(link)
    expect(await within(reminder).findByText('上次提醒 12/15・共 2 次')).toBeTruthy()
    expect(posts).toEqual(['/api/cases/7/acceptance-reminded'])
    expect(onChanged).toHaveBeenCalledTimes(1)
  })

  it('stays quiet while acceptance has waited less than 3 days', async () => {
    stubApi([], (url) =>
      url.endsWith('/client-todos') ? [{ kind: 'acceptance', title: '完工驗收簽名', overdue: false, token: 'acc', targetId: 7, since: '2026-12-13T02:00:00Z', waitingDays: 2 }] : undefined,
    )
    render(<PunchTab caseData={caseData} onChanged={() => undefined} />)
    await screen.findByText(/還沒有缺失/)
    expect(screen.queryByRole('region', { name: '驗收簽名提醒' })).toBeNull()
  })

  describe('the way to handing over', () => {
    const fixed: PunchItem = { ...crack, status: 'fixed', fixedAt: '2026-12-11T02:00:00Z' }
    const stepNow = () => screen.getByRole('list', { name: '驗收三步驟' }).querySelector('[aria-current="step"]')?.textContent
    const solid = () => [...document.querySelectorAll('.button--primary')].map(({ textContent }) => textContent)

    it('starts at the defects while one is open and keeps the later steps one tap away', async () => {
      stubApi([crack])
      render(<PunchTab caseData={caseData} onChanged={() => undefined} />)
      expect(await screen.findByText('1 項待改善')).toBeInTheDocument()
      expect(stepNow()).toBe('1缺失改善1 項待改善')
      expect(solid()).toEqual(['逐間拍缺失'])
      await openStep('業主驗收')
      expect(screen.getByRole('button', { name: '驗收連結給業主' })).toHaveClass('button--secondary')
      fireEvent.click(screen.getByRole('button', { name: /^缺失\s?1 項還沒改好/ }))
      expect(screen.getByRole('link', { name: '逐間拍缺失' })).toBeInTheDocument()
    })

    it('opens on asking the client once every defect is fixed', async () => {
      stubApi([fixed])
      render(<PunchTab caseData={caseData} onChanged={() => undefined} />)
      await waitFor(() => expect(solid()).toEqual(['驗收連結給業主']))
      expect(stepNow()).toBe('2業主驗收')
      await openStep('缺失改善')
      expect(solid()).toEqual(['下一步：業主驗收'])
    })

    it('stays on the board when the last defect passes and points to the next step', async () => {
      let status: PunchItem['status'] = 'open'
      const item = () => ({ ...door, status })
      stubApi([], (url, init) => {
        if (init?.method === 'POST') {
          status = 'fixed'
          return item()
        }
        return url.endsWith('/punch-items') ? [item()] : undefined
      })
      render(<PunchTab caseData={caseData} onChanged={() => undefined} />)
      fireEvent.click(await screen.findByRole('button', { name: /門關不緊/ }))
      fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '通過' }))
      fireEvent.click(await screen.findByRole('button', { name: '下一步：業主驗收', hidden: true }))
      expect(await screen.findByRole('button', { name: '驗收連結給業主', hidden: true })).toHaveClass('button--primary')
    })
  })

  describe('acceptance', () => {
    const accepted: Case = { ...caseData, acceptedAt: '2026-12-20T02:00:00Z', acceptedBy: '林美華' }
    const requestsOf = (fetchMock: ReturnType<typeof stubApi>) => fetchMock.mock.calls.filter(([, init]) => init?.method && init.method !== 'GET').map(([url, init]) => `${init?.method} ${String(url)} ${init?.body ?? ''}`.trim())

    it('says what is unfinished before the link goes out and lets the designer open the signature', async () => {
      let done = false
      const fetchMock = stubApi([], (url) => {
        if (url.endsWith('/construction-finished')) {
          done = true
          return caseData
        }
        if (url.endsWith('/acceptance-link')) {
          return done
            ? { token: 'acc', canClose: true }
            : { token: 'acc', canClose: true, workLeft: { visits: [{ trade: '木作', crewName: '阿木', startsOn: '2026-12-01', endsOn: '2026-12-03', reported: true }], trades: ['窗簾'] } }
        }
      })
      render(<PunchTab caseData={caseData} onChanged={() => undefined} />)
      await openStep('業主驗收')
      fireEvent.click(await screen.findByRole('button', { name: '驗收連結給業主' }))

      const warning = await screen.findByRole('group', { name: '還沒做完就傳驗收連結' })
      expect(within(warning).getByText('還沒全部做完，業主現在不能簽驗收')).toBeInTheDocument()
      expect(within(warning).getAllByRole('listitem').map((line) => line.textContent)).toEqual(['木作 阿木說做完了，等你確認', '窗簾還沒排師傅'])
      expect(screen.queryByRole('link', { name: '傳到 LINE' })).not.toBeInTheDocument()

      fireEvent.click(within(warning).getByRole('button', { name: '都做完了，讓業主簽' }))
      expect(await screen.findByRole('link', { name: '傳到 LINE' })).toHaveAttribute('href', expect.stringContaining(encodeURIComponent('全部改好後可以直接在連結上簽認驗收')))
      expect(requestsOf(fetchMock)).toEqual(['POST /api/cases/7/acceptance-link', 'PUT /api/cases/7/construction-finished {"finished":true}', 'POST /api/cases/7/acceptance-link'])
    })

    it('can send only the progress, and never offers to close work that has not come', async () => {
      const fetchMock = stubApi([], (url) =>
        url.endsWith('/acceptance-link') ? { token: 'acc', canClose: false, workLeft: { notStarted: true, visits: [{ trade: '拆除', startsOn: '2027-01-05', endsOn: '2027-01-06', coming: true }] } } : undefined,
      )
      render(<PunchTab caseData={caseData} onChanged={() => undefined} />)
      await openStep('業主驗收')
      fireEvent.click(await screen.findByRole('button', { name: '驗收連結給業主' }))
      const warning = await screen.findByRole('group', { name: '還沒做完就傳驗收連結' })
      expect(within(warning).getByText('還沒開工，業主現在不能簽驗收')).toBeInTheDocument()
      expect(within(warning).queryByRole('button', { name: '都做完了，讓業主簽' })).not.toBeInTheDocument()

      fireEvent.click(within(warning).getByRole('button', { name: '先只給業主看改善進度' }))
      const line = await screen.findByRole('link', { name: '傳到 LINE' })
      expect(line).toHaveAttribute('href', expect.stringContaining(encodeURIComponent('工程全部做完後，我會再請您簽認驗收')))
      expect(requestsOf(fetchMock)).toEqual(['POST /api/cases/7/acceptance-link'])
    })

    it('points to the schedule while crews are still coming, and a hurried tap calls nobody off', async () => {
      const visit = { caseName: '林宅', crewPhone: '', endsOn: '2027-01-05', startsOn: '2027-01-05', calledOffAt: null, toldOffAt: null, seenOffAt: null, workerDays: 0, told: null, shareToken: '', claimedPay: 0 }
      const fetchMock = stubApi([], (url) => {
        if (url.endsWith('/acceptance-link')) {
          return { token: 'acc', canClose: false, workLeft: { visits: [{ trade: '油漆', crewName: '阿德', startsOn: '2027-01-05', endsOn: '2027-01-05', coming: true }] } }
        }
        return url.includes('/leftover-visits') ? { coming: [{ ...visit, id: 1, trade: '油漆', crewName: '阿德' }], calledOff: [] } : undefined
      })
      render(<PunchTab caseData={caseData} onChanged={() => undefined} />)
      await openStep('業主驗收')
      fireEvent.click(await screen.findByRole('button', { name: '驗收連結給業主' }))
      const warning = await screen.findByRole('group', { name: '還沒做完就傳驗收連結' })
      const picker = await screen.findByRole('group', { name: '哪些不用再進場？', hidden: true })
      expect(within(warning).getByText(/1\/5 才進場$/)).toBeInTheDocument()
      expect([...warning.querySelectorAll('.button--primary')].map(({ textContent }) => textContent)).toEqual(['看工地排程'])
      expect(within(warning).getByRole('link', { name: '看工地排程' })).toHaveAttribute('href', '/cases/7?tab=schedule')
      expect(picker.closest('details')).not.toHaveAttribute('open')
      picker.querySelectorAll('button').forEach((button) => fireEvent.click(button))
      expect(requestsOf(fetchMock)).toEqual(['POST /api/cases/7/acceptance-link'])
    })

    it('closes the visits nobody will come for in one step and says who has to hear about it', async () => {
      const visit = { caseName: '林宅', crewPhone: '', endsOn: '2027-01-05', startsOn: '2027-01-05', calledOffAt: null, toldOffAt: null, seenOffAt: null, workerDays: 0 }
      const painter = { ...visit, id: 1, trade: '油漆', crewName: '阿德', told: { startsOn: '2027-01-04', endsOn: '2027-01-04' }, shareToken: 'paint', claimedPay: 5000 }
      const cleaner = { ...visit, id: 2, trade: '清潔', crewName: '阿潔', told: null, shareToken: '', claimedPay: 0 }
      const mover = { ...visit, id: 3, trade: '搬運', crewName: '阿力', told: null, shareToken: '', claimedPay: 0 }
      let state = { coming: [painter, cleaner, mover], calledOff: [] as object[] }
      const off = { calledOffAt: '2026-12-15T02:00:00Z' }
      const fetchMock = stubApi([], (url) => {
        if (url.endsWith('/acceptance-link')) {
          const left = state.coming.length === 3 ? [{ trade: '木作', startsOn: '2026-12-01', endsOn: '2026-12-02' }, { trade: '油漆', startsOn: '2027-01-05', endsOn: '2027-01-05', coming: true }] : []
          return { token: 'acc', canClose: left.length === 0, ...(left.length > 0 && { workLeft: { visits: left } }) }
        }
        if (url.endsWith('/call-off')) {
          state = { coming: [mover], calledOff: [{ ...painter, ...off }, { ...cleaner, ...off }] }
        }
        if (url.endsWith('/told')) {
          state = { ...state, calledOff: [{ ...painter, ...off, toldOffAt: '2026-12-15T03:00:00Z' }, { ...cleaner, ...off }] }
        }
        if (url.endsWith('/undo')) {
          state = { coming: [painter, cleaner, mover], calledOff: [] }
        }
        return url.includes('/leftover-visits') ? state : undefined
      })
      render(<PunchTab caseData={caseData} onChanged={() => undefined} />)
      await openStep('業主驗收')
      fireEvent.click(await screen.findByRole('button', { name: '驗收連結給業主' }))
      fireEvent.click(await screen.findByText('有人不用再進場？'))
      const picker = await screen.findByRole('group', { name: '哪些不用再進場？' })
      const painterBox = within(picker).getByRole('checkbox', { name: /油漆・阿德.*跟他說過 1\/4.*會留著：請款 NT\$.*5,000/ })
      expect(within(picker).getAllByRole('checkbox', { checked: false })).toHaveLength(3)
      expect(within(picker).getByRole('button', { name: '先選不用再進場的' })).toBeDisabled()
      fireEvent.click(painterBox)
      fireEvent.click(within(picker).getByRole('checkbox', { name: /清潔/ }))
      fireEvent.click(within(picker).getByRole('button', { name: '這 2 次不用再進場' }))

      const closed = await screen.findByRole('region', { name: '不用再進場的師傅' })
      expect(await screen.findByText('驗收連結')).toBeInTheDocument()
      expect(within(closed).getByText('還有 1 位沒通知')).toBeInTheDocument()
      expect(within(closed).getByText('沒跟他說過日期，不用通知')).toBeInTheDocument()
      const line = within(closed).getByRole('link', { name: '傳 LINE告訴油漆・阿德不用來了' })
      expect(decodeURIComponent(line.getAttribute('href') ?? '')).toContain('油漆工程原本 1/4（一）的進場取消，這次不用過來了。\n之前的請款照常處理。')
      fireEvent.click(line)
      expect(await within(closed).findByRole('link', { name: '再傳告訴油漆・阿德不用來了' })).toBeInTheDocument()
      fireEvent.click(within(closed).getByRole('button', { name: '全部復原' }))
      expect(await screen.findByText(/油漆・阿德已經知道不用來，記得再把日期傳給他/)).toBeInTheDocument()
      expect(requestsOf(fetchMock).filter((request) => request.includes('leftover'))).toEqual([
        'POST /api/cases/7/leftover-visits/call-off {"visitIds":[1,2]}',
        'POST /api/cases/7/leftover-visits/told {"visitIds":[1]}',
        'POST /api/cases/7/leftover-visits/undo {"visitIds":[1,2]}',
      ])
    })

    it('cancels a mistaken acceptance with a reason and keeps the old signature in sight', async () => {
      const kept = { id: 3, acceptedAt: '2026-12-20T02:00:00Z', acceptedBy: '林美華', signature: 'data:image/png;base64,AAAA', reason: '還沒做完就簽了', cancelledAt: '2026-12-21T02:00:00Z' }
      const fetchMock = stubApi([], (url) => {
        if (url.endsWith('/acceptance/cancel')) {
          return { holds: [], cancelled: [kept] }
        }
      })
      const onChanged = vi.fn()
      render(<PunchTab caseData={accepted} onChanged={onChanged} />)
      await openStep('業主驗收')
      fireEvent.click(await screen.findByRole('button', { name: '取消驗收' }))
      const confirm = await screen.findByRole('alertdialog', { name: '取消驗收' })
      fireEvent.click(within(confirm).getByRole('button', { name: '確定取消驗收' }))
      expect(await within(confirm).findByText('請選或寫下原因')).toBeInTheDocument()

      fireEvent.click(within(confirm).getByRole('button', { name: '還沒做完就簽了' }))
      fireEvent.click(within(confirm).getByRole('button', { name: '確定取消驗收' }))
      expect(await screen.findByText('取消過的驗收（1）')).toBeInTheDocument()
      expect(screen.getByText(/取消：還沒做完就簽了$/)).toBeInTheDocument()
      expect(screen.getByRole('img', { name: '林美華 的簽名', hidden: true })).toHaveAttribute('src', kept.signature)
      expect(onChanged).toHaveBeenCalled()
      expect(requestsOf(fetchMock)).toEqual(['POST /api/cases/7/acceptance/cancel {"reason":"還沒做完就簽了"}'])
    })

    it('says what has to be undone first', async () => {
      stubApi([], (url) => (url.endsWith('/acceptance') ? { holds: [{ kind: 'payment_requested', name: '第 3 期 驗收款', milestoneId: 12 }], cancelled: [] } : undefined))
      render(<PunchTab caseData={accepted} onChanged={() => undefined} />)
      await openStep('業主驗收')
      fireEvent.click(await screen.findByRole('button', { name: '取消驗收' }))
      const blocked = await screen.findByRole('group', { name: '不能取消驗收' })
      expect(within(blocked).getByText('「第 3 期 驗收款」已經請款，先撤回請款')).toBeInTheDocument()
      expect(within(blocked).getByRole('link', { name: '去撤回' })).toHaveAttribute('href', '/cases/7?tab=payments#payment-12')
      expect(screen.queryByRole('button', { name: '確定取消驗收' })).not.toBeInTheDocument()
    })
  })
})
