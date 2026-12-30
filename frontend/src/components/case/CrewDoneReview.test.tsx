import { fireEvent, render as renderInDom, screen, waitFor } from '@testing-library/react'
import type { ReactElement } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CrewAssignment } from '../../api/types.ts'
import { heldServer } from '../../test/heldServer.ts'
import CrewDoneReview from './CrewDoneReview.tsx'

const assignment = {
  id: 4,
  caseId: 2,
  caseName: '林宅',
  trade: '水電',
  crewName: '阿明',
  doneAt: '2026-12-20T02:00:00Z',
  doneConfirmedAt: null,
  rework: null,
  agreedPay: 65000,
} as unknown as CrewAssignment

function render(ui: ReactElement) {
  return renderInDom(<MemoryRouter>{ui}</MemoryRouter>)
}

function runNow(action: () => Promise<unknown>) {
  return action().then(() => true)
}

function json(body: unknown) {
  return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
}

function stubFetch() {
  const fetchMock = vi.fn((url: string, _init?: RequestInit) => json(String(url).endsWith('/link') ? { token: 'crewtoken', work: { items: [] } } : {}))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function bodyOf(fetchMock: ReturnType<typeof stubFetch>, path: string) {
  const call = fetchMock.mock.calls.find(([url]) => String(url).endsWith(path))
  return call ? { method: call[1]?.method, body: JSON.parse(String(call[1]?.body ?? null)) } : null
}

describe('CrewDoneReview', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('renders nothing before the crew reports done', () => {
    render(<CrewDoneReview assignment={{ ...assignment, doneAt: null }} run={runNow} />)
    expect(screen.queryByRole('region', { name: '完工確認' })).toBeNull()
  })

  it('confirms the done report and offers the LINE text', async () => {
    const fetchMock = stubFetch()
    render(<CrewDoneReview assignment={assignment} run={runNow} />)
    expect(screen.getByText('完工待確認')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '確認完工' }))
    expect(await screen.findByText('已確認完工，告訴師傅')).toBeInTheDocument()
    expect(bodyOf(fetchMock, '/api/schedule/4/done-confirmed')).toEqual({ method: 'PUT', body: { confirmed: true } })
    expect(screen.getByRole('link', { name: '傳到 LINE' }).getAttribute('href')).toContain(encodeURIComponent('阿明師傅您好，「林宅」水電我看過了，確認完工'))
  })

  it('offers one private line after confirming, which one tap skips', async () => {
    const fetchMock = stubFetch()
    const confirmed = { ...assignment, doneConfirmedAt: '2026-12-21T02:00:00Z' }
    const confirm = async () => {
      const view = render(<CrewDoneReview assignment={assignment} run={runNow} />)
      fireEvent.click(screen.getByRole('button', { name: '確認完工' }))
      await screen.findByText('已確認完工，告訴師傅')
      view.rerender(<MemoryRouter><CrewDoneReview assignment={confirmed} run={runNow} /></MemoryRouter>)
      return view
    }
    const first = await confirm()
    fireEvent.click(screen.getByRole('button', { name: '不用' }))
    expect(screen.queryByRole('form', { name: '記一句阿明這次做得怎麼樣' })).toBeNull()
    expect(bodyOf(fetchMock, '/crew-memo')).toBeNull()
    first.unmount()

    await confirm()
    fireEvent.change(screen.getByRole('textbox', { name: /記一句阿明這次做得怎麼樣/ }), { target: { value: '會準時' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(await screen.findByText('✓ 記下了，下次選師傅時會看到')).toBeInTheDocument()
    expect(bodyOf(fetchMock, '/api/schedule/4/crew-memo')).toEqual({ method: 'PUT', body: { memo: '會準時' } })
  })

  it('asks for the pay a crew waits for right after confirming, and tells the crew without it when skipped', async () => {
    const fetchMock = stubFetch()
    const unpaid = { ...assignment, agreedPay: null, dayRate: null }
    const view = render(<CrewDoneReview assignment={unpaid} run={runNow} />)
    expect(screen.queryByText('還沒講好工錢')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '確認完工' }))
    await waitFor(() => expect(bodyOf(fetchMock, '/done-confirmed')).not.toBeNull())
    view.rerender(<MemoryRouter><CrewDoneReview assignment={{ ...unpaid, doneConfirmedAt: '2026-12-21T02:00:00Z' }} run={runNow} /></MemoryRouter>)
    fireEvent.click(await screen.findByRole('button', { name: '先不填' }))
    expect(await screen.findByText('已確認完工，告訴師傅')).toBeInTheDocument()
    expect(bodyOf(fetchMock, '/api/schedule/4/pay-skipped')).toMatchObject({ method: 'POST' })
    expect(decodeURIComponent(screen.getByRole('link', { name: '傳到 LINE' }).getAttribute('href') ?? '')).not.toContain('工錢')
    expect(screen.getByRole('button', { name: '阿明：還沒講好工錢 填上' })).toBeInTheDocument()
  })

  it('opens the pay form for whoever comes from the home reminder, and closes it for good once skipped', async () => {
    const fetchMock = stubFetch()
    const unpaid = { ...assignment, agreedPay: null, dayRate: null, doneConfirmedAt: '2026-12-21T02:00:00Z' }
    render(<CrewDoneReview assignment={unpaid} run={runNow} payArrival="visit-1" />)
    expect(screen.getByText('填好工錢，阿明就能請款')).toBeInTheDocument()
    expect(screen.getByRole('form', { name: '阿明的議定工錢' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '先不填' }))
    expect(await screen.findByRole('button', { name: '阿明：還沒講好工錢 填上' })).toBeInTheDocument()
    expect(bodyOf(fetchMock, '/api/schedule/4/pay-skipped')).toMatchObject({ method: 'POST' })
    expect(screen.queryByRole('link', { name: '傳到 LINE' })).toBeNull()
  })

  it('shows only the rework form while it is open', () => {
    stubFetch()
    render(<CrewDoneReview assignment={assignment} run={runNow} />)
    fireEvent.click(screen.getByRole('button', { name: '請師傅補做' }))
    expect(screen.queryByRole('button', { name: '確認完工' })).toBeNull()
    expect(screen.getByRole('button', { name: '送出補做要求' })).toHaveClass('button--primary')
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    expect(screen.getByRole('button', { name: '確認完工' })).toBeInTheDocument()
  })

  const added = { id: 2, space: '廚房', kind: '雙插', quantity: 1, heightCm: 110, purpose: '中島', note: '' }
  const doneChange = { outlets: { before: [], after: [added] }, outletsWaiting: 'confirm' as const }

  it('warns about changes made after the crew finished and prepares the rework request', async () => {
    const fetchMock = stubFetch()
    render(<CrewDoneReview assignment={{ ...assignment, doneChange }} run={runNow} />)
    const warning = screen.getByRole('group', { name: '師傅還沒看到的修改' })
    expect(warning).toHaveTextContent('師傅回報時還沒看到這次修改：開關插座')
    expect(warning).toHaveTextContent('業主還沒確認開關插座表')
    expect(screen.getByRole('button', { name: '不用補做，確認完工' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '確認完工' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '請師傅補做' }))
    fireEvent.click(screen.getByRole('button', { name: '送出補做要求' }))
    expect(await screen.findByText('已請師傅補做，傳給師傅')).toBeInTheDocument()
    expect(bodyOf(fetchMock, '/api/schedule/4/rework')?.body.note).toBe('您回報完工時還沒看到這些修改，麻煩回來補做：\n・開關插座：新增「廚房：雙插（中島） ×1」')
  })

  it('lets a confirmed job be reopened for rework, or the change be accepted', async () => {
    const fetchMock = stubFetch()
    const confirmed = { ...assignment, doneChange, doneConfirmedAt: '2026-12-21T02:00:00Z' }
    const { rerender } = render(<CrewDoneReview assignment={confirmed} run={runNow} />)
    fireEvent.click(screen.getByRole('button', { name: '取消確認，請師傅補做' }))
    await waitFor(() => expect(bodyOf(fetchMock, '/done-confirmed')?.body).toEqual({ confirmed: false }))
    rerender(<MemoryRouter><CrewDoneReview assignment={{ ...confirmed, doneConfirmedAt: null }} run={runNow} /></MemoryRouter>)
    expect(await screen.findByRole('textbox', { name: '要補做的地方' })).toHaveValue('您回報完工時還沒看到這些修改，麻煩回來補做：\n・開關插座：新增「廚房：雙插（中島） ×1」')
  })

  it('requires a note before asking for rework and sends it', async () => {
    const fetchMock = stubFetch()
    render(<CrewDoneReview assignment={assignment} run={runNow} />)
    fireEvent.click(screen.getByRole('button', { name: '請師傅補做' }))
    fireEvent.click(screen.getByRole('button', { name: '送出補做要求' }))
    expect(screen.getByText('請寫要補做的地方')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: '要補做的地方' })).toHaveAttribute('maxLength', '300')
    fireEvent.change(screen.getByRole('textbox', { name: '要補做的地方' }), { target: { value: ' 門檻收邊 ' } })
    fireEvent.click(screen.getByRole('button', { name: '送出補做要求' }))
    expect(await screen.findByText('已請師傅補做，傳給師傅')).toBeInTheDocument()
    expect(bodyOf(fetchMock, '/api/schedule/4/rework')).toEqual({ method: 'POST', body: { note: '門檻收邊', photoIds: [] } })
  })

  it('shows an open rework with its note and still allows confirming', () => {
    stubFetch()
    const rework = { requestedAt: '2026-12-20T03:00:00Z', note: '門檻收邊', photoIds: [9], doneAt: null, doneBy: '', doneNote: '' }
    render(<CrewDoneReview assignment={{ ...assignment, rework }} run={runNow} />)
    expect(screen.getByText(/^已請師傅補做・/)).toBeInTheDocument()
    expect(screen.getByText('門檻收邊')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '水電補做照片' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '確認完工' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '請師傅補做' })).toBeNull()
  })

  it('shows the crew rework report as waiting for confirmation', () => {
    stubFetch()
    const rework = { requestedAt: '2026-12-20T03:00:00Z', note: '門檻收邊', photoIds: [], doneAt: '2026-12-21T03:00:00Z', doneBy: '阿明', doneNote: '已重新收邊' }
    render(<CrewDoneReview assignment={{ ...assignment, rework }} run={runNow} />)
    expect(screen.getByText(/^阿明 .* 回報補做完成$/)).toBeInTheDocument()
    expect(screen.getByText('已重新收邊')).toBeInTheDocument()
    expect(screen.getByText('完工待確認')).toBeInTheDocument()
  })

  it('keeps the past rework request behind a tap once the crew reported it done or the work is confirmed', () => {
    stubFetch()
    const rework = { requestedAt: '2026-12-20T03:00:00Z', note: '門檻收邊', photoIds: [9], doneAt: '2026-12-21T03:00:00Z', doneBy: '阿明', doneNote: '' }
    const { unmount } = render(<CrewDoneReview assignment={{ ...assignment, rework }} run={runNow} />)
    const request = screen.getByText('當時請師傅補做：門檻收邊').closest('details')
    expect(request).not.toHaveAttribute('open')
    expect(screen.getByText('・1 張照片')).toBeInTheDocument()
    unmount()
    render(<CrewDoneReview assignment={{ ...assignment, rework, doneConfirmedAt: '2026-12-22T03:00:00Z' }} run={runNow} />)
    expect(screen.getByText('當時請師傅補做：門檻收邊')).toBeInTheDocument()
  })

  it('asks again before confirming while punch items of the trade are still open', async () => {
    const fetchMock = stubFetch()
    render(<CrewDoneReview assignment={{ ...assignment, openPunchItems: 2 }} run={runNow} />)
    fireEvent.click(screen.getByRole('button', { name: '確認完工' }))
    const ask = screen.getByRole('alertdialog', { name: '還有缺失未改善' })
    expect(ask).toHaveTextContent('仍有 2 項缺失未改善，仍要確認完工？')
    expect(screen.getByRole('link', { name: '看水電的缺失' })).toHaveAttribute('href', '/cases/2?tab=punch')
    expect(bodyOf(fetchMock, '/api/schedule/4/done-confirmed')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '先不確認' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '確認完工' }))
    fireEvent.click(screen.getByRole('button', { name: '仍要確認完工' }))
    expect(await screen.findByText('已確認完工，告訴師傅')).toBeInTheDocument()
    expect(bodyOf(fetchMock, '/api/schedule/4/done-confirmed')).toEqual({ method: 'PUT', body: { confirmed: true } })
  })

  describe('while photos are missing', () => {
    const photoItems = [
      { id: 11, name: '給水管走向', waived: false, photoIds: [3] },
      { id: 12, name: '試壓表', waived: false, photoIds: [] },
      { id: 13, name: '弱電箱', waived: false, photoIds: [] },
    ]
    const unphotographed = { ...assignment, photoItems }

    function askToConfirm(crew: CrewAssignment = unphotographed) {
      const fetchMock = stubFetch()
      render(<CrewDoneReview assignment={crew} run={runNow} />)
      fireEvent.click(screen.getByRole('button', { name: '確認完工' }))
      return fetchMock
    }

    it('names them before confirming, and confirms anyway when asked to', async () => {
      const fetchMock = askToConfirm()
      const ask = screen.getByRole('alertdialog', { name: '照片還沒拍齊' })
      expect(ask).toHaveTextContent('水電還有 2 項沒拍照：試壓表、弱電箱')
      expect(screen.getByRole('link', { name: '我自己補拍' })).toHaveAttribute('href', '/cases/2?tab=schedule#photo-list-4')
      expect(fetchMock).not.toHaveBeenCalled()
      fireEvent.click(screen.getByRole('button', { name: '仍要確認完工' }))
      expect(await screen.findByText('已確認完工，告訴師傅')).toBeInTheDocument()
      expect(screen.queryByRole('alertdialog')).toBeNull()
    })

    it('writes the LINE text that asks the crew for the photos without confirming', async () => {
      const fetchMock = askToConfirm()
      fireEvent.click(screen.getByRole('button', { name: '請師傅補拍' }))
      const line = decodeURIComponent((await screen.findByRole('link', { name: '傳到 LINE' })).getAttribute('href') ?? '')
      expect(line).toContain('阿明師傅您好，「林宅」水電還有 2 項沒拍照：試壓表、弱電箱。')
      expect(line).toContain('/s/crewtoken')
      expect(bodyOf(fetchMock, '/done-confirmed')).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: '關閉' }))
      expect(screen.getByRole('button', { name: '確認完工' })).toBeInTheDocument()
    })

    it('waives only the missing items and goes on to the open punch items', async () => {
      const fetchMock = askToConfirm({ ...unphotographed, openPunchItems: 1 })
      fireEvent.click(screen.getByRole('button', { name: '不用拍了' }))
      expect(await screen.findByRole('alertdialog', { name: '還有缺失未改善' })).toBeInTheDocument()
      expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual(['/api/photo-items/12/waived', '/api/photo-items/13/waived'])
      expect(bodyOf(fetchMock, '/12/waived')).toEqual({ method: 'PUT', body: { waived: true } })
    })
  })

  it('undoes a confirmation', async () => {
    const fetchMock = stubFetch()
    render(<CrewDoneReview assignment={{ ...assignment, doneConfirmedAt: '2026-12-21T03:00:00Z' }} run={runNow} />)
    expect(screen.getByText(/^✓ 已確認完工・/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '取消確認' }))
    await vi.waitFor(() => expect(bodyOf(fetchMock, '/api/schedule/4/done-confirmed')).toEqual({ method: 'PUT', body: { confirmed: false } }))
  })

  it('says the message was not prepared when the crew link fails, and tries again', async () => {
    const server = heldServer({ 'GET /schedule/4/link': { body: { token: 'crewtoken' } }, 'POST /schedule/4/link': { body: { token: 'crewtoken' } }, 'PUT /schedule/4/done-confirmed': { body: {} } })
    const recoverGet = server.fail('GET /schedule/4/link')
    const recoverPost = server.fail('POST /schedule/4/link')
    render(<CrewDoneReview assignment={assignment} run={runNow} />)
    fireEvent.click(screen.getByRole('button', { name: '確認完工' }))
    expect(await screen.findByText('「已確認完工，告訴師傅」的訊息沒準備好，還沒傳給師傅。')).toBeInTheDocument()
    recoverGet()
    recoverPost()
    fireEvent.click(screen.getByRole('button', { name: '再試一次' }))
    expect(await screen.findByRole('link', { name: '傳到 LINE' })).toBeInTheDocument()
    expect(server.sent('PUT', '/schedule/4/done-confirmed')).toHaveLength(1)
  })
})
