import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { WeeklyReport, WeeklyReportInput, WeeklyReports } from '../api/types.ts'
import UnsavedEdits from '../components/UnsavedEdits.tsx'
import { heldServer } from '../test/heldServer.ts'
import WeeklyReportPage from './WeeklyReportPage.tsx'

const week = { from: '2026-12-04', to: '2026-12-10', weekNo: 6 }
const choices = [
  { photoId: 11, takenOn: '2026-12-10', spot: '客廳', beforePhotoId: 1, beforeTakenOn: '2026-11-02' },
  { photoId: 12, takenOn: '2026-12-09' },
  { photoId: 13, takenOn: '2026-12-08' },
  { photoId: 14, takenOn: '2026-12-01', spot: '主臥' },
]
const logs = [{ id: 1, caseId: 1, logDate: '2026-12-09', summary: '客廳貼好壁紙', concealedWork: false, photoIds: [12], createdAt: '' }]
const todos = [
  { kind: 'task', id: 7, title: '選門把', dueOn: '', overdue: false, forClient: true },
  { kind: 'payment', title: '工程款（木作）', amount: 90000, dueOn: '2026-12-20', overdue: false, token: 'p1' },
]

function sentReport(id: number, more: Partial<WeeklyReport> = {}): WeeklyReport {
  return { id, ...week, words: '家有了形狀', done: '客廳貼好壁紙', progress: '', coming: '', asks: '', photos: [{ photoId: 12, takenOn: '2026-12-09' }], sentAt: '2026-12-10T04:00:00Z', ...more }
}

function openPage(weekly: Partial<WeeklyReports> = {}, archivedAt: string | null = null) {
  vi.stubGlobal('scrollTo', vi.fn())
  let reports: WeeklyReports = { ...week, photos: choices, draft: null, sent: [], ...weekly }
  const server = heldServer({
    'GET /cases/1/site-logs': { body: logs },
    'GET /cases/1/crew-assignments': { body: [] },
    'GET /cases/1/schedule': { body: [] },
    'GET /cases/1/client-todos': { body: todos },
    'GET /cases/1/appointments': { body: { appointments: [], progressToken: reports.sent.length > 0 ? 'tok' : '' } },
    'GET /cases/1/weekly-reports': () => ({ body: reports }),
    'POST /cases/1/weekly-reports': () => {
      reports = { ...reports, draft: null, sent: [sentReport(3), ...reports.sent] }
      return { body: { ...reports, token: 'tok' } }
    },
    'PUT /cases/1/weekly-report-reminder': () => {
      reports = { ...reports, off: !reports.off }
      return { body: reports }
    },
    'DELETE /weekly-reports/3': () => {
      const [taken, ...sent] = reports.sent
      reports = { ...reports, draft: { ...taken, sentAt: undefined }, sent }
      return { body: reports }
    },
    'DELETE /weekly-reports/2': () => {
      reports = { ...reports, sent: reports.sent.filter(({ id }) => id !== 2) }
      return { body: reports }
    },
    'GET /cases/1': { body: { id: 1, name: '林宅', clientName: '林小姐', archivedAt, summary: {}, stage: { phase: 'working', current: [], next: [], percent: 40 } } },
  })
  render(
    <MemoryRouter initialEntries={['/cases/1/weekly']}>
      <UnsavedEdits>
        <Routes>
          <Route path="/cases/:caseId/weekly" element={<WeeklyReportPage />} />
        </Routes>
      </UnsavedEdits>
    </MemoryRouter>,
  )
  return server
}

const slides = () => within(screen.getByRole('list', { name: '第 6 週的照片' })).getAllByRole('button', { name: /^看大圖/ }).map((button) => button.getAttribute('aria-label'))
const line = () => decodeURIComponent(screen.getByRole('link', { name: '傳到 LINE' }).getAttribute('href') ?? '')

afterEach(() => vi.unstubAllGlobals())

