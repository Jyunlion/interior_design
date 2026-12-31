import { act, waitFor, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { forgetIssuesInvoices, rememberIssuesInvoices } from '../lib/receiptNo.ts'
import { emptyLifestyle } from '../lib/intakeLifestyle.ts'
import CaseFormPage from './CaseFormPage.tsx'

describe('CaseFormPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    forgetIssuesInvoices()
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView')
  })

  it('saves site rules with a new case', async () => {
    const bodies: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        bodies.push(JSON.parse(String(init?.body)))
        return Promise.resolve(new Response(JSON.stringify({ id: 7 }), { status: 201, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    render(
      <MemoryRouter initialEntries={['/cases/new']}>
        <Routes>
          <Route path="/cases/new" element={<CaseFormPage />} />
          <Route path="/cases/:caseId" element={<p>案件頁</p>} />
        </Routes>
      </MemoryRouter>,
    )

    fireEvent.change(screen.getByLabelText('案件名稱'), { target: { value: '林宅' } })
    const rules = screen.getByLabelText(/^工地須知/)
    expect(rules).toHaveAttribute('maxlength', '1000')
    fireEvent.change(rules, { target: { value: '管理室 02-2700-1234\n大門密碼 1234#' } })
    fireEvent.click(screen.getByRole('button', { name: '建立案件' }))

    expect(await screen.findByText('案件頁')).toBeInTheDocument()
    expect(bodies[0]).toMatchObject({ name: '林宅', siteRules: '管理室 02-2700-1234\n大門密碼 1234#' })
  })

  it.each([
    ['typed by hand', '/cases/new', '/api/cases'],
    ['from an intake', '/cases/new?intake=5', '/api/client-intakes/5/case'],
  ])('keeps one case %s when the invoice info fails to save, and says the case is there', async (_, page, createPath) => {
    rememberIssuesInvoices(true)
    const creations: { name: string; key: string }[] = []
    let invoiceSaves = 0
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'POST' && url === createPath) {
          creations.push(JSON.parse(String(init.body)))
        }
        if (init?.method === 'PUT' && url === '/api/cases/7/invoice-info' && ++invoiceSaves === 1) {
          return Promise.reject(new TypeError('Failed to fetch'))
        }
        const intake = { id: 5, contactName: '林小姐', phone: '', address: '', areaPing: 0, budget: 0, houseType: '', spaces: '', finishBy: '', lifestyle: emptyLifestyle, photoIds: [], referencePhotoIds: [] }
        return Promise.resolve(new Response(JSON.stringify(url === '/api/client-intakes/5' ? intake : { id: 7 }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    render(
      <MemoryRouter initialEntries={[page]}>
        <Routes>
          <Route path="/cases/new" element={<CaseFormPage />} />
          <Route path="/cases/:caseId" element={<p>案件頁</p>} />
        </Routes>
      </MemoryRouter>,
    )
    fireEvent.change(await screen.findByLabelText('案件名稱'), { target: { value: '林宅' } })
    fireEvent.click(await screen.findByRole('button', { name: '個人', hidden: true }))
    fireEvent.click(screen.getByRole('button', { name: '建立案件' }))

    expect(await screen.findByText('案件已經建立，發票資訊還沒存。')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '返回' })).toHaveAttribute('href', '/cases/7')
    fireEvent.change(screen.getByLabelText('案件名稱'), { target: { value: '林宅二樓' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))

    expect(await screen.findByText('案件頁')).toBeInTheDocument()
    expect(creations.map(({ name }) => name)).toEqual(['林宅', '林宅二樓'])
    expect(creations[0].key).toMatch(/^[0-9a-f]{32}:/)
    expect(creations[1].key).toBe(creations[0].key)
    expect(invoiceSaves).toBe(2)
  })

  it('starts a new case for the client of an earlier one', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const body = String(input).endsWith('/cases/7') ? { id: 7, name: '信義區陳宅', clientName: '陳小姐', clientPhone: '0912-000-111', address: '台北市信義區松仁路 100 號', budget: 1_200_000, notes: '舊案備註' } : { throughYear: 2027 }
        return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    render(
      <MemoryRouter initialEntries={['/cases/new?client=7']}>
        <Routes>
          <Route path="/cases/new" element={<CaseFormPage />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(await screen.findByText(/已帶入「信義區陳宅」的業主資料/)).toBeInTheDocument()
    expect(screen.getByLabelText('業主姓名')).toHaveValue('陳小姐')
    expect(screen.getByLabelText('業主電話')).toHaveValue('0912-000-111')
    expect(screen.getByLabelText('地址')).toHaveValue('台北市信義區松仁路 100 號')
    expect(screen.getByLabelText('案件名稱')).toHaveValue('')
    expect(screen.queryByDisplayValue('舊案備註')).toBeNull()
  })

  it('says the crew sees the case name and takes the client out of it in one tap', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify({ throughYear: 2027 }), { status: 200, headers: { 'Content-Type': 'application/json' } }))))
    render(
      <MemoryRouter initialEntries={['/cases/new']}>
        <Routes>
          <Route path="/cases/new" element={<CaseFormPage />} />
        </Routes>
      </MemoryRouter>,
    )
    await act(async () => undefined)
    const name = screen.getByLabelText('案件名稱')
    fireEvent.change(name, { target: { value: '王先生 信義區住宅' } })
    expect(screen.getByText('師傅也看得到案名，裡面有業主的稱呼。')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '改成「信義區住宅」' }))
    expect(name).toHaveValue('信義區住宅')
    expect(screen.queryByText(/師傅也看得到案名/)).toBeNull()
  })

  it('warns near the holiday toggle only when case dates pass the holiday data year', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(JSON.stringify({ throughYear: 2027 }), { status: 200, headers: { 'Content-Type': 'application/json' } }))),
    )
    render(
      <MemoryRouter initialEntries={['/cases/new']}>
        <Routes>
          <Route path="/cases/new" element={<CaseFormPage />} />
        </Routes>
      </MemoryRouter>,
    )
    const finish = screen.getByLabelText(/預計完工/)
    fireEvent.change(finish, { target: { value: '2027-12-31' } })
    await act(async () => undefined)
    expect(screen.queryByText(/國定假日資料只到/)).not.toBeInTheDocument()
    fireEvent.change(finish, { target: { value: '2028-01-10' } })
    expect(await screen.findByText(/國定假日資料只到 2027 年/)).toBeInTheDocument()
    fireEvent.click(screen.getByLabelText(/國定假日不施工/))
    expect(screen.queryByText(/國定假日資料只到/)).not.toBeInTheDocument()
  })

  it('saves non-working days and allowed hours with a new case, Sunday and holidays off by default', async () => {
    const bodies: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        bodies.push(JSON.parse(String(init?.body)))
        return Promise.resolve(new Response(JSON.stringify({ id: 7 }), { status: 201, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    render(
      <MemoryRouter initialEntries={['/cases/new']}>
        <Routes>
          <Route path="/cases/new" element={<CaseFormPage />} />
          <Route path="/cases/:caseId" element={<p>案件頁</p>} />
        </Routes>
      </MemoryRouter>,
    )

    fireEvent.change(screen.getByLabelText('案件名稱'), { target: { value: '信義大樓' } })
    expect(screen.getByRole('button', { name: '週日不施工' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByLabelText(/國定假日不施工/)).toBeChecked()
    fireEvent.click(screen.getByRole('button', { name: '週六不施工' }))
    fireEvent.change(screen.getByLabelText(/其他不施工日/), { target: { value: '2027-01-09' } })
    fireEvent.click(screen.getByRole('button', { name: '加入' }))
    fireEvent.change(screen.getByLabelText(/其他不施工日/), { target: { value: '2027-01-05' } })
    fireEvent.click(screen.getByRole('button', { name: '加入' }))
    fireEvent.click(screen.getByRole('button', { name: '移除 1/5（二）' }))
    fireEvent.click(screen.getByRole('button', { name: '復原「1/5（二）」' }))
    expect(within(screen.getByRole('group', { name: '已加入的不施工日' })).getAllByRole('button').map((day) => day.textContent)).toEqual(['1/5（二） ✕', '1/9（六） ✕'])
    expect(screen.getByRole('button', { name: '移除 1/5（二）' })).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: '移除 1/9（六）' }))
    fireEvent.change(screen.getByLabelText(/可施工時間/), { target: { value: '平日 08:30–17:30' } })
    fireEvent.click(screen.getByRole('button', { name: '建立案件' }))

    expect(await screen.findByText('案件頁')).toBeInTheDocument()
    expect(bodies[0]).toMatchObject({ offWeekdays: [0, 6], workOnHolidays: false, extraOffDates: ['2027-01-05'], workHours: '平日 08:30–17:30' })
  })

  it('saves the client budget written in 萬 and rejects text that is not a number', async () => {
    const bodies: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        bodies.push(JSON.parse(String(init?.body)))
        return Promise.resolve(new Response(JSON.stringify({ id: 7 }), { status: 201, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    render(
      <MemoryRouter initialEntries={['/cases/new']}>
        <Routes>
          <Route path="/cases/new" element={<CaseFormPage />} />
          <Route path="/cases/:caseId" element={<p>案件頁</p>} />
        </Routes>
      </MemoryRouter>,
    )

    fireEvent.change(screen.getByLabelText('案件名稱'), { target: { value: '林宅' } })
    const budget = screen.getByLabelText(/業主預算/)
    fireEvent.change(budget, { target: { value: '很多' } })
    fireEvent.click(screen.getByRole('button', { name: '建立案件' }))
    expect(await screen.findByText(/預算請填數字/)).toBeInTheDocument()
    expect(budget).toHaveAttribute('aria-invalid', 'true')
    expect(bodies).toHaveLength(0)

    fireEvent.change(budget, { target: { value: '120' } })
    expect(budget.closest('.budget-field')).toHaveTextContent('萬')
    fireEvent.change(budget, { target: { value: '120萬' } })
    expect(screen.getByText('NT$ 1,200,000（120 萬）')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '建立案件' }))
    expect(await screen.findByText('案件頁')).toBeInTheDocument()
    expect(bodies[0]).toMatchObject({ name: '林宅', budget: 1200000 })
  })

  it('pre-fills a new case from a client intake and creates it through the intake', async () => {
    const calls: { method: string; url: string; body: unknown }[] = []
    const intake = {
      id: 4, token: 't', label: '王小姐', note: '', status: 'submitted', contactName: '王美麗', phone: '0912345678', address: '台北市大安區',
      areaPing: 32.5, budget: 1500000, houseType: 'resale', spaces: '三房兩廳', finishBy: '2027-06', lifestyle: emptyLifestyle, photoIds: [11, 12], referencePhotoIds: [13],
      createdAt: '2026-12-01T00:00:00Z', submittedAt: '2026-12-02T00:00:00Z', updatedAt: null, disabledAt: null, caseId: null, convertedAt: null,
    }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        calls.push({ method, url: String(input), body: init?.body ? JSON.parse(String(init.body)) : undefined })
        const body = method === 'GET' ? intake : { id: 9 }
        return Promise.resolve(new Response(JSON.stringify(body), { status: method === 'GET' ? 200 : 201, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    render(
      <MemoryRouter initialEntries={['/cases/new?intake=4']}>
        <Routes>
          <Route path="/cases/new" element={<CaseFormPage />} />
          <Route path="/cases/:caseId" element={<p>案件頁</p>} />
        </Routes>
      </MemoryRouter>,
    )

    expect(await screen.findByDisplayValue('王美麗 台北市大安區')).toBeInTheDocument()
    expect(screen.getByLabelText('業主電話')).toHaveValue('0912345678')
    expect(screen.getByLabelText('坪數')).toHaveValue('32.5')
    expect(screen.getByLabelText(/業主預算/)).toHaveValue('150')
    expect((screen.getByLabelText('想怎麼住、備註') as HTMLTextAreaElement).value).toContain('屋況：中古屋')
    expect(screen.getByText(/2 張現況照片會放進第一篇施工日誌，1 張參考照片會另放一篇/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '建立案件' }))

    expect(await screen.findByText('案件頁')).toBeInTheDocument()
    const created = calls.find((call) => call.method === 'POST')
    expect(created?.url).toContain('/api/client-intakes/4/case')
    expect(created?.body).toMatchObject({ clientName: '王美麗', clientPhone: '0912345678', address: '台北市大安區', areaPing: 32.5, budget: 1500000 })
  })

  it('goes on to the estimate when the designer started from there', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(JSON.stringify({ id: 9, photoIds: [], referencePhotoIds: [], contactName: '', label: '', budget: 0, areaPing: 0, spaces: '', houseType: '', lifestyle: emptyLifestyle }), { headers: { 'Content-Type': 'application/json' } }))),
    )
    render(
      <MemoryRouter initialEntries={['/cases/new?intake=4&then=estimate']}>
        <Routes>
          <Route path="/cases/new" element={<CaseFormPage />} />
          <Route path="/cases/:caseId/estimate" element={<p>概算頁</p>} />
        </Routes>
      </MemoryRouter>,
    )
    await screen.findByText(/已帶入新客需求調查/)
    fireEvent.change(screen.getByLabelText('案件名稱'), { target: { value: '王宅' } })
    fireEvent.click(screen.getByRole('button', { name: '建立案件' }))
    expect(await screen.findByText('概算頁')).toBeInTheDocument()
  })

  it('edits per-trade warranty lines and saves them with the case', async () => {
    const saved: { method: string; url: string; body: unknown }[] = []
    const existing = {
      id: 3,
      name: '王宅',
      clientName: '王先生',
      clientPhone: '',
      address: '',
      areaPing: 0,
      needsPermit: false,
      permitStage: '',
      notes: '',
      warrantyStart: '2026-01-10',
      warrantyMonths: 12,
      startOn: '',
      finishOn: '',
      siteRules: '',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
      archivedAt: null,
      acceptedAt: null,
      acceptedBy: '',
      acceptanceSigned: false,
      warranty: null,
      summary: {},
    }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        const method = init?.method ?? 'GET'
        if (method !== 'GET') {
          saved.push({ method, url, body: JSON.parse(String(init?.body)) })
        }
        const json = (value: unknown) => Promise.resolve(new Response(JSON.stringify(value), { status: 200, headers: { 'Content-Type': 'application/json' } }))
        if (url.endsWith('/warranty-items')) {
          return json(method === 'GET' ? [{ trade: '防水', months: 36, note: '', warranty: null }] : [])
        }
        return json(existing)
      }),
    )
    render(
      <MemoryRouter initialEntries={['/cases/3/edit']}>
        <Routes>
          <Route path="/cases/:caseId/edit" element={<CaseFormPage />} />
          <Route path="/cases/:caseId" element={<p>案件頁</p>} />
        </Routes>
      </MemoryRouter>,
    )

    expect(await screen.findByDisplayValue('防水')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '帶入常用保固' }))
    expect(screen.getAllByLabelText('工種').map((input) => (input as HTMLInputElement).value)).toEqual(['防水', '水電', '系統櫃', '木作', '油漆'])
    fireEvent.click(screen.getByRole('button', { name: '刪除木作保固' }))
    fireEvent.change(screen.getAllByLabelText('說明（選填）')[0], { target: { value: '浴室、陽台' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))

    expect(await screen.findByText('案件頁')).toBeInTheDocument()
    expect(saved[0]).toEqual({
      method: 'PUT',
      url: '/api/cases/3/warranty-items',
      body: {
        items: [
          { trade: '防水', months: 36, note: '浴室、陽台' },
          { trade: '水電', months: 24, note: '' },
          { trade: '系統櫃', months: 24, note: '' },
          { trade: '油漆', months: 12, note: '' },
        ],
      },
    })
    expect(saved[1]).toMatchObject({ method: 'PUT', url: '/api/cases/3' })
  })

  it('stops on an invalid warranty line before saving anything', async () => {
    const methods: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        methods.push(init?.method ?? 'GET')
        const body = String(input).endsWith('/warranty-items') ? [] : { id: 3, name: '王宅', warrantyStart: '', warrantyMonths: 12, finishOn: '', summary: {} }
        return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    render(
      <MemoryRouter initialEntries={['/cases/3/edit']}>
        <Routes>
          <Route path="/cases/:caseId/edit" element={<CaseFormPage />} />
        </Routes>
      </MemoryRouter>,
    )
    fireEvent.click(await screen.findByRole('button', { name: '＋ 新增一項' }))
    fireEvent.change(screen.getByLabelText('工種'), { target: { value: '磁磚' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(await screen.findByText('「磁磚」的保固月數請填 1 到 120 的整數')).toBeInTheDocument()
    expect(methods.every((method) => method === 'GET')).toBe(true)
  })

  it('points at the area field when it is not a number instead of only showing an error at the bottom', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const scroll = vi.fn()
    HTMLElement.prototype.scrollIntoView = scroll
    render(
      <MemoryRouter initialEntries={['/cases/new']}>
        <Routes>
          <Route path="/cases/new" element={<CaseFormPage />} />
        </Routes>
      </MemoryRouter>,
    )

    fireEvent.change(screen.getByLabelText('案件名稱'), { target: { value: '林宅' } })
    const area = screen.getByRole('textbox', { name: /^坪數/ })
    expect(area).toHaveAttribute('inputmode', 'decimal')
    fireEvent.change(area, { target: { value: '約3' } })
    fireEvent.click(screen.getByRole('button', { name: '建立案件' }))

    const message = await screen.findByText('坪數請只填數字，例如 32.5')
    expect(area).toHaveAttribute('aria-invalid', 'true')
    expect(area).toHaveAttribute('aria-describedby', message.id)
    expect(area).toHaveFocus()
    await vi.waitFor(() => expect(scroll).toHaveBeenCalledWith(expect.objectContaining({ block: 'center' })))
    expect(fetchMock.mock.calls.filter(([url]) => !String(url).includes('/api/studio') && !String(url).includes('/api/holiday-coverage'))).toEqual([])

    fireEvent.change(area, { target: { value: '3' } })
    expect(screen.queryByText('坪數請只填數字，例如 32.5')).not.toBeInTheDocument()
    expect(area).not.toHaveAttribute('aria-invalid')
  })

  it('keeps the edit form hidden until the case and its warranty lines have loaded so typing is never overwritten', async () => {
    const pending = new Map<string, (body: unknown) => void>()
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (input: RequestInfo | URL) =>
          new Promise<Response>((resolve) => {
            pending.set(String(input), (body) => resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })))
          }),
      ),
    )
    render(
      <MemoryRouter initialEntries={['/cases/3/edit']}>
        <Routes>
          <Route path="/cases/:caseId/edit" element={<CaseFormPage />} />
        </Routes>
      </MemoryRouter>,
    )

    expect(screen.getByText('載入中…')).toBeInTheDocument()
    expect(screen.queryByLabelText('地址')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '儲存' })).not.toBeInTheDocument()

    await act(async () => pending.get('/api/cases/3')?.({ id: 3, name: '王宅', address: '台北市信義路 1 號', warrantyStart: '', warrantyMonths: 12, finishOn: '', summary: {} }))
    expect(screen.queryByLabelText('地址')).not.toBeInTheDocument()

    await act(async () => pending.get('/api/cases/3/warranty-items')?.([]))
    expect(await screen.findByLabelText('地址')).toHaveValue('台北市信義路 1 號')
    expect(screen.getByRole('button', { name: '儲存' })).toBeEnabled()
  })

  it('shows the measured total next to the area and fills it only when tapped', async () => {
    const saved: { url: string; body: unknown }[] = []
    const existing = { id: 3, name: '王宅', clientName: '', clientPhone: '', address: '', areaPing: 30, needsPermit: false, permitStage: '', notes: '', warrantyStart: '', warrantyMonths: 12, startOn: '', finishOn: '', siteRules: '', budget: 1250000, summary: {} }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        const method = init?.method ?? 'GET'
        if (method !== 'GET') {
          saved.push({ url, body: JSON.parse(String(init?.body)) })
        }
        const json = (value: unknown) => Promise.resolve(new Response(JSON.stringify(value), { status: 200, headers: { 'Content-Type': 'application/json' } }))
        if (url.endsWith('/warranty-items')) {
          return json([])
        }
        if (url.endsWith('/measurements')) {
          return json([
            { name: '客廳', lengthCm: 600, widthCm: 450, heightCm: 0, note: '' },
            { name: '主臥', lengthCm: 420, widthCm: 360, heightCm: 0, note: '' },
          ])
        }
        return json(existing)
      }),
    )
    render(
      <MemoryRouter initialEntries={['/cases/3/edit']}>
        <Routes>
          <Route path="/cases/:caseId/edit" element={<CaseFormPage />} />
          <Route path="/cases/:caseId" element={<p>案件頁</p>} />
        </Routes>
      </MemoryRouter>,
    )

    expect(await screen.findByText('丈量合計 12.7 坪')).toBeInTheDocument()
    const area = screen.getByRole('textbox', { name: /^坪數/ })
    expect(area).toHaveValue('30')
    expect(screen.getByLabelText(/業主預算/)).toHaveValue('125')
    fireEvent.click(screen.getByRole('button', { name: '帶入坪數' }))
    expect(area).toHaveValue('12.7')
    expect(screen.queryByRole('button', { name: '帶入坪數' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))

    expect(await screen.findByText('案件頁')).toBeInTheDocument()
    const update = saved.find((call) => call.url === '/api/cases/3')
    expect(update?.body).toEqual({
      name: '王宅', clientName: '', clientPhone: '', address: '', areaPing: 12.7, needsPermit: false, permitStage: '', notes: '',
      warrantyStart: '', warrantyMonths: 12, startOn: '', finishOn: '', siteRules: '', offWeekdays: [0], workOnHolidays: false, extraOffDates: [], workHours: '', budget: 1250000, finishChangeReason: '',
    })
  })

  it('shows no measured total when the case has no measurements', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        const body = url.endsWith('/warranty-items') || url.endsWith('/measurements') ? [] : { id: 3, name: '王宅', areaPing: 0, warrantyStart: '', warrantyMonths: 12, finishOn: '', summary: {} }
        return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    render(
      <MemoryRouter initialEntries={['/cases/3/edit']}>
        <Routes>
          <Route path="/cases/:caseId/edit" element={<CaseFormPage />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(await screen.findByDisplayValue('王宅')).toBeInTheDocument()
    expect(screen.queryByText(/丈量合計/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '帶入坪數' })).not.toBeInTheDocument()
  })
  it('pre-fills the finish change reason from stop days since the last adjustment and keeps it editable', async () => {
    const saved: { url: string; body: unknown }[] = []
    const existing = { id: 3, name: '王宅', clientName: '', clientPhone: '', address: '', areaPing: 0, needsPermit: false, permitStage: '', notes: '', warrantyStart: '', warrantyMonths: 12, startOn: '', finishOn: '2027-01-31', siteRules: '', summary: {} }
    const stops = {
      days: [
        { date: '2026-11-01', reason: 'material' },
        { date: '2026-11-20', reason: 'weather' },
        { date: '2026-11-21', reason: 'client_change' },
      ],
      lastChangeOn: '2026-11-10',
    }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        const method = init?.method ?? 'GET'
        if (method !== 'GET') {
          saved.push({ url, body: JSON.parse(String(init?.body)) })
        }
        const json = (value: unknown) => Promise.resolve(new Response(JSON.stringify(value), { status: 200, headers: { 'Content-Type': 'application/json' } }))
        if (url.endsWith('/warranty-items') || url.endsWith('/measurements')) {
          return json([])
        }
        if (url.endsWith('/stop-days')) {
          return json(stops)
        }
        return json(existing)
      }),
    )
    render(
      <MemoryRouter initialEntries={['/cases/3/edit']}>
        <Routes>
          <Route path="/cases/:caseId/edit" element={<CaseFormPage />} />
          <Route path="/cases/:caseId" element={<p>案件頁</p>} />
        </Routes>
      </MemoryRouter>,
    )

    const finish = await screen.findByDisplayValue('2027-01-31')
    await act(async () => {})
    fireEvent.change(finish, { target: { value: '2027-02-02' } })
    const reason = screen.getByRole('textbox', { name: /^為什麼調整完工日/ })
    expect(reason).toHaveValue('停工 2 天（天候 1、業主變更 1）')
    expect(screen.getByText(/已依上次調整後的停工紀錄帶入/)).toBeInTheDocument()
    fireEvent.change(reason, { target: { value: '停工 2 天（天候 1、業主變更 1），延 2 天' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))

    expect(await screen.findByText('案件頁')).toBeInTheDocument()
    const update = saved.find((call) => call.url === '/api/cases/3')
    expect(update?.body).toMatchObject({ finishOn: '2027-02-02', finishChangeReason: '停工 2 天（天候 1、業主變更 1），延 2 天' })
  })

  it('opens with the finish date pushed by new stop days when asked from the case page', async () => {
    const saved: { url: string; body: unknown }[] = []
    const existing = { id: 3, name: '王宅', clientName: '', clientPhone: '', address: '', areaPing: 0, needsPermit: false, permitStage: '', notes: '', warrantyStart: '', warrantyMonths: 12, startOn: '', finishOn: '2027-01-31', siteRules: '', summary: {} }
    const stops = {
      days: [
        { date: '2026-11-01', reason: 'material' },
        { date: '2026-11-20', reason: 'weather' },
        { date: '2026-11-21', reason: 'weather' },
      ],
      lastChangeOn: '2026-11-10',
    }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if ((init?.method ?? 'GET') !== 'GET') {
          saved.push({ url, body: JSON.parse(String(init?.body)) })
        }
        const json = (value: unknown) => Promise.resolve(new Response(JSON.stringify(value), { status: 200, headers: { 'Content-Type': 'application/json' } }))
        if (url.endsWith('/warranty-items') || url.endsWith('/measurements')) {
          return json([])
        }
        if (url.endsWith('/stop-days')) {
          return json(stops)
        }
        return json(existing)
      }),
    )
    render(
      <MemoryRouter initialEntries={['/cases/3/edit?adjust=stops']}>
        <Routes>
          <Route path="/cases/:caseId/edit" element={<CaseFormPage />} />
          <Route path="/cases/:caseId" element={<p>案件頁</p>} />
        </Routes>
      </MemoryRouter>,
    )

    expect(await screen.findByDisplayValue('2027-02-02')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('已依上次調整後停工 2 天，把預計完工從 2027/1/31 延到 2027/2/2')
    expect(screen.getByRole('textbox', { name: /^為什麼調整完工日/ })).toHaveValue('停工 2 天（天候 2）')
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))

    expect(await screen.findByText('案件頁')).toBeInTheDocument()
    const update = saved.find((call) => call.url === '/api/cases/3')
    expect(update?.body).toMatchObject({ finishOn: '2027-02-02', finishChangeReason: '停工 2 天（天候 2）' })
  })

  it('edits the case invoice info only when the studio issues invoices and marks what the client filled', async () => {
    const saved: { method: string; url: string; body: unknown }[] = []
    const existing = {
      id: 5, name: '陳宅', clientName: '陳先生', clientPhone: '', address: '', areaPing: 0, needsPermit: false, permitStage: '', notes: '', warrantyStart: '', warrantyMonths: 12,
      startOn: '', finishOn: '', siteRules: '', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', archivedAt: null, acceptedAt: null, acceptedBy: '',
      acceptanceSigned: false, warranty: null, summary: {},
      invoiceInfo: { buyerType: 'personal', buyerName: '', taxId: '', carrier: '/ABC1234', source: 'client', updatedAt: '2026-12-01T00:00:00Z' },
    }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        const method = init?.method ?? 'GET'
        if (method !== 'GET') {
          saved.push({ method, url, body: JSON.parse(String(init?.body)) })
        }
        const json = (value: unknown) => Promise.resolve(new Response(JSON.stringify(value), { status: 200, headers: { 'Content-Type': 'application/json' } }))
        if (url.includes('/api/studio')) return json({ issuesInvoices: true })
        if (url.endsWith('/warranty-items') || url.endsWith('/measurements')) return json([])
        return json(existing)
      }),
    )
    render(
      <MemoryRouter initialEntries={['/cases/5/edit']}>
        <Routes>
          <Route path="/cases/:caseId/edit" element={<CaseFormPage />} />
          <Route path="/cases/:caseId" element={<p>案件頁</p>} />
        </Routes>
      </MemoryRouter>,
    )

    const group = await screen.findByRole('group', { name: '發票開給' })
    expect(await screen.findByText('業主填寫')).toBeInTheDocument()
    expect(screen.getByLabelText(/^手機條碼載具/)).toHaveValue('/ABC1234')
    fireEvent.click(within(group).getByRole('button', { name: '公司' }))
    expect(screen.queryByText('業主填寫')).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('發票抬頭'), { target: { value: '陳氏股份有限公司' } })
    fireEvent.change(screen.getByLabelText('統一編號'), { target: { value: '12345678' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(await screen.findByText('統一編號不正確，請確認 8 位數字')).toBeInTheDocument()
    expect(saved).toEqual([])

    fireEvent.change(screen.getByLabelText('統一編號'), { target: { value: '2209-9131' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(await screen.findByText('案件頁')).toBeInTheDocument()
    expect(saved.at(-1)).toEqual({ method: 'PUT', url: '/api/cases/5/invoice-info', body: { buyerType: 'company', buyerName: '陳氏股份有限公司', taxId: '22099131', carrier: '' } })
  })

  it('hands a finish-date change to the case page so the delay notice can be offered', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const body = String(input).endsWith('/warranty-items') ? [] : { id: 3, name: '王宅', warrantyStart: '', warrantyMonths: 12, finishOn: '2026-12-25', summary: {} }
        return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    function Landing() {
      return <p>{JSON.stringify(useLocation().state)}</p>
    }
    render(
      <MemoryRouter initialEntries={['/cases/3/edit']}>
        <Routes>
          <Route path="/cases/:caseId/edit" element={<CaseFormPage />} />
          <Route path="/cases/:caseId" element={<Landing />} />
        </Routes>
      </MemoryRouter>,
    )
    await screen.findByDisplayValue('王宅')
    fireEvent.change(screen.getByLabelText(/^預計完工/), { target: { value: '2027-01-04' } })
    fireEvent.change(screen.getByLabelText(/為什麼調整完工日/), { target: { value: '連日下雨' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(await screen.findByText('{"finishChangeSaved":true}')).toBeInTheDocument()
  })

  function renderForm(path: string) {
    return render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/cases/new" element={<CaseFormPage />} />
        </Routes>
      </MemoryRouter>,
    )
  }

  it('asks a new case about the client first and leaves the site for later', () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})))
    renderForm('/cases/new')
    const place = (label: RegExp) => screen.getAllByLabelText(label)[0]
    const order = [/^業主姓名/, /電話/, /^地址/, /^案件名稱/, /^坪數/, /預算/, /^想怎麼住、備註/, /^工地須知/].map(place)
    order.slice(1).forEach((field, index) => expect(order[index].compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy())
    expect(place(/^工地須知/).closest('details')).not.toHaveAttribute('open')
  })

  it('names the case after the area and the client when she leaves the name empty', async () => {
    const bodies: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') {
          bodies.push(JSON.parse(String(init.body)))
          return Promise.resolve(new Response(JSON.stringify({ id: 5 }), { status: 201, headers: { 'Content-Type': 'application/json' } }))
        }
        return new Promise(() => {})
      }),
    )
    renderForm('/cases/new')
    fireEvent.change(screen.getByLabelText('業主姓名'), { target: { value: '陳小姐' } })
    fireEvent.change(screen.getByLabelText('地址'), { target: { value: '板橋' } })
    expect(screen.getByLabelText('案件名稱')).toHaveAttribute('placeholder', '不填就叫「板橋 陳小姐」')
    expect(screen.getByText('師傅也看得到案名，裡面有業主的稱呼。')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '建立案件' }))
    await waitFor(() => expect(bodies[0]).toMatchObject({ name: '板橋 陳小姐', clientName: '陳小姐' }))
  })

  it('names the case after its district until the designer names it', () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})))
    renderForm('/cases/new')
    const name = screen.getByLabelText('案件名稱')
    const address = screen.getAllByLabelText(/^地址/)[0]
    fireEvent.change(address, { target: { value: '台北市信義區松仁路 100 號' } })
    expect(name).toHaveValue('信義區住宅')
    fireEvent.change(address, { target: { value: '台北市大安區和平東路 1 號' } })
    expect(name).toHaveValue('大安區住宅')
    fireEvent.change(name, { target: { value: '林宅' } })
    fireEvent.change(address, { target: { value: '台北市信義區松仁路 100 號' } })
    expect(name).toHaveValue('林宅')
  })

  describe('the folded parts when editing', () => {
    const fold = (title: RegExp) => screen.getByText(title, { selector: 'summary' }).closest('details') as HTMLDetailsElement

    async function edit(hash = '', change: object = {}) {
      const saved = { id: 3, name: '王宅', warrantyStart: '', warrantyMonths: 12, startOn: '2026-11-20', finishOn: '2026-12-25', needsPermit: true, permitStage: 'reviewing', archivedAt: null, summary: {}, ...change }
      vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(new Response(JSON.stringify(String(input).endsWith('/warranty-items') ? [] : saved), { status: 200, headers: { 'Content-Type': 'application/json' } }))))
      render(
        <MemoryRouter initialEntries={[`/cases/3/edit${hash}`]}>
          <Routes>
            <Route path="/cases/:caseId/edit" element={<CaseFormPage />} />
          </Routes>
        </MemoryRouter>,
      )
      await screen.findByDisplayValue('王宅')
    }

    it('start closed and say what they hold', async () => {
      await edit()
      expect(fold(/^日期/)).not.toHaveAttribute('open')
      expect(fold(/^日期/)).toHaveTextContent('2026/11/20 開工・2026/12/25 完工')
      expect(fold(/^許可/)).not.toHaveAttribute('open')
      expect(fold(/^許可/)).toHaveTextContent('審查中')
    })

    it('open the one a link asks for', async () => {
      await edit('#case-permit')
      expect(fold(/^許可/)).toHaveAttribute('open')
      expect(fold(/^日期/)).not.toHaveAttribute('open')
    })

    it('open the one that keeps the form from being saved', async () => {
      await edit()
      fireEvent.change(screen.getByLabelText(/^預計完工/), { target: { value: '2027-01-04' } })
      fireEvent.click(screen.getByRole('button', { name: '儲存' }))
      expect(await screen.findByText('調整預計完工日請寫原因')).toBeInTheDocument()
      expect(fold(/^日期/)).toHaveAttribute('open')
      expect(fold(/^許可/)).not.toHaveAttribute('open')
    })

    it('open the warranty when its months or one of its lines cannot be saved', async () => {
      await edit()
      expect(fold(/^保固/)).toHaveTextContent('12 個月・驗收日起')
      fireEvent.change(screen.getByLabelText('保固月數'), { target: { value: '0' } })
      fireEvent.click(screen.getByRole('button', { name: '儲存' }))
      expect(await screen.findByText('保固月數請填 1 到 120 的整數')).toBeInTheDocument()
      expect(fold(/^保固/)).toHaveAttribute('open')

      fold(/^保固/).open = false
      fireEvent(fold(/^保固/), new Event('toggle'))
      expect(fold(/^保固/)).not.toHaveAttribute('open')
      fireEvent.change(screen.getByLabelText(/^保固月數/), { target: { value: '12' } })
      fireEvent.click(screen.getByRole('button', { name: '＋ 新增一項' }))
      fireEvent.change(screen.getByLabelText('工種'), { target: { value: '磁磚' } })
      fireEvent.click(screen.getByRole('button', { name: '儲存' }))
      expect(fold(/^保固/)).toContainElement(await screen.findByText('「磁磚」的保固月數請填 1 到 120 的整數'))
      expect(fold(/^保固/)).toHaveAttribute('open')
    })

    it('keep downloads, sharing and archiving folded below the form, the dangerous one last, open only once archived', async () => {
      await edit()
      const titles = within(screen.getByRole('region', { name: '下載、分享與封存' })).getAllByText(/^(下載|分享給其他設計師|封存與刪除)$/, { selector: 'summary' })
      expect(titles.map((title) => title.firstChild?.textContent)).toEqual(['下載', '分享給其他設計師', '封存與刪除'])
      expect(titles.every((title) => !title.closest('details')?.open)).toBe(true)
      expect(screen.getByRole('link', { name: /^案件資料.*不含照片/ })).toHaveAttribute('href', '/api/cases/3/export')
      expect(screen.getByRole('link', { name: /^案件照片.*不含支出收據/ })).toHaveAttribute('download')
    })

    it('open the archiving part of an archived case so it can be brought back', async () => {
      await edit('', { archivedAt: '2026-12-10T00:00:00Z', summary: { signedDocumentsCount: 0 } })
      expect(fold(/^封存與刪除/)).toHaveAttribute('open')
      expect(screen.getByRole('button', { name: '還原案件' })).toBeInTheDocument()
    })

    it('open the one whose value the browser refuses', async () => {
      await edit()
      fireEvent.invalid(screen.getByLabelText(/^預計完工/))
      expect(fold(/^日期/)).toHaveAttribute('open')
    })
  })

  it('points at the name when a case has none', async () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})))
    renderForm('/cases/new')
    fireEvent.click(screen.getByRole('button', { name: '建立案件' }))
    expect(await screen.findByText('填業主姓名或地址，或取一個案件名稱')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: /^案件名稱/ })).toHaveFocus()
  })
})
