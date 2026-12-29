import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { todayInTaipei } from '../lib/format.ts'
import { listQuickDrafts } from '../lib/quickDrafts.ts'
import { rememberSignedIn } from '../lib/sessionHint.ts'
import { stubLocks } from '../test/locks.ts'
import SiteLogFormPage from './SiteLogFormPage.tsx'

const log = { id: 5, caseId: 7, logDate: '2026-12-08', summary: '浴室放水', concealedWork: false, photoIds: [], createdAt: '' }

function jsonResponse(body: unknown, status = 200) {
  return new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function renderEditPage() {
  render(
    <MemoryRouter initialEntries={['/cases/7/site-logs/5/edit']}>
      <Routes>
        <Route path="/cases/:caseId/site-logs/:logId/edit" element={<SiteLogFormPage />} />
        <Route path="/cases/:caseId" element={<CasePage />} />
      </Routes>
    </MemoryRouter>,
  )
}

function CasePage() {
  const { search, hash } = useLocation()
  return <p>{`案件頁 ${search}${hash}`}</p>
}

describe('SiteLogFormPage editing', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('loads the log and saves the correction', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (init?.method === 'PUT') {
        expect(url).toContain('/api/site-logs/5')
        expect(JSON.parse(String(init.body))).toEqual({ logDate: '2026-12-08', summary: '浴室防水', concealedWork: false, onlyMe: false, photoIds: [], stopReason: '', captions: {} })
        return Promise.resolve(jsonResponse(log))
      }
      return Promise.resolve(jsonResponse(url.endsWith('/site-logs') ? [log] : []))
    })
    vi.stubGlobal('fetch', fetchMock)
    renderEditPage()
    const summary = await screen.findByDisplayValue('浴室放水')
    expect(screen.getByRole('heading', { name: '編輯施工日誌' })).toBeTruthy()
    fireEvent.change(summary, { target: { value: '浴室防水' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存日誌' }))
    await screen.findByText('案件頁 ?tab=logs#site-log-5')
  })

  it('deletes only after a second confirmation', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'DELETE') {
        return Promise.resolve(jsonResponse(null, 204))
      }
      return Promise.resolve(jsonResponse(String(input).endsWith('/site-logs') ? [log] : []))
    })
    vi.stubGlobal('fetch', fetchMock)
    renderEditPage()
    fireEvent.click(await screen.findByRole('button', { name: '刪除這篇日誌' }))
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: '確定刪除' }))
    await screen.findByText(/^案件頁/)
    await waitFor(() => expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(true))
  })
})

