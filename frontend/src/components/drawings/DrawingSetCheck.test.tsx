import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Case, DrawingSet, DrawingSetSheet } from '../../api/types.ts'
import { drawing, serveDrawings } from '../../test/drawings.ts'
import { pickFromRowMenu } from '../../test/rowMenu.ts'
import DocumentsTab from '../case/DocumentsTab.tsx'

const sheet = (kind: DrawingSetSheet['kind'], name: string, changes: Partial<DrawingSetSheet> = {}): DrawingSetSheet => ({ kind, name, state: 'missing', trades: ['水電'], need: { assignmentId: 3, trade: '水電', startsOn: '2026-12-28' }, drawings: [], ...changes })
const demolition = sheet('demolition', '拆除圖', { trades: ['拆除'], need: { assignmentId: 2, trade: '拆除', startsOn: '2026-12-24' } })
const lights = sheet('lights', '天花燈具圖')
const paint = sheet('paint', '油漆色號', { trades: ['油漆'], need: null })
const setOf = (...sheets: DrawingSetSheet[]): DrawingSet => ({ sheets, hasTrades: true })

function openTab(changes: Partial<Case> = {}) {
  render(
    <MemoryRouter initialEntries={['/cases/7?tab=documents']}>
      <DocumentsTab caseData={{ id: 7, name: '陳宅', clientName: '陳先生', ...changes } as Case} />
    </MemoryRouter>,
  )
}

const section = () => screen.findByRole('region', { name: '師傅進場前要有的圖' })

