import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SiteWallDesk } from '../api/types.ts'
import { wallDesk } from '../test/siteWall.ts'
import SiteWallPage from './SiteWallPage.tsx'

function open(desk: SiteWallDesk) {
  const calls: string[] = []
  const answers: Record<string, unknown> = {
    'GET /api/cases/7/site-wall': desk,
    'POST /api/cases/7/site-wall-link': { token: 'made', stopped: false },
    'POST /api/cases/7/site-wall-link/renew': { token: 'fresh', stopped: false },
    'DELETE /api/cases/7/site-wall-link': { token: '', stopped: true },
  }
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const call = `${init?.method ?? 'GET'} ${String(input)}`
      calls.push(call)
      return Promise.resolve(new Response(JSON.stringify(answers[call] ?? {}), { status: answers[call] ? 200 : 404, headers: { 'Content-Type': 'application/json' } }))
    }),
  )
  render(
    <MemoryRouter initialEntries={['/cases/7/wall?from=schedule']}>
      <Routes>
        <Route path="/cases/:caseId/wall" element={<SiteWallPage />} />
      </Routes>
    </MemoryRouter>,
  )
  return calls
}

const whole = () => screen.findByRole('article', { name: '整個工地的施工單' })
const code = { name: 'QR code，掃描看最新日期' }

describe('SiteWallPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('prints dates, hours, contact and safe notes, never the client or a passcode', async () => {
    open(wallDesk)
    const paper = await whole()
    for (const text of ['週一～週六', '09:00–17:00', '水電', '木作', '搬料走貨梯', '木光設計', '0912345678']) {
      expect(within(paper).getByText(text)).toBeInTheDocument()
    }
    expect(paper).not.toHaveTextContent(/1234#|林/)
    expect(within(paper).getByRole('img', code)).toBeInTheDocument()
    expect(paper).toHaveTextContent(/\d{4}\/\d{1,2}\/\d{1,2} 印/)
  })

  it('prints a held note only after the designer ticks it', async () => {
    open(wallDesk)
    const paper = await whole()
    fireEvent.click(screen.getByRole('button', { name: '改工地須知' }))
    const door = screen.getByRole('checkbox', { name: /大門密碼 1234#/ })
    expect(door).not.toBeChecked()
    fireEvent.click(door)
    expect(paper).toHaveTextContent('大門密碼 1234#')
    fireEvent.click(door)
    expect(paper).not.toHaveTextContent('1234#')
  })

  it('adds a sheet for a trade and says what is not settled yet', async () => {
    open(wallDesk)
    await whole()
    fireEvent.click(screen.getByRole('button', { name: '水電' }))
    const sheet = screen.getByRole('article', { name: '水電的施工單' })
    expect(sheet).toHaveTextContent('開關離地 120 公分')
    expect(within(sheet).getByRole('row', { name: /雙插 2 30 電視櫃/ })).toBeInTheDocument()
    expect(sheet).toHaveTextContent('櫃體還有沒定案的')
    expect(sheet).not.toHaveTextContent('搬料走貨梯')
    expect(screen.getByText(/櫃體還沒定案的先不印/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '整個工地' }))
    fireEvent.click(screen.getByRole('button', { name: '水電' }))
    expect(screen.getByRole('button', { name: '列印或存成 PDF' })).toBeDisabled()
  })

  it('makes the code on first use, and replaces or stops it after asking', async () => {
    const calls = open({ ...wallDesk, link: { token: '', stopped: false } })
    const paper = await whole()
    expect(calls).toContain('POST /api/cases/7/site-wall-link')
    fireEvent.click(screen.getByRole('button', { name: '改 QR code' }))
    fireEvent.click(screen.getByRole('button', { name: '換新的' }))
    expect(calls).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: '確定換新的' }))
    expect(await screen.findByRole('button', { name: '停用' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '看掃到的畫面' })).toHaveAttribute('href', '/s/fresh')
    fireEvent.click(screen.getByRole('button', { name: '停用' }))
    fireEvent.click(screen.getByRole('button', { name: '確定停用' }))
    expect(await screen.findByRole('button', { name: '放上 QR code' })).toBeInTheDocument()
    expect(within(paper).queryByRole('img', code)).not.toBeInTheDocument()
    expect(paper).toHaveTextContent('進場前先問設計師')
  })

  it('keeps a stopped code stopped when the page opens again', async () => {
    const calls = open({ ...wallDesk, link: { token: '', stopped: true } })
    await whole()
    expect(calls).toEqual(['GET /api/cases/7/site-wall'])
  })

  it('marks the trade working today on screen only, and edits the parts of the paper where they are', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const [visit] = wallDesk.trades.flatMap(({ visits }) => visits.filter(({ done }) => !done))
    vi.setSystemTime(new Date(`${visit.startsOn}T04:00:00Z`))
    open(wallDesk)
    const paper = await whole()
    const marks = within(paper).getAllByText('今天')
    expect(marks[0]).toHaveClass('no-print')
    expect(screen.getByText(/^今天在做/)).toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(within(paper).getByRole('link', { name: '改進場日期' })).toHaveAttribute('href', '/cases/7?tab=schedule')
    fireEvent.click(within(paper).getByRole('button', { name: '改地點' }))
    fireEvent.change(screen.getByRole('textbox', { name: '紙上寫的工地名稱' }), { target: { value: '五樓' } })
    expect(paper).toHaveTextContent('五樓')
    vi.useRealTimers()
  })

  it('says where to go when no crew is scheduled or the phone is missing', async () => {
    open({ ...wallDesk, trades: [], studio: { name: '', phone: '', lineId: '' } })
    await whole()
    expect(screen.getByRole('link', { name: '去排工班' })).toHaveAttribute('href', '/cases/7?tab=schedule')
    expect(screen.getByRole('link', { name: '去填電話' })).toBeInTheDocument()
  })
})
