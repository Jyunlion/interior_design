import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Case, DesignSchedule, DesignStep } from '../../api/types.ts'
import { heldServer } from '../../test/heldServer.ts'
import DesignScheduleTab from './DesignScheduleTab.tsx'

const caseData = { id: 3, name: '林宅', clientName: '王太太' } as Case

function step(id: number, name: string, dueOn: string, extra: Partial<DesignStep> = {}): DesignStep {
  return { id, caseId: 3, kind: '', name, dueOn, doneAt: null, finished: false, createdAt: '2026-12-01T00:00:00Z', ...extra }
}

const planned: DesignSchedule = {
  steps: [step(1, '丈量', '2026-12-09', { kind: 'measure', proof: 'measured', finished: true }), step(2, '平面配置', '2026-12-14'), step(3, '提案與風格', '2026-12-19', { kind: 'proposal', proof: 'proposal_sent', finished: true })],
  startOn: '2026-12-09',
  started: false,
  signed: false,
  progressToken: '',
}

function stubApi(first: DesignSchedule, afterWrite: DesignSchedule = first) {
  const requests: { method: string; url: string; body: unknown }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      requests.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined })
      const body = url.endsWith('/progress-link') ? { token: 'tok123' } : method === 'GET' ? first : afterWrite
      return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    }),
  )
  return requests
}

const writes = (requests: ReturnType<typeof stubApi>) => requests.filter((request) => request.method !== 'GET')