describe('SiteLogFormPage new log draft', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  function renderNewPage(state?: unknown) {
    return render(
      <MemoryRouter initialEntries={[{ pathname: '/cases/7/site-logs/new', state }]}>
        <Routes>
          <Route path="/cases/:caseId/site-logs/new" element={<SiteLogFormPage />} />
          <Route path="/cases/:caseId" element={<CasePage />} />
        </Routes>
      </MemoryRouter>,
    )
  }

  it('帶入到場清單做完的事，重新整理不會再加一次', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse([]))))
    const page = renderNewPage({ siteVisit: { lines: ['看過水電：水平一致'], leftOut: true } })
    expect(await screen.findByDisplayValue('看過水電：水平一致')).toBeInTheDocument()
    expect(screen.getByText(/業主可能看得到日誌/)).toBeInTheDocument()
    page.unmount()
    renderNewPage()
    expect(await screen.findByDisplayValue('看過水電：水平一致')).toBeInTheDocument()
  })

  it('到場清單拍的照片按一下就帶進當天的日誌', async () => {
    const shot = { source: 'crew', id: 3, trade: '拆除', crewName: '', name: '拆完現況', takenOn: todayInTaipei(), photoIds: [31, 32] }
    const others = [{ ...shot, id: 4, takenOn: '2026-01-01' }, { ...shot, id: 5, crewName: '阿力' }]
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(String(input).endsWith('/concealed-photos') ? [shot, ...others] : []))))
    renderNewPage()
    fireEvent.click(await screen.findByRole('button', { name: '＋ 帶入到場拍的 2 張照片' }))
    expect(screen.queryByRole('button', { name: /帶入到場拍的/ })).toBeNull()
    await waitFor(() => expect(JSON.stringify({ ...localStorage })).toContain('31,32'))
  })

  it('restores unsaved text after leaving the page and clears it once saved', async () => {
    const fetchMock = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'POST') {
        return Promise.resolve(jsonResponse({ ...log, id: 6 }, 201))
      }
      return Promise.resolve(jsonResponse([]))
    })
    vi.stubGlobal('fetch', fetchMock)
    const first = renderNewPage()
    fireEvent.change(screen.getByLabelText('今日施工內容'), { target: { value: '木工封板' } })
    first.unmount()

    renderNewPage()
    expect(screen.getByDisplayValue('木工封板')).toBeTruthy()
    expect(screen.getByText(/還沒儲存的內容/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '儲存日誌' }))
    await screen.findByText('案件頁 ?tab=logs#site-log-6')
    expect(localStorage.getItem('siteLogDraft:7')).toBeNull()
  })

  it('starts over when the restored draft is discarded', () => {
    localStorage.setItem(
      'siteLogDraft:7',
      JSON.stringify({ logDate: '2026-12-09', summary: '舊內容', concealedWork: false, photoIds: [], savedAt: '2026-12-09T08:00:00Z' }),
    )
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse([]))))
    renderNewPage()
    fireEvent.click(screen.getByRole('button', { name: '清空重寫' }))
    expect(screen.getByRole('alertdialog', { name: '清空重寫' })).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: '留著' }))
    expect(screen.getByDisplayValue('舊內容')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '清空重寫' })).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: '清空重寫' }))
    fireEvent.click(screen.getByRole('button', { name: '確定清空重寫' }))
    expect(screen.queryByDisplayValue('舊內容')).toBeNull()
    expect(screen.queryByText(/還沒儲存的內容/)).toBeNull()
    expect(localStorage.getItem('siteLogDraft:7')).toBeNull()
  })

  it('brings a crew done report of that day into a new log', async () => {
    const report = {
      id: 3, caseId: 7, caseName: '王宅', caseAddress: '', trade: '水電', crewName: '阿明', crewPhone: '', startsOn: '2026-12-07', endsOn: '2026-12-08', note: '',
      confirmedAt: null, confirmedBy: '', doneAt: '2026-12-08T09:00:00Z', doneBy: '阿明', doneNote: '管線已試壓', unfinished: [], photoIds: [41, 42],
    }
    const bodies: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') {
          bodies.push(JSON.parse(String(init.body)))
          return Promise.resolve(jsonResponse(log, 201))
        }
        return Promise.resolve(jsonResponse(String(input).endsWith('/schedule') ? [report] : []))
      }),
    )
    render(
      <MemoryRouter initialEntries={['/cases/7/site-logs/new']}>
        <Routes>
          <Route path="/cases/:caseId/site-logs/new" element={<SiteLogFormPage />} />
          <Route path="/cases/:caseId" element={<CasePage />} />
        </Routes>
      </MemoryRouter>,
    )
    fireEvent.change(screen.getByLabelText('日期'), { target: { value: '2026-12-08' } })
    fireEvent.click(await screen.findByRole('button', { name: '＋ 水電（阿明）完工・2 張照片' }))
    expect(screen.getByLabelText('12/8（二）施工內容')).toHaveValue('水電：管線已試壓')
    fireEvent.click(screen.getByRole('button', { name: '儲存日誌' }))
    await screen.findByText(/^案件頁/)
    expect(bodies[0]).toMatchObject({ siteLog: { logDate: '2026-12-08', summary: '水電：管線已試壓', photoIds: [41, 42], crews: ['水電（阿明）'] } })
    localStorage.clear()
  })
})

