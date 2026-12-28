import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SearchAnswer, SearchHit, SearchResults } from '../api/types.ts'
import { rememberCase, rememberSearch } from '../lib/recents.ts'
import { rememberSignedIn } from '../lib/sessionHint.ts'
import { cabinetOf, spaceOf } from '../test/spaces.ts'
import SearchPage from './SearchPage.tsx'

const nothing: SearchResults = { terms: [], synonyms: [], groups: [] }
const answerOf = (caseId: number, caseName: string, change: Partial<SearchAnswer>): SearchAnswer => ({ kind: 'case', caseId, caseName, clientName: '', state: 'running', ...change })
const bedroomOf = (caseId: number, caseName: string, change: Partial<SearchAnswer> = {}) =>
  answerOf(caseId, caseName, { kind: 'space', space: { sheet: spaceOf('主臥', { cabinets: [cabinetOf(1, '衣櫃', 240), cabinetOf(2, '床頭櫃', null)] }), choices: [], scheduled: false }, ...change })

let replies: Record<string, { answers?: SearchAnswer[]; results?: SearchResults }>
let held: (() => void)[] | null

function reply(url: string) {
  const query = decodeURIComponent(url.split('q=')[1])
  const { answers = [], results = nothing } = replies[query] ?? {}
  return new Response(JSON.stringify(url.includes('/answers') ? { answers } : results), { headers: { 'Content-Type': 'application/json' } })
}

function CurrentPath() {
  const { pathname } = useLocation()
  return <p data-testid="path">{decodeURIComponent(pathname)}</p>
}

function open(path = '/search') {
  render(
    <MemoryRouter initialEntries={[path]}>
      <CurrentPath />
      <Routes>
        <Route path="/search" element={<SearchPage />} />
        <Route path="*" element={null} />
      </Routes>
    </MemoryRouter>,
  )
}

const field = () => screen.getByLabelText('搜尋所有紀錄')
const type = (value: string) => fireEvent.change(field(), { target: { value } })
const answerLinks = async () => within(await screen.findByRole('region', { name: '答案' })).getAllByRole('link')