describe('DesignScheduleTab', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-08T04:00:00Z') })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
  })

  it('fills the default steps from the suggested start date with one tap', async () => {
    const requests = stubApi({ ...planned, steps: [] }, planned)
    const onChanged = vi.fn()
    render(<DesignScheduleTab caseData={caseData} onChanged={onChanged} />)
    expect(await screen.findByLabelText('開始日期（丈量日）')).toHaveValue('2026-12-09')
    fireEvent.click(screen.getByRole('button', { name: '排好設計時程' }))
    expect(await screen.findByText('平面配置')).toBeInTheDocument()
    expect(writes(requests)).toEqual([{ method: 'POST', url: '/api/cases/3/design-steps/defaults', body: { startOn: '2026-12-09' } }])
    expect(onChanged).toHaveBeenCalledOnce()
  })

  it('says the days come from the design agreement', async () => {
    stubApi({ ...planned, steps: [], promisedDays: 45 })
    render(<DesignScheduleTab caseData={caseData} />)
    expect(await screen.findByText(/設計照委託單寫的 45 天排/)).toBeInTheDocument()
  })

  it('suggests proven steps and marks them only after the designer confirms', async () => {
    const requests = stubApi(planned)
    render(<DesignScheduleTab caseData={caseData} />)
    const suggestion = await screen.findByRole('region', { name: '可能已完成的步驟' })
    expect(within(suggestion).getByText('（已有丈量尺寸）')).toBeInTheDocument()
    expect(within(suggestion).getByText('（提案已傳給業主）')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: '丈量已完成' })).not.toBeChecked()
    expect(writes(requests)).toEqual([])
    fireEvent.click(within(suggestion).getByRole('button', { name: '2 步都標為完成' }))
    await vi.waitFor(() => expect(writes(requests)).toEqual([{ method: 'POST', url: '/api/cases/3/design-steps/done', body: { stepIds: [1, 3], done: true } }]))
  })

  it('offers to shift the later steps only when the date changes', async () => {
    const requests = stubApi(planned)
    render(<DesignScheduleTab caseData={caseData} />)
    fireEvent.click(await screen.findByRole('button', { name: /^丈量.*修改$/ }))
    expect(screen.getByRole('button', { name: '儲存' })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('日期'), { target: { value: '2026-12-08' } })
    expect(screen.getByRole('button', { name: '儲存，後面 2 步一起提前' })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('日期'), { target: { value: '2026-12-11' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存，後面 2 步一起順延' }))
    await vi.waitFor(() => expect(writes(requests)).toEqual([{ method: 'PUT', url: '/api/design-steps/1', body: { name: '丈量', dueOn: '2026-12-11', shiftLater: true } }]))
    fireEvent.click(await screen.findByRole('button', { name: /^平面配置.*修改$/ }))
    fireEvent.change(screen.getByLabelText('日期'), { target: { value: '2026-12-16' } })
    await waitFor(() => expect(screen.getByRole('button', { name: '只改這一步' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: '只改這一步' }))
    await vi.waitFor(() => expect(writes(requests).at(-1)?.body).toEqual({ name: '平面配置', dueOn: '2026-12-16', shiftLater: false }))
  })

  it('keeps the next step open and typed in when the save of the previous one answers late', async () => {
    const api = heldServer({ 'GET /cases/3/design-steps': { body: planned }, 'PUT /design-steps/1': { body: planned } })
    const release = api.hold('PUT /design-steps/1')
    render(<DesignScheduleTab caseData={caseData} />)
    fireEvent.click(await screen.findByRole('button', { name: /^丈量.*修改$/ }))
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    fireEvent.click(screen.getByRole('button', { name: /^平面配置.*修改$/ }))
    fireEvent.change(screen.getByLabelText('日期'), { target: { value: '2026-12-16' } })
    release()
    await waitFor(() => expect(screen.getByRole('button', { name: '只改這一步' })).toBeEnabled())
    expect(screen.getByLabelText('日期')).toHaveValue('2026-12-16')
  })

  it('restores a deleted step with its kind and state', async () => {
    const done = step(1, '丈量', '2026-12-09', { kind: 'measure', doneAt: '2026-12-09T02:00:00Z' })
    const requests = stubApi({ ...planned, steps: [done, planned.steps[1]] }, { ...planned, steps: [planned.steps[1]] })
    render(<DesignScheduleTab caseData={caseData} />)
    fireEvent.click(await screen.findByRole('button', { name: /^丈量.*修改$/ }))
    fireEvent.click(screen.getByRole('button', { name: '刪除這一步' }))
    expect(await screen.findByText('已刪除「丈量」')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '復原' }))
    await vi.waitFor(() => expect(writes(requests).at(-1)).toEqual({ method: 'POST', url: '/api/cases/3/design-steps', body: { name: '丈量', dueOn: '2026-12-09', kind: 'measure', done: true } }))
  })

  it('creates the progress link and shares the timeline text, then records it as sent', async () => {
    const requests = stubApi(planned)
    const revealed = vi.fn()
    Element.prototype.scrollIntoView = revealed
    render(<DesignScheduleTab caseData={caseData} />)
    fireEvent.click(await screen.findByRole('button', { name: '傳設計時程給業主' }))
    const link = await screen.findByRole('link', { name: '傳到 LINE' })
    await vi.waitFor(() => expect(revealed).toHaveBeenCalledWith(expect.objectContaining({ block: 'nearest' })))
    const text = decodeURIComponent(link.getAttribute('href') ?? '')
    expect(text).toContain('✓ 丈量：已完成\n▶ 平面配置：')
    expect(text).toContain('/s/tok123')
    link.addEventListener('click', (event) => event.preventDefault())
    fireEvent.click(link)
    await vi.waitFor(() => expect(requests.at(-1)).toMatchObject({ method: 'POST', url: '/api/share-links/tok123/sent' }))
  })

  it('keeps unfinished steps going after construction started, until acceptance', async () => {
    stubApi({ ...planned, started: true })
    const { rerender } = render(<DesignScheduleTab caseData={caseData} />)
    expect(await screen.findByText(/已經開工，沒做完的步驟仍會顯示/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '傳設計時程給業主' }))
    const text = decodeURIComponent((await screen.findByRole('link', { name: '傳到 LINE' })).getAttribute('href') ?? '')
    expect(text).toContain('還在進行的設計：\n・平面配置')
    expect(text).not.toContain('丈量')
    rerender(<DesignScheduleTab caseData={{ ...caseData, acceptedAt: '2026-12-08T00:00:00Z' }} />)
    expect(screen.getByText(/已經驗收/)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: '傳到 LINE' })).not.toBeInTheDocument()
  })

  it('says that only unfinished steps stay on the client link once the client signed', async () => {
    stubApi({ ...planned, signed: true })
    render(<DesignScheduleTab caseData={caseData} />)
    expect(await screen.findByText(/業主已經簽約，進度連結只列還沒做完的步驟/)).toBeInTheDocument()
  })

  it('marks a step as not needed and restores it', async () => {
    const skipped = { ...planned.steps[1], skippedAt: '2026-12-08T00:00:00Z' }
    const requests = stubApi(planned, { ...planned, steps: [planned.steps[0], skipped] })
    render(<DesignScheduleTab caseData={caseData} />)
    fireEvent.click(await screen.findByRole('button', { name: /^平面配置.*修改$/ }))
    fireEvent.click(screen.getByRole('button', { name: '不需要' }))
    fireEvent.click(await screen.findByRole('button', { name: '恢復平面配置' }))
    await vi.waitFor(() => expect(writes(requests).map(({ url, body }) => ({ url, body }))).toEqual([
      { url: '/api/design-steps/2/skip', body: { skipped: true } },
      { url: '/api/design-steps/2/skip', body: { skipped: false } },
    ]))
  })

  it('shows per step whether the client acknowledged the new date', async () => {
    stubApi({ ...planned, steps: [step(1, '平面配置', '2026-12-14', { unseenChangeFrom: '2026-12-10' }), step(2, '施工圖', '2026-12-20', { changeSeenAt: '2026-12-22T03:00:00Z' })] })
    render(<DesignScheduleTab caseData={caseData} />)
    expect(await screen.findByRole('button', { name: /^平面配置.*業主還沒按「知道了」/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^施工圖.*業主知道了 12\/22/ })).toBeInTheDocument()
  })

  describe('compared with the days in the design agreement', () => {
    const agreedEnd = { days: 30, startOn: '2026-12-01', endOn: '2026-12-31', basis: 'signed' as const, waitingExcluded: false }
    const drawings = step(2, '施工圖', '2026-12-30', { kind: 'drawings' })
    const inTime: DesignSchedule = { ...planned, agreedEnd, steps: [step(1, '依意見修圖', '2026-12-22'), drawings, step(3, '報價與簽約', '2027-01-08', { kind: 'quote' })] }
    const late: DesignSchedule = { ...inTime, steps: [inTime.steps[0], { ...drawings, dueOn: '2027-01-04' }] }
    const lateText = /最後一步設計「施工圖」排到 1\/4（一），比設計委託單的預計完成日 12\/31（四）晚/

    it('notes a late schedule at the top and again before sending, without blocking or telling the client', async () => {
      stubApi(late)
      render(<DesignScheduleTab caseData={caseData} />)
      expect(await screen.findByText(lateText)).toBeInTheDocument()
      expect(screen.getByText('委託單寫預計 30 天，從業主簽名日 12/1（二）起算。')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: '傳設計時程給業主' }))
      const link = await screen.findByRole('link', { name: '傳到 LINE' })
      expect(screen.getAllByText(lateText)).toHaveLength(2)
      expect(decodeURIComponent(link.getAttribute('href') ?? '')).not.toContain('委託單')
    })

    it('warns before shifting past the agreed end, and only for the button that would', async () => {
      const requests = stubApi(inTime)
      render(<DesignScheduleTab caseData={caseData} />)
      fireEvent.click(await screen.findByRole('button', { name: /^依意見修圖.*修改$/ }))
      expect(screen.queryByText(/預計完成日/)).toBeNull()
      fireEvent.change(screen.getByLabelText('日期'), { target: { value: '2026-12-27' } })
      expect(screen.getByRole('status')).toHaveTextContent('一起順延的話，最後一步設計「施工圖」排到 1/4（一），比設計委託單的預計完成日 12/31（四）晚。')
      fireEvent.click(screen.getByRole('button', { name: '儲存，後面 2 步一起順延' }))
      await vi.waitFor(() => expect(writes(requests)).toHaveLength(1))
    })

    it('does not blame an edit that leaves an already late last step where it was', async () => {
      stubApi(late)
      render(<DesignScheduleTab caseData={caseData} />)
      fireEvent.click(await screen.findByRole('button', { name: /^依意見修圖.*修改$/ }))
      fireEvent.change(screen.getByLabelText('日期'), { target: { value: '2026-12-21' } })
      expect(screen.queryByRole('status')).toBeNull()
    })

    it('stays quiet when the schedule fits, after acceptance or without agreed days', async () => {
      for (const [schedule, current] of [
        [inTime, caseData],
        [late, { ...caseData, acceptedAt: '2026-12-08T00:00:00Z' }],
        [{ ...late, agreedEnd: undefined }, caseData],
      ] as const) {
        stubApi(schedule)
        const { unmount } = render(<DesignScheduleTab caseData={current} />)
        expect(await screen.findByRole('checkbox', { name: '施工圖已完成' })).toBeInTheDocument()
        expect(screen.queryByText(/預計完成日/)).toBeNull()
        unmount()
      }
    })
  })
})