describe('SiteLogFormPage crew prefill', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  const crew = {
    id: 3, caseId: 7, caseName: '王宅', caseAddress: '', trade: '木作', crewName: '阿木', crewPhone: '', startsOn: '2026-12-07', endsOn: '2026-12-09', note: '',
    confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [],
    laborDays: [{ workOn: '2026-12-08', workers: 2, note: '', reportedBy: '', reportedAt: '', correctedAt: null }],
  }

  let posted: unknown[] = []

  function renderPrefill(workCalendar: unknown) {
    posted = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'POST') {
          posted.push(JSON.parse(String(init.body)))
          return Promise.resolve(jsonResponse({ id: 6, addedToLog: false, changed: false }))
        }
        if (url.endsWith('/schedule')) {
          return Promise.resolve(jsonResponse([crew]))
        }
        return Promise.resolve(jsonResponse(url.endsWith('/cases/7') ? { id: 7, workCalendar } : []))
      }),
    )
    render(
      <MemoryRouter initialEntries={['/cases/7/site-logs/new']}>
        <Routes>
          <Route path="/cases/:caseId/site-logs/new" element={<SiteLogFormPage />} />
        </Routes>
      </MemoryRouter>,
    )
    fireEvent.change(screen.getByLabelText('日期'), { target: { value: '2026-12-08' } })
  }

  it('fills in who is there, lets it be corrected and saves it apart from the text', async () => {
    renderPrefill({ offWeekdays: [], offDates: [] })
    const crewChip = await screen.findByRole('button', { name: '木作（阿木）2 人' })
    expect(crewChip).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: '＋ 其他人' }))
    fireEvent.change(screen.getByLabelText('其他在場的人'), { target: { value: '冷氣 1 人' } })
    fireEvent.keyDown(screen.getByLabelText('其他在場的人'), { key: 'Enter' })
    fireEvent.click(crewChip)
    expect(crewChip).toHaveAttribute('aria-pressed', 'false')
    fireEvent.change(screen.getByLabelText('12/8（二）施工內容'), { target: { value: '開工' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存日誌' }))
    await waitFor(() => expect(posted).toHaveLength(1))
    expect(posted[0]).toMatchObject({ siteLog: { summary: '開工', crews: ['冷氣 1 人'] } })
  })

  it('leaves crews that were only scheduled on an earlier day off the record', async () => {
    renderPrefill({ offWeekdays: [], offDates: [] })
    fireEvent.change(screen.getByLabelText('日期'), { target: { value: '2026-12-09' } })
    expect(await screen.findByRole('button', { name: '木作（阿木）' })).toHaveAttribute('aria-pressed', 'false')
    fireEvent.change(screen.getByLabelText('12/9（三）施工內容'), { target: { value: '補記' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存日誌' }))
    await waitFor(() => expect(posted).toHaveLength(1))
    expect(posted[0]).toMatchObject({ siteLog: { logDate: '2026-12-09', summary: '補記' } })
    expect((posted[0] as { siteLog: object }).siteLog).not.toHaveProperty('crews')
  })

  it('shows the off day hint instead of the button on a non-working day', async () => {
    renderPrefill({ offWeekdays: [], offDates: [{ date: '2026-12-08', reason: '颱風假' }] })
    await screen.findByText('這天是不施工日（颱風假）')
    expect(screen.queryByRole('button', { name: /^木作/ })).toHaveAttribute('aria-pressed', 'true')
  })
})

describe('SiteLogFormPage phrases', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  const defaults = [
    { id: 1, trade: '泥作', phrase: '泥作打底' },
    { id: 2, trade: '清潔', phrase: '現場清潔完成' },
  ]

  function renderWithPhrases(onWrite: (method: string, url: string, body: unknown) => Response) {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method && init.method !== 'GET') {
          return Promise.resolve(onWrite(init.method, url, init.body ? JSON.parse(String(init.body)) : null))
        }
        return Promise.resolve(jsonResponse(url.endsWith('/site-log-phrases') ? defaults : []))
      }),
    )
    render(
      <MemoryRouter initialEntries={['/cases/7/site-logs/new']}>
        <Routes>
          <Route path="/cases/:caseId/site-logs/new" element={<SiteLogFormPage />} />
        </Routes>
      </MemoryRouter>,
    )
  }

  it('appends a tapped phrase on a new line', async () => {
    renderWithPhrases(() => jsonResponse(null, 204))
    fireEvent.change(screen.getByLabelText('今日施工內容'), { target: { value: '拆除完成' } })
    fireEvent.click(await screen.findByRole('button', { name: '＋ 泥作打底' }))
    expect(screen.getByLabelText('今日施工內容')).toHaveValue('拆除完成\n泥作打底')
    fireEvent.click(screen.getByRole('button', { name: '清潔' }))
    fireEvent.click(screen.getByRole('button', { name: '＋ 現場清潔完成' }))
    expect(screen.getByLabelText('今日施工內容')).toHaveValue('拆除完成\n泥作打底\n現場清潔完成')
  })

  it('adds and deletes phrases in manage mode', async () => {
    const writes: { method: string; url: string; body: unknown }[] = []
    renderWithPhrases((method, url, body) => {
      writes.push({ method, url, body })
      return method === 'POST' ? jsonResponse({ id: 9, trade: '泥作', phrase: '貼磚完成' }, 201) : jsonResponse(null, 204)
    })
    fireEvent.click(await screen.findByRole('button', { name: '管理' }))
    expect(screen.getByLabelText('常用句的工種')).toHaveValue('泥作')
    fireEvent.change(screen.getByLabelText('新增常用句'), { target: { value: '貼磚完成' } })
    fireEvent.keyDown(screen.getByLabelText('新增常用句'), { key: 'Enter' })
    await screen.findByRole('button', { name: '刪除常用句：貼磚完成' })
    expect(writes[0]).toEqual({ method: 'POST', url: '/api/site-log-phrases', body: { trade: '泥作', phrase: '貼磚完成' } })
    fireEvent.click(screen.getByRole('button', { name: '刪除常用句：泥作打底' }))
    fireEvent.click(within(screen.getByRole('alertdialog', { name: '刪除常用句「泥作打底」' })).getByRole('button', { name: '確定刪除' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: '刪除常用句：泥作打底' })).toBeNull())
    expect(writes[1]).toMatchObject({ method: 'DELETE', url: '/api/site-log-phrases/1' })
    fireEvent.click(screen.getByRole('button', { name: '完成' }))
    expect(screen.getByRole('button', { name: '＋ 貼磚完成' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: '儲存日誌' })).toBeTruthy()
  })
  it('needs a reason when the day is marked as stopped and saves it', async () => {
    const bodies: unknown[] = []
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'PUT') {
        bodies.push(JSON.parse(String(init.body)))
        return Promise.resolve(jsonResponse(log))
      }
      return Promise.resolve(jsonResponse(String(input).endsWith('/site-logs') ? [log] : []))
    })
    vi.stubGlobal('fetch', fetchMock)
    renderEditPage()
    await screen.findByDisplayValue('浴室放水')
    expect(screen.queryByRole('group', { name: '停工原因' })).toBeNull()
    fireEvent.click(screen.getByRole('checkbox', { name: /^[今這]天停工$/ }))
    fireEvent.click(screen.getByRole('button', { name: '儲存日誌' }))
    expect(await screen.findByText('請選停工原因')).toBeTruthy()
    expect(bodies).toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: '天候（下雨／颱風）' }))
    expect(screen.getByRole('button', { name: '天候（下雨／颱風）' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: '儲存日誌' }))
    await screen.findByText(/^案件頁/)
    expect(bodies).toEqual([{ logDate: '2026-12-08', summary: '浴室放水', concealedWork: false, onlyMe: false, photoIds: [], stopReason: 'weather', captions: {} }])
  })

  it('warns without blocking when a crew reported workers on the stopped day', async () => {
    const bodies: unknown[] = []
    const schedule = [
      { id: 3, caseId: 7, trade: '泥作', crewName: '', startsOn: '2026-12-01', endsOn: '2026-12-20', doneAt: null, photoIds: [], laborDays: [{ workOn: '2026-12-08', workers: 2, note: '', reportedBy: '阿明', reportedAt: '', correctedAt: null }] },
    ]
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (init?.method === 'PUT') {
        bodies.push(JSON.parse(String(init.body)))
        return Promise.resolve(jsonResponse(log))
      }
      if (url.endsWith('/schedule')) {
        return Promise.resolve(jsonResponse(schedule))
      }
      return Promise.resolve(jsonResponse(url.endsWith('/site-logs') ? [log] : []))
    })
    vi.stubGlobal('fetch', fetchMock)
    renderEditPage()
    const date = await screen.findByDisplayValue('2026-12-08')
    await screen.findByRole('button', { name: /泥作/ })
    expect(screen.queryByText(/回報出工/)).toBeNull()
    fireEvent.click(screen.getByRole('checkbox', { name: /^[今這]天停工$/ }))
    expect(screen.getByText('這天師傅回報出工：泥作 2 人，確定要記停工？（仍可儲存）')).toBeTruthy()
    fireEvent.change(date, { target: { value: '2026-12-09' } })
    expect(screen.queryByText(/回報出工/)).toBeNull()
    fireEvent.change(date, { target: { value: '2026-12-08' } })
    fireEvent.click(screen.getByRole('button', { name: '天候（下雨／颱風）' }))
    fireEvent.click(screen.getByRole('button', { name: '儲存日誌' }))
    await screen.findByText(/^案件頁/)
    expect(bodies).toEqual([{ logDate: '2026-12-08', summary: '浴室放水', concealedWork: false, onlyMe: false, photoIds: [], stopReason: 'weather', captions: {} }])
  })
})

