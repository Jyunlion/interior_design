import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { NeighborNotice } from '../api/types.ts'
import { neighborNotice } from '../test/neighborNotice.ts'
import NeighborNoticePage from './NeighborNoticePage.tsx'

type Answer = Partial<NeighborNotice> | { status: number; error: string }

function open(notice: Partial<NeighborNotice> = {}, answers: Record<string, Answer> = {}) {
  const sent: [string, unknown][] = []
  const first = { ...neighborNotice, ...notice }
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const call = `${init?.method ?? 'GET'} ${String(input).replace('/api/cases/7/neighbor-notice', '')}`
      if (init?.body) {
        sent.push([call, JSON.parse(String(init.body))])
      }
      const answer = answers[call] ?? {}
      const failed = 'status' in answer
      const body = failed ? { error: 'invalid', message: answer.error } : { ...first, ...answer }
      return Promise.resolve(new Response(JSON.stringify(body), { status: failed ? answer.status : 200, headers: { 'Content-Type': 'application/json' } }))
    }),
  )
  render(
    <MemoryRouter initialEntries={['/cases/7/notice']}>
      <Routes>
        <Route path="/cases/:caseId/notice" element={<NeighborNoticePage />} />
      </Routes>
    </MemoryRouter>,
  )
  return sent
}

const paper = () => screen.findByRole('article', { name: '給鄰居的施工公告' })
const editPart = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const printButton = () => screen.getByRole('button', { name: '列印或存成 PDF' })