describe('DrawingSetCheck', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-26T04:00:00Z') }))
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('says which drawing is missing, for whom and by when', async () => {
    serveDrawings({ documents: [], set: setOf(demolition, lights, paint) })
    openTab()
    const rows = within(await section()).getAllByRole('listitem')
    expect(rows.map((row) => row.textContent)).toEqual([expect.stringContaining('拆除圖拆除 12/24（四）已經進場'), expect.stringContaining('天花燈具圖水電 12/28（一）進場前要'), expect.stringContaining('油漆色號油漆還沒排進場')])
    expect(screen.getByText('還缺 3 張')).toBeInTheDocument()
  })

  it('uploads straight from the row with the name and the trades filled in', async () => {
    const answer = vi.fn((_sent: unknown) => drawing(9, '天花燈具圖'))
    serveDrawings({ documents: [], set: setOf(lights), answer })
    openTab()
    const file = new File(['x'], 'IMG_0412.jpg', { type: 'image/jpeg' })
    fireEvent.change(await screen.findByLabelText('上傳天花燈具圖'), { target: { files: [file] } })
    await waitFor(() => expect(answer).toHaveBeenCalledOnce())
    const { path, body } = answer.mock.calls[0][0] as { path: string; body: FormData }
    expect([path, body.get('title'), body.get('category'), body.getAll('trades')]).toEqual(['/cases/7/documents', '天花燈具圖', 'drawing', ['水電']])
  })

  it('keeps apart several files of one drawing, and says when an upload fails', async () => {
    const titles: unknown[] = []
    serveDrawings({ documents: [], set: setOf(lights), answer: ({ body }) => {
      titles.push((body as FormData).get('title'))
      return titles.length === 2 ? new Response(JSON.stringify({ error: { code: 'invalid', message: '檔案太大' } }), { status: 400 }) : drawing(9, '天花燈具圖')
    } })
    openTab()
    fireEvent.change(await screen.findByLabelText('上傳天花燈具圖'), { target: { files: [new File(['x'], '客廳.pdf'), new File(['y'], '主臥.pdf')] } })
    expect(await within(await section()).findByRole('alert')).toBeInTheDocument()
    expect(titles).toEqual(['天花燈具圖 客廳', '天花燈具圖 主臥'])
  })

  it('lets a drawing go for this case and takes it back', async () => {
    const answer = ({ body }: { body: unknown }) => setOf({ ...lights, state: (body as { skipped: boolean }).skipped ? 'skipped' : 'missing' })
    const sent = serveDrawings({ documents: [], set: setOf(lights), answer })
    openTab()
    await section()
    pickFromRowMenu('這案不需要', { about: '天花燈具圖' })
    fireEvent.click(await screen.findByRole('button', { name: '復原「天花燈具圖」' }))
    await waitFor(() => expect(screen.getByText('還缺 1 張')).toBeInTheDocument())
    expect(sent.map(({ path, body }) => [path, body])).toEqual([
      ['/cases/7/drawing-set/sheet', { kind: 'lights', skipped: true }],
      ['/cases/7/drawing-set/sheet', { kind: 'lights', skipped: false }],
    ])
  })

  it('still lists the drawings after the reminder is turned off, and turns it back on', async () => {
    const sent = serveDrawings({ documents: [], set: { ...setOf(lights), reminderOff: true }, answer: ({ body }) => ({ ...setOf(lights), reminderOff: (body as { off: boolean }).off }) })
    openTab()
    expect(await screen.findByText('還缺 1 張')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '恢復提醒' }))
    fireEvent.click(await screen.findByRole('button', { name: '圖用 LINE 傳，這案不提醒' }))
    expect(await screen.findByText('這案的圖用 LINE 傳，不提醒缺圖')).toBeInTheDocument()
    expect(sent.map(({ body }) => body)).toEqual([{ off: false }, { off: true }])
  })

  it('hears which drawing it is when the name was no help, and when the guess was wrong', async () => {
    const found = { ...lights, state: 'ready' as const, drawings: [{ groupId: 1, title: 'IMG_0412', crew: 'opened' as const }] }
    const sent = serveDrawings({ documents: [drawing(1, 'IMG_0412', { approval: { requestedAt: '2026-12-01T02:00:00Z', confirmedAt: '2026-12-02T02:00:00Z', confirmedBy: '王先生', signed: true } }), drawing(2, '合約', { category: 'contract' })], set: setOf(lights), answer: ({ body }) => ((body as { is: boolean }).is ? setOf(found) : setOf(lights)) })
    openTab()
    await section()
    pickFromRowMenu('已經上傳過，選是哪一張', { about: '天花燈具圖' })
    const choices = screen.getByRole('group', { name: '哪一張是天花燈具圖' })
    expect(within(choices).queryByRole('button', { name: '合約' })).not.toBeInTheDocument()
    fireEvent.click(within(choices).getByRole('button', { name: 'IMG_0412' }))
    expect(await screen.findByText('業主已簽・師傅開過')).toBeInTheDocument()
    pickFromRowMenu('「IMG_0412」不是天花燈具圖', { about: '天花燈具圖' })
    expect(await screen.findByText('還缺 1 張')).toBeInTheDocument()
    expect(sent.map(({ body }) => body)).toEqual([{ kind: 'lights', groupId: 1, is: true }, { kind: 'lights', groupId: 1, is: false }])
  })

  it('counts a table in the app as the drawing and links to it', async () => {
    serveDrawings({ documents: [], set: setOf({ ...lights, state: 'listed', listed: 12 }) })
    openTab()
    expect(await screen.findByText(/都有了 1 張/)).toBeInTheDocument()
    expect(screen.getByText('有燈具表（12 項）')).toHaveAttribute('href', '/cases/7/lights')
  })

  it('points to the quote and the schedule when there is nothing to go by', async () => {
    serveDrawings({ documents: [drawing(1, '平面圖')], set: { sheets: [], hasTrades: false } })
    openTab()
    expect(await screen.findByRole('link', { name: '排好工班' })).toHaveAttribute('href', '/cases/7?tab=schedule')
  })

  it('leaves an empty tab to one sentence', async () => {
    serveDrawings({ documents: [], set: { sheets: [], hasTrades: false } })
    openTab()
    expect(await screen.findByText('還沒有圖面')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: '排好工班' })).not.toBeInTheDocument()
  })

  it('stays away from finished cases', async () => {
    serveDrawings({ documents: [drawing(1, '平面圖')], set: setOf(lights) })
    openTab({ acceptedAt: '2026-12-20T00:00:00Z' })
    await screen.findByText('平面圖')
    expect(screen.queryByText('天花燈具圖')).not.toBeInTheDocument()
  })
})