describe('SiteLogFormPage photos and connection', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    localStorage.clear()
  })

  const withPhotos = { ...log, summary: '現場照片', photoIds: [3, 4, 5], captions: { 4: '給水管' } }

  it('reorders, captions, removes and brings back photos before saving', async () => {
    const bodies: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'PUT') {
          bodies.push(JSON.parse(String(init.body)))
          return Promise.resolve(jsonResponse(withPhotos))
        }
        return Promise.resolve(jsonResponse(String(input).endsWith('/site-logs') ? [withPhotos] : []))
      }),
    )
    renderEditPage()
    expect(await screen.findByLabelText('照片 2 的說明')).toHaveValue('給水管')
    expect(screen.getByLabelText('12/8（二）施工內容')).toHaveValue('')
    fireEvent.click(screen.getByRole('button', { name: '照片 2 往前移' }))
    fireEvent.change(screen.getByLabelText('照片 3 的說明'), { target: { value: '插座' } })
    fireEvent.click(screen.getByRole('button', { name: '移除照片 2' }))
    expect(screen.getAllByRole('img', { name: /^照片/ })).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: '復原「照片 2」' }))
    fireEvent.click(screen.getByRole('button', { name: '儲存日誌' }))
    await screen.findByText(/^案件頁/)
    expect(bodies[0]).toMatchObject({ summary: '', photoIds: [4, 3, 5], captions: { 4: '給水管', 5: '插座' } })
  })

  it('hands a log written without a connection to the queue of the quick notes', async () => {
    const unlock = stubLocks()
    rememberSignedIn(true)
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))))
    render(
      <MemoryRouter initialEntries={['/cases/7/site-logs/new']}>
        <Routes>
          <Route path="/cases/:caseId/site-logs/new" element={<SiteLogFormPage />} />
          <Route path="/cases/:caseId" element={<CasePage />} />
        </Routes>
      </MemoryRouter>,
    )
    fireEvent.click(screen.getByRole('button', { name: '儲存日誌' }))
    expect(await screen.findByText('先拍張照，或寫一句今天做了什麼')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('今日施工內容'), { target: { value: '地下室放樣' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存日誌' }))
    await screen.findByText('案件頁 ?tab=logs')
    expect(listQuickDrafts()).toMatchObject([{ kind: 'log', caseId: 7, refused: '', value: { summary: '地下室放樣', stopReason: '' } }])
    expect(listQuickDrafts()[0].pressed).not.toBeNull()
    expect(localStorage.getItem('siteLogDraft:7')).toBeNull()
    unlock()
  })
})
