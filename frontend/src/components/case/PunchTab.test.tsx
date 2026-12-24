import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case, PunchItem } from '../../api/types.ts'
import PunchTab from './PunchTab.tsx'
import { settleEffects } from '../../test/settle.ts'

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
    return json(url.includes('/punch-items') ? items : [])
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('PunchTab', () => {
  afterEach(() => vi.unstubAllGlobals())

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

    expect(await screen.findByText('師傅回報已改善，待確認')).toBeInTheDocument()
    expect(screen.getByText(/師傅回報 1 項已改善/)).toBeInTheDocument()
    expect(screen.getByText(/阿明 於 .* 回報已改善：鉸鏈調好了/)).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '客浴 改善後照片' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /傳給木作師傅/ })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '確認已改善' }))
    await vi.waitFor(() => expect(calls).toContain('/api/punch-items/2/fixed'))
    fireEvent.click(screen.getByRole('button', { name: '退回請師傅再修' }))
    await vi.waitFor(() => expect(calls).toContain('/api/punch-items/2/reopen'))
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
        return json(url.includes('/punch-items') ? items : [])
      }),
    )
    render(<PunchTab caseData={caseData} onChanged={() => undefined} />)
    const open = (await screen.findByText('天花板裂縫')).closest('ul') as HTMLElement
    expect(within(open).queryByText('開關面板歪')).toBeNull()
    expect(screen.getByText('已改善 1 項').closest('details')).not.toHaveAttribute('open')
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

    fireEvent.click(screen.getAllByRole('button', { name: '已改善' })[0])
    expect(await within(open).findByRole('button', { name: '重新列為待改善' })).toBeVisible()
    expect(within(open).getByText('天花板裂縫')).toBeInTheDocument()
    expect(screen.getByText('已改善 1 項')).toBeInTheDocument()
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
    const [first, second] = await screen.findAllByRole('button', { name: '已改善' })

    fireEvent.click(first)
    await vi.waitFor(() => expect(reloads).toHaveLength(1))
    fireEvent.click(second)
    await vi.waitFor(() => expect(reloads).toHaveLength(2))

    await act(async () => reloads[1]())
    await waitFor(() => expect(screen.getAllByRole('button', { name: '重新列為待改善' })).toHaveLength(2))
    await act(async () => reloads[0]())
    await settleEffects()
    expect(screen.getAllByRole('button', { name: '重新列為待改善' })).toHaveLength(2)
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
})