describe('NeighborNoticePage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('shows one paper with the period, hours, noisy days and contact', async () => {
    open()
    const sheet = await paper()
    for (const text of ['施工期間（2099 年）', '週一～週六', '09:00–17:00', '週日、國定假日', '拆除', '水電', '木光設計', '02-27001234', '5樓']) {
      expect(within(sheet).getByText(text)).toBeInTheDocument()
    }
    expect(sheet).toHaveTextContent('1/5（一）～3/20（五）')
    expect(sheet).toHaveTextContent('1/12（一）～1/14（三）')
    expect(sheet).not.toHaveTextContent('油漆')
    expect(decodeURIComponent(screen.getByRole('link', { name: '傳到 LINE' }).getAttribute('href') ?? '')).toContain('【施工公告】5樓')
  })

  it('remembers the paper that was printed', async () => {
    const print = vi.fn()
    vi.stubGlobal('print', print)
    const sent = open({}, { 'POST /given': { given: { on: '2098-12-28', from: '2099-01-05', to: '2099-03-20', changes: [] } } })
    await paper()
    fireEvent.click(printButton())
    expect(await screen.findByText(/12\/28（日） 印過或傳過/)).toBeInTheDocument()
    expect(print).toHaveBeenCalledOnce()
    expect(sent).toEqual([['POST /given', { key: 'k1', kept: false }]])
  })

  it('says the paper is old and lets the designer keep it', async () => {
    const old = { on: '2098-12-28', from: '2098-12-29', to: '2099-03-20' }
    const sent = open({ given: { ...old, changes: ['period', 'noisy'] } }, { 'POST /given': { given: { ...old, changes: [] } } })
    const notice = await screen.findByRole('region', { name: '貼出去的公告是舊的' })
    expect(notice).toHaveTextContent('施工期間、會吵的日子已經改了。原本寫 12/29（一）～3/20（五）。')
    fireEvent.click(within(notice).getByRole('button', { name: '不用換，沿用舊的' }))
    await waitFor(() => expect(screen.queryByRole('region', { name: '貼出去的公告是舊的' })).toBeNull())
    expect(sent).toEqual([['POST /given', { key: 'k1', kept: true }]])
  })

  it('says what is missing instead of printing blanks', async () => {
    open({ missing: ['schedule', 'hours', 'contact'], from: '', to: '', workHours: '', noise: [], contactPhone: '' })
    const gaps = await screen.findByRole('region', { name: '還不能印，先補這些' })
    expect(within(gaps).getByRole('link', { name: '去排工班' })).toHaveAttribute('href', '/cases/7?tab=schedule')
    expect(within(gaps).getByRole('link', { name: '去填施工時間' })).toHaveAttribute('href', '/cases/7/edit#case-site')
    expect(gaps).toHaveTextContent('還沒寫聯絡電話')
    expect(screen.queryByRole('article')).toBeNull()
    expect(printButton()).toBeDisabled()
    expect(screen.queryByRole('link', { name: '傳到 LINE' })).toBeNull()
  })

  it('lets the designer correct the noisy trades', async () => {
    const sent = open({}, { 'PUT ': { noise: [neighborNotice.noise[0]] } })
    const sheet = await paper()
    editPart('改會吵的日子')
    const days = within(screen.getByRole('group', { name: '水電吵到哪一天' }))
    expect(days.getAllByRole('button', { pressed: true })).toHaveLength(3)
    fireEvent.click(days.getByRole('button', { name: '吵到 1/16（五）' }))
    await waitFor(() => expect(sheet).not.toHaveTextContent('水電'))
    expect(sent).toEqual([['PUT ', { place: null, contactName: null, contactPhone: null, noise: [{ trade: '水電', on: true, days: 5 }] }]])
    fireEvent.click(within(screen.getByRole('group', { name: '拆除吵到哪一天' })).getByRole('button', { name: '不吵' }))
    await waitFor(() => expect(sent).toHaveLength(2))
    expect(sent[1][1]).toMatchObject({ noise: [{ trade: '拆除', on: false, days: 0 }] })
  })

  it('keeps a trade ticked while an earlier tick is still being saved', async () => {
    const noise = ['拆除', '泥作', '木作'].map((trade) => ({ ...neighborNotice.noise[0], key: trade, trade, on: false }))
    open({ noise })
    await paper()
    editPart('改會吵的日子')
    const none = (trade: string) => within(screen.getByRole('group', { name: `${trade}吵到哪一天` })).getByRole('button', { name: '不吵' })
    const loud = (trade: string) => within(screen.getByRole('group', { name: `${trade}吵到哪一天` })).getByRole('button', { name: '吵到 1/9（五）' })
    const answers: ((saved: string[]) => void)[] = []
    const answerWith = (saved: string[]) => new Response(JSON.stringify({ ...neighborNotice, noise: noise.map((noisy) => ({ ...noisy, on: saved.includes(noisy.key) })) }), { headers: { 'Content-Type': 'application/json' } })
    vi.stubGlobal('fetch', () => new Promise<Response>((resolve) => answers.push((saved) => resolve(answerWith(saved)))))
    fireEvent.click(loud('泥作'))
    fireEvent.click(loud('木作'))
    await waitFor(() => expect(answers).toHaveLength(1))
    answers[0](['泥作'])
    await waitFor(() => expect(answers).toHaveLength(2))
    expect(none('泥作')).toHaveAttribute('aria-pressed', 'false')
    expect(none('木作')).toHaveAttribute('aria-pressed', 'false')
    answers[1](['泥作', '木作'])
    await waitFor(() => expect(printButton()).toBeEnabled())
    expect(none('木作')).toHaveAttribute('aria-pressed', 'false')
  })

  it('saves the place by itself and prints only what was saved', async () => {
    const sent = open({}, { 'PUT ': { place: 'A棟5樓' } })
    const sheet = await paper()
    editPart('改地點')
    fireEvent.click(screen.getByRole('button', { name: 'A棟5樓' }))
    expect(within(sheet).getByText('A棟5樓')).toBeInTheDocument()
    expect(printButton()).toBeDisabled()
    await waitFor(() => expect(printButton()).toBeEnabled(), { timeout: 2000 })
    expect(sent).toEqual([['PUT ', { place: 'A棟5樓', contactName: null, contactPhone: null, noise: [] }]])
  })

  it('puts the paper before the words and sends the other parts to where they are kept', async () => {
    open()
    const sheet = await paper()
    expect(sheet.compareDocumentPosition(screen.getByRole('heading', { name: 'LINE 文字' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.getByRole('link', { name: '改施工期間' })).toHaveAttribute('href', '/cases/7?tab=schedule')
    expect(screen.getByRole('link', { name: '改施工時間' })).toHaveAttribute('href', '/cases/7/edit#case-site')
    editPart('改聯絡人')
    expect(within(screen.getByRole('dialog', { name: '有事找誰' })).getAllByRole('textbox')).toHaveLength(2)
    for (const edit of sheet.querySelectorAll('.paper-edit')) {
      expect(edit).toHaveClass('no-print')
    }
  })

  it('fills the missing phone on the paper itself', async () => {
    open({ missing: ['contact'], contactPhone: '' }, { 'PUT ': { missing: [], contactPhone: '02-2700' } })
    const sheet = await paper()
    expect(sheet).toHaveTextContent('你的電話？')
    expect(sheet.closest('.no-print')).not.toBeNull()
    editPart('改聯絡人')
    fireEvent.change(screen.getByRole('textbox', { name: '聯絡電話' }), { target: { value: '02-2700' } })
    await waitFor(() => expect(printButton()).toBeEnabled(), { timeout: 2000 })
    expect((await paper()).closest('.no-print')).toBeNull()
  })

  it('keeps every form beside the paper on a computer', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    open()
    await paper()
    expect(screen.getByRole('textbox', { name: '公告上的地點' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: '水電吵到哪一天' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '改地點' })).toBeNull()
  })

  it('does not print the client’s name', async () => {
    open({}, { 'PUT ': { status: 400, error: '公告會貼在公共空間，不能寫業主的姓名或電話' } })
    await paper()
    editPart('改地點')
    fireEvent.change(screen.getByRole('textbox', { name: '公告上的地點' }), { target: { value: '林雅婷家' } })
    expect(await screen.findAllByText(/不能寫業主的姓名或電話/, {}, { timeout: 2000 })).not.toHaveLength(0)
    expect(printButton()).toBeDisabled()
    expect(screen.queryByRole('link', { name: '傳到 LINE' })).toBeNull()
  })

  it('warns when a crew works on a Sunday the notice calls quiet', async () => {
    open({ sundayTrades: ['水電'] })
    expect(await screen.findByText(/水電有排週日施工/)).toBeInTheDocument()
  })

  it('prints one statement of days and one of hours, and says when the case disagrees', async () => {
    open({ workHours: '平日 09:00–17:00' })
    const sheet = await paper()
    expect(sheet).toHaveTextContent('週一～週六')
    expect(sheet).toHaveTextContent('09:00–17:00')
    expect(sheet).not.toHaveTextContent('平日')
    expect(screen.getByText(/可施工時間寫的是週一～週五，施工日卻是週一～週六/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '去改成一樣的' })).toHaveAttribute('href', '/cases/7/edit#case-site')
  })
})