describe('WeeklyReportPage', () => {
  it('offers to load again when the week cannot be loaded', async () => {
    const server = openPage()
    const recover = server.fail('GET /cases/1/weekly-reports')
    const retry = await screen.findByRole('button', { name: /重試|重新載入|再試/ }, { timeout: 4000 })
    recover()
    fireEvent.click(retry)
    expect(await screen.findByRole('button', { name: '傳給業主' })).toBeEnabled()
  })

  it('opens with a written week and sends it in one press, with the payment only in the LINE text', async () => {
    const server = openPage()
    expect(await screen.findByRole('textbox', { name: '這週' })).toHaveValue('客廳貼好壁紙')
    expect(screen.getByRole('textbox', { name: '進度' })).toHaveValue('整體約完成 40%')
    expect(screen.getByRole('textbox', { name: '請您幫忙' })).toHaveValue('選門把')
    expect(slides()).toEqual(['看大圖：11/2（一） 客廳', '看大圖：12/10（四） 客廳', '看大圖：12/8（二）', '看大圖：12/9（三）'])

    fireEvent.click(screen.getByRole('button', { name: '傳給業主' }))
    expect(await screen.findByText('第 6 週放上進度頁了，傳 LINE 跟業主說')).toBeInTheDocument()
    const [{ body }] = server.sent('POST', '/cases/1/weekly-reports')
    expect(body).toMatchObject({ done: '客廳貼好壁紙', asks: '選門把', photos: [{ photoId: 11, beforePhotoId: 1, caption: '客廳' }, { photoId: 13 }, { photoId: 12 }] })
    expect(JSON.stringify(body)).not.toMatch(/90,?000|工程款/)
    expect(line()).toContain('・工程款（木作） NT$ 90,000')
    expect(line()).toContain('/s/tok')
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('lets every photo be removed, brought back, moved, exchanged and shown without the earlier one', async () => {
    const server = openPage()
    fireEvent.click(await screen.findByRole('button', { name: '拿掉照片 2' }))
    expect(slides()).toHaveLength(3)
    fireEvent.click(screen.getByRole('button', { name: /復原/ }))
    expect(slides()).toHaveLength(4)
    fireEvent.click(screen.getByRole('button', { name: /^跟 11\/2 對照/ }))
    fireEvent.click(screen.getByRole('button', { name: '照片 1往後移' }))
    fireEvent.click(screen.getByRole('button', { name: '換一張：照片 3' }))
    fireEvent.click(within(await screen.findByRole('dialog', { name: '選照片' })).getByRole('button', { name: '更早 1：12/1（二） 主臥' }))
    fireEvent.change(screen.getByRole('textbox', { name: '照片 1的說明' }), { target: { value: '玄關' } })
    fireEvent.change(screen.getByRole('textbox', { name: '給業主的一句話' }), { target: { value: '客廳很亮' } })
    fireEvent.click(screen.getByRole('button', { name: '傳給業主' }))
    await screen.findByText(/放上進度頁了/)
    const body = server.sent('POST', '/cases/1/weekly-reports')[0].body as WeeklyReportInput
    expect(body.words).toBe('客廳很亮')
    expect(body.photos).toEqual([
      { photoId: 13, beforePhotoId: 0, caption: '玄關' },
      { photoId: 11, beforePhotoId: 0, caption: '客廳' },
      { photoId: 14, beforePhotoId: 0, caption: '主臥' },
    ])
  })

  it('keeps what was written when sending fails', async () => {
    const server = openPage()
    fireEvent.change(await screen.findByRole('textbox', { name: '這週' }), { target: { value: '我自己寫的' } })
    server.fail('POST /cases/1/weekly-reports')
    fireEvent.click(screen.getByRole('button', { name: '傳給業主' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: '這週' })).toHaveValue('我自己寫的')
  })

  it('shows a week that was just sent, whether it was seen, and takes it back to be changed', async () => {
    openPage({ sent: [sentReport(3, { openedAt: '2026-12-10T10:00:00Z' })] })
    expect(await screen.findByText('業主 12/10（四）看過')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /家有了形狀/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '收回來改' }))
    fireEvent.click(screen.getByRole('button', { name: '確定收回' }))
    expect(await screen.findByRole('textbox', { name: '給業主的一句話' })).toHaveValue('家有了形狀')
  })

  it('takes an older week off the page without touching the one being written', async () => {
    openPage({ sent: [sentReport(2, { from: '2026-11-27', to: '2026-12-03', weekNo: 5, sentAt: '2026-12-03T04:00:00Z' })] })
    fireEvent.change(await screen.findByRole('textbox', { name: '這週' }), { target: { value: '寫到一半' } })
    fireEvent.click(screen.getByRole('button', { name: '從進度頁收回' }))
    fireEvent.click(screen.getByRole('button', { name: '確定收回' }))
    await waitFor(() => expect(screen.queryByText('之前傳的')).toBeNull())
    expect(screen.getByRole('textbox', { name: '這週' })).toHaveValue('寫到一半')
  })

  it('turns the reminder of one case off', async () => {
    const server = openPage()
    const remind = await screen.findByRole('checkbox', { name: '一週沒傳就提醒我' })
    expect(remind).toBeChecked()
    fireEvent.click(remind)
    await waitFor(() => expect(remind).not.toBeChecked())
    expect(server.sent('PUT', '/cases/1/weekly-report-reminder')[0].body).toEqual({ off: true })
  })

  it('only looks back in a closed case', async () => {
    openPage({ sent: [sentReport(3)] }, '2026-12-10T10:00:00Z')
    expect(await screen.findByRole('heading', { name: '之前傳的' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '傳給業主' })).toBeNull()
    expect(screen.queryByRole('checkbox')).toBeNull()
  })

  it('offers the photos the crew took without putting them in by itself', async () => {
    openPage({ photos: [], crewPhotos: [{ photoId: 21, takenOn: '2026-12-09', spot: '水電' }] })
    fireEvent.click(await screen.findByRole('button', { name: '＋ 加照片' }))
    fireEvent.click(within(await screen.findByRole('dialog', { name: '選照片' })).getByRole('button', { name: '師傅完工時拍的 1：12/9（三） 水電' }))
    expect(slides()).toHaveLength(1)
  })
})