describe('answers on the search page', () => {
  beforeEach(() => {
    localStorage.clear()
    replies = {}
    held = null
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => (held ? new Promise((resolve) => held?.push(() => resolve(reply(String(input))))) : Promise.resolve(reply(String(input))))))
  })
  afterEach(() => {
    localStorage.clear()
    vi.unstubAllGlobals()
  })

  it('answers a call on the first row and opens that space with Enter', async () => {
    replies['王12 主臥'] = { answers: [bedroomOf(5, '中山案', { clientName: '王小姐' })] }
    open()
    type('王12 主臥')
    const [first] = await answerLinks()
    expect(first).toHaveTextContent('中山案・主臥王小姐定了 1／2，還差：床頭櫃尺寸')
    fireEvent.keyDown(field(), { key: 'Enter' })
    expect(screen.getByTestId('path')).toHaveTextContent('/cases/5/spaces/主臥')
  })

  it('answers who agreed with the record of that case', async () => {
    replies['王小姐 簽名'] = { answers: [answerOf(5, '中山案', { kind: 'history' })] }
    open()
    type('王小姐 簽名')
    const [first] = await answerLinks()
    expect(first).toHaveTextContent('確認紀錄')
    expect(first).toHaveAttribute('href', '/cases/5/history')
  })

  it('answers when the fridge and the movers can come, and says so when nothing is scheduled', async () => {
    const fridge = { key: 'appliances', name: '冰箱、大型家電', on: '2099-03-13', earlier: [{ name: '洗碗機', by: '2099-03-02' }] }
    replies['林宅 冰箱'] = { answers: [answerOf(5, '林宅', { kind: 'move_in', moveIn: [fridge, { key: 'moving', name: '搬家', on: '2099-03-17' }] }), answerOf(6, '王宅', { kind: 'move_in', moveIn: [{ key: 'moving', name: '搬家' }] })] }
    open()
    type('林宅 冰箱')
    const [dated, open6] = await answerLinks()
    expect(dated).toHaveTextContent(/林宅・哪天可以搬進來.*冰箱、大型家電：大約 3\/13（.）之後，「洗碗機」不用等，3\/2（.）前先送到工地.*搬家：大約 3\/17/)
    expect(dated).toHaveAttribute('href', '/cases/5?tab=schedule#move-in')
    expect(open6).toHaveTextContent('日期還沒定，排好工班就推得出來')
    expect(open6).toHaveAttribute('href', '/cases/6?tab=schedule')
  })

  it('opens the first result as soon as it arrives when Enter comes early, but not while choosing a character', async () => {
    replies['主臥'] = { answers: [bedroomOf(5, '中山案')] }
    held = []
    open()
    type('主臥')
    fireEvent.keyDown(field(), { key: 'Enter', isComposing: true })
    fireEvent.keyDown(field(), { key: 'Enter' })
    await waitFor(() => expect(held).toHaveLength(2))
    expect(screen.getByTestId('path')).toHaveTextContent('/search')
    held.forEach((send) => send())
    await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/cases/5/spaces/主臥'))
  })

  it('keeps the last results while the next ones load and waits for unfinished zhuyin', async () => {
    replies['主臥'] = { answers: [bedroomOf(5, '中山案')] }
    replies['主臥 林'] = { answers: [bedroomOf(6, '林宅')] }
    open()
    type('主臥')
    await answerLinks()
    const requests = vi.mocked(fetch).mock.calls.length
    type('主臥 ㄌㄧㄣˊ')
    await new Promise((resolve) => window.setTimeout(resolve, 250))
    expect(vi.mocked(fetch).mock.calls).toHaveLength(requests)
    expect((await answerLinks())[0]).toHaveTextContent('中山案')
    held = []
    type('主臥 林')
    await waitFor(() => expect(held).toHaveLength(2))
    expect((await answerLinks())[0]).toHaveTextContent('中山案')
    expect(screen.queryByText('搜尋中…')).not.toBeInTheDocument()
    held.forEach((send) => send())
    await waitFor(async () => expect((await answerLinks())[0]).toHaveTextContent('林宅'))
  })

  it('moves between the field and the results with the arrow keys and folds a long list', async () => {
    replies['主臥'] = { answers: Array.from({ length: 8 }, (_, index) => bedroomOf(index + 1, `案子${index + 1}`, index === 7 ? { state: 'archived' } : {})) }
    open()
    type('主臥')
    const links = await answerLinks()
    expect(links).toHaveLength(6)
    fireEvent.keyDown(field(), { key: 'ArrowDown' })
    fireEvent.keyDown(links[0], { key: 'ArrowDown' })
    expect(links[1]).toHaveFocus()
    fireEvent.keyDown(links[1], { key: 'ArrowUp' })
    fireEvent.keyDown(links[0], { key: 'ArrowUp' })
    expect(field()).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: /還有 2 筆/ }))
    expect((await answerLinks())[7]).toHaveTextContent('案子8・主臥已封存')
  })

  it('tells visits with a call button, quotes, what is due and the progress link', async () => {
    replies['全部'] = {
      answers: [
        answerOf(1, '板橋案', { kind: 'trade', trade: '水電', visits: [{ id: 1, trade: '水電', crewName: '阿明', phone: '0912-345-678', startsOn: '2026-12-28', endsOn: '2026-12-30', done: false, confirmed: true }] }),
        answerOf(2, '林宅', { kind: 'quote', quotes: [{ id: 9, version: 2, status: 'confirmed', total: 1200000, validUntil: '' }] }),
        answerOf(3, '陳宅', { kind: 'payment', payments: [{ id: 4, label: '第一期', amount: 300000, dueOn: '2026-12-20', daysOverdue: 4, requested: true, transferReported: false }] }),
        answerOf(4, '王宅', { kind: 'progress', progressToken: 'abc' }),
        answerOf(5, '李宅', { kind: 'progress' }),
      ],
    }
    open('/search?q=全部')
    const answers = await screen.findByRole('region', { name: '答案' })
    expect(within(answers).getByRole('link', { name: /板橋案・水電/ })).toHaveTextContent('12/28到12/30・阿明・師傅已確認')
    expect(within(answers).getByRole('link', { name: '撥打給阿明' })).toHaveAttribute('href', 'tel:0912345678')
    const quote = within(answers).getByRole('link', { name: /林宅・報價/ })
    expect(quote).toHaveTextContent('第 2 版・業主已確認・NT$ 1,200,000')
    expect(quote).toHaveAttribute('href', '/quotes/9?case=2')
    expect(within(answers).getByRole('link', { name: /陳宅・請款/ })).toHaveTextContent('第一期 NT$ 300,000・逾期 4 天')
    expect(within(answers).getByRole('link', { name: '打開：王宅・業主進度頁' })).toHaveAttribute('href', expect.stringMatching(/\/s\/abc$/))
    expect(decodeURIComponent(within(answers).getByRole('link', { name: '傳 LINE：王宅・業主進度頁' }).getAttribute('href') ?? '')).toContain('/s/abc')
    expect(within(answers).getByRole('link', { name: /李宅・業主進度頁/ })).toHaveTextContent('還沒產生連結')
  })

  it('offers a call on crews and clients found by their number', async () => {
    const hit = { id: 9, caseId: 0, caseName: '', archived: false, title: '陳師傅', snippet: '', date: '', parentId: 0, version: 0, status: '', amount: 0, phone: '0922111333' } satisfies SearchHit
    replies['1333'] = { results: { ...nothing, groups: [{ kind: 'crew', more: false, hits: [hit] }] } }
    open('/search?q=1333')
    expect(await screen.findByRole('link', { name: '撥打給陳師傅' })).toHaveAttribute('href', 'tel:0922111333')
  })

  it('still shows the records when the answers cannot be read', async () => {
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(String(input).includes('/answers') ? new Response('{}', { status: 500 }) : new Response(JSON.stringify(nothing)))))
    open('/search?q=主臥')
    expect(await screen.findByText('找不到符合「主臥」的紀錄。')).toBeInTheDocument()
  })

  it('offers what was searched and opened lately, and forgets it at logout', async () => {
    replies['主臥'] = { answers: [bedroomOf(5, '中山案')] }
    rememberSearch('林 報價')
    rememberCase({ id: 3, name: '大安路案', clientName: '陳小姐' })
    open()
    expect(screen.getByRole('link', { name: /大安路案/ })).toHaveAttribute('href', '/cases/3')
    expect(screen.getByRole('button', { name: '林 報價' })).toBeInTheDocument()
    type('主臥')
    const [first] = await answerLinks()
    fireEvent.click(first)
    expect(JSON.parse(localStorage.getItem('recents') ?? '{}').searches).toEqual(['主臥', '林 報價'])
    rememberSignedIn(false)
    expect(localStorage.getItem('recents')).toBeNull()
  })
})
