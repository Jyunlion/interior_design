import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Need, NeedInput } from '../api/types.ts'
import { emptyLifestyle } from '../lib/intakeLifestyle.ts'
import { needsApi } from '../api/clientLists.ts'
import NeedsPage from './NeedsPage.tsx'

let shares = 0

const listed = (text: string): Need => ({ id: 90, space: '客廳', text, priority: 'want', sourceKey: '', clientNote: '', addedByClient: false, status: 'open', skipReason: '', needsReview: false, createdAt: '' })

function showPage(needs: Need[] = [], caseNotes = '') {
  const added: NeedInput[] = []
  shares = 0
  const list = () => ({ needs, awaiting: true, confirmations: [], shareToken: shares > 0 ? 'tok' : '', sentAt: null, rooms: ['主臥'], caseNotes, intake: { spaces: '', lifestyle: { ...emptyLifestyle, children: 1, pets: ['cat'] } } })
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (init?.method === 'POST' && url.endsWith('/share')) {
        shares += 1
      } else if (init?.method === 'POST') {
        const sent = (JSON.parse(String(init.body)) as { needs: NeedInput[] }).needs
        added.push(...sent)
        needs = [...needs, ...sent.map((need, index) => ({ ...need, id: needs.length + index + 1, clientNote: '', addedByClient: false, status: 'open' as const, skipReason: '', needsReview: false, createdAt: '' }))]
      }
      const body = /\/needs(\/share)?$/.test(url) ? list() : url.endsWith('/cases/7') ? { id: 7, name: '陳宅', clientName: '' } : []
      return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    }),
  )
  render(
    <MemoryRouter initialEntries={['/cases/7/needs']}>
      <Routes>
        <Route path="/cases/:caseId/needs" element={<NeedsPage />} />
      </Routes>
    </MemoryRouter>,
  )
  return added
}

describe('NeedsPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('starts every need as 想要 and keeps the spaces where they were', async () => {
    const added = showPage()
    const form = within(await screen.findByRole('form', { name: '加一項需求' }))
    const spaces = () => within(form.getByRole('group', { name: '空間' })).getAllByRole('button').map((chip) => chip.textContent)
    const before = spaces()
    fireEvent.click(form.getByRole('button', { name: '陽台' }))
    fireEvent.click(form.getByRole('button', { name: '一定要' }))
    fireEvent.change(form.getByLabelText('業主說的需求'), { target: { value: '曬衣桿' } })
    fireEvent.click(form.getByRole('button', { name: '加入清單' }))
    await waitFor(() => expect(form.getByLabelText('業主說的需求')).toHaveValue(''))
    expect(form.getByRole('button', { name: '想要' })).toHaveAttribute('aria-pressed', 'true')
    expect(form.getByRole('button', { name: '陽台' })).toHaveAttribute('aria-pressed', 'true')
    expect(spaces()).toEqual(before)
    fireEvent.change(form.getByLabelText('業主說的需求'), { target: { value: '貓跳台' } })
    fireEvent.click(form.getByRole('button', { name: '加入清單' }))
    await waitFor(() => expect(added.map(({ space, text, priority }) => [space, text, priority])).toEqual([['陽台', '曬衣桿', 'must'], ['陽台', '貓跳台', 'want']]))
  })

  it('chooses no space until the text names one or she taps one, and says where the need went', async () => {
    const added = showPage()
    const form = within(await screen.findByRole('form', { name: '加一項需求' }))
    const type = (value: string) => fireEvent.change(form.getByLabelText('業主說的需求'), { target: { value } })
    const send = () => fireEvent.click(form.getByRole('button', { name: '加入清單' }))
    const chosen = () => within(form.getByRole('group', { name: '空間' })).queryAllByRole('button', { pressed: true }).map((chip) => chip.textContent)
    expect(chosen()).toEqual([])
    type('放得下掃地機器人')
    send()
    expect(form.getByText('請選空間')).toBeInTheDocument()
    expect(added).toEqual([])
    type('玄關要放得下穿鞋椅')
    expect(chosen()).toEqual(['玄關'])
    send()
    expect(await form.findByText('已加入玄關：玄關要放得下穿鞋椅')).toBeInTheDocument()
    fireEvent.click(form.getByRole('button', { name: '主臥' }))
    type('陽台看得到的位置要有梳妝台')
    expect(chosen()).toEqual(['主臥'])
    send()
    await waitFor(() => expect(added.map(({ space }) => space)).toEqual(['玄關', '主臥']))
  })

  it('makes a problem a must while typing, until a level is picked', async () => {
    showPage()
    const form = within(await screen.findByRole('form', { name: '加一項需求' }))
    const type = (value: string) => fireEvent.change(form.getByLabelText('業主說的需求'), { target: { value } })
    type('會漏水')
    expect(form.getByRole('button', { name: '一定要', pressed: true })).toBeInTheDocument()
    type('會')
    expect(form.getByRole('button', { name: '想要', pressed: true })).toBeInTheDocument()
    fireEvent.click(form.getByRole('button', { name: '有預算再做' }))
    type('會漏水')
    expect(form.getByRole('button', { name: '有預算再做', pressed: true })).toBeInTheDocument()
  })

  it('asks about survey answers left out before the list goes out, and adds them on request', async () => {
    const added = showPage([listed('大收納櫃')])
    fireEvent.click(await screen.findByRole('button', { name: '傳給業主確認' }))
    const notice = within(await screen.findByRole('alert'))
    expect(notice.getByText('需求調查裡還有 2 項沒加進清單，業主會看不到：')).toBeInTheDocument()
    expect(notice.getByText('全室：家裡有養貓')).toBeInTheDocument()
    expect(shares).toBe(0)
    fireEvent.click(notice.getByRole('button', { name: '加入再傳' }))
    await waitFor(() => expect(shares).toBe(1))
    expect(added).toHaveLength(2)
    expect(screen.queryByText(/沒加進清單/)).toBeNull()
  })

  it('sends without them when told to, and does not ask about answers the designer unticked', async () => {
    const added = showPage([listed('大收納櫃')])
    fireEvent.click(await screen.findByRole('button', { name: '從需求調查帶入（2 項）' }))
    fireEvent.click(screen.getByRole('checkbox', { name: /家裡有養貓/ }))
    fireEvent.click(screen.getByRole('button', { name: '先不帶入' }))
    fireEvent.click(screen.getByRole('button', { name: '傳給業主確認' }))
    fireEvent.click(await screen.findByRole('button', { name: '不加，照樣傳' }))
    await waitFor(() => expect(shares).toBe(1))
    expect(added).toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: '更多：需求清單' }))
    fireEvent.click(screen.getByRole('menuitem', { name: '從需求調查帶入（2 項）' }))
    fireEvent.click(screen.getByRole('button', { name: '加入 1 項' }))
    await waitFor(() => expect(added).toHaveLength(1))
    fireEvent.click(screen.getByRole('button', { name: '傳給業主確認' }))
    await waitFor(() => expect(shares).toBe(2))
    expect(screen.queryByText(/沒加進清單/)).toBeNull()
  })

  it('brings in who lives there as facts that need no handling', async () => {
    showPage()
    fireEvent.click(await screen.findByRole('button', { name: '從需求調查帶入（2 項）' }))
    fireEvent.click(screen.getByRole('button', { name: '加入 2 項' }))
    const home = within(await screen.findByRole('region', { name: '全室' }))
    expect(home.getAllByText('家裡狀況')).toHaveLength(2)
    expect(home.queryByRole('checkbox')).toBeNull()
    expect(screen.getByText(/家裡狀況 2 項/)).toBeInTheDocument()
    expect(screen.queryByText(/沒處理/)).toBeNull()
    fireEvent.click(home.getByRole('button', { name: /小孩 1 位同住/ }))
    expect(screen.queryByRole('group', { name: /處理狀態/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '修改內容' }))
    expect(home.getByRole('button', { name: '家裡狀況', pressed: true })).toBeInTheDocument()
  })

  it('makes needs of what was written with the new case, after she looked them over, and only once', async () => {
    const added = showPage([], '主臥要更衣室，想要大餐桌、很多收納\n預算 200 萬')
    fireEvent.click(await screen.findByRole('button', { name: '新增案件時寫的，整理成需求（4 項）' }))
    const form = within(screen.getByRole('form', { name: '新增案件時寫的需求' }))
    expect(form.getByRole('checkbox', { name: '加入：預算 200 萬' })).not.toBeChecked()
    expect(form.getByLabelText('空間：主臥要更衣室')).toHaveValue('主臥')
    fireEvent.change(form.getByLabelText('需求：想要大餐桌'), { target: { value: '六人大餐桌' } })
    fireEvent.change(form.getByLabelText('空間：想要大餐桌'), { target: { value: '餐廳' } })
    fireEvent.change(form.getByLabelText('重要程度：想要大餐桌'), { target: { value: 'must' } })
    const send = form.getByRole('button', { name: '加入 3 項' })
    fireEvent.click(send)
    fireEvent.click(send)
    await waitFor(() => expect(screen.queryByRole('form', { name: '新增案件時寫的需求' })).toBeNull())
    expect(added).toEqual([
      { space: '主臥', text: '要更衣室', priority: 'want', sourceKey: 'case:主臥要更衣室' },
      { space: '餐廳', text: '六人大餐桌', priority: 'must', sourceKey: 'case:想要大餐桌' },
      { space: '全室', text: '很多收納', priority: 'want', sourceKey: 'case:很多收納' },
    ])
    expect(screen.queryByRole('button', { name: /^新增案件時寫的/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '更多：需求清單' }))
    expect(screen.getByRole('menuitem', { name: '新增案件時寫的，整理成需求（1 項）' })).toBeInTheDocument()
  })

  it('links a need to what settles it with one tap and keeps the row open for the next', async () => {
    const need = { ...listed('衣服要掛得下'), space: '主臥' }
    const wardrobe = { kind: 'cabinet' as const, id: 3, space: '主臥', name: '衣櫃', facts: ['寬 180 cm'] }
    showPage([need])
    const link = vi.spyOn(needsApi, 'link').mockResolvedValue({ needs: [{ ...need, status: 'planned', landings: [{ ...wardrobe, id: 8, needId: 90, targetId: 3 }] }], awaiting: true, confirmations: [], shareToken: '', sentAt: null, rooms: ['主臥'], intake: { spaces: '', lifestyle: emptyLifestyle }, things: [wardrobe] })
    vi.spyOn(needsApi, 'list').mockResolvedValue({ needs: [need], awaiting: true, confirmations: [], shareToken: '', sentAt: null, rooms: ['主臥'], intake: { spaces: '', lifestyle: emptyLifestyle }, things: [wardrobe] })
    cleanup()
    render(
      <MemoryRouter initialEntries={['/cases/7/needs?item=90']}>
        <Routes>
          <Route path="/cases/:caseId/needs" element={<NeedsPage />} />
        </Routes>
      </MemoryRouter>,
    )
    const landing = within(await screen.findByRole('region', { name: '做在哪裡：主臥：衣服要掛得下' }))
    fireEvent.click(landing.getByRole('button', { name: /主臥 衣櫃/ }))
    await waitFor(() => expect(link).toHaveBeenCalledWith(90, wardrobe))
    expect(await landing.findByRole('button', { name: '不接主臥 衣櫃' })).toBeInTheDocument()
    expect(screen.getByText('做在：主臥 衣櫃')).toBeInTheDocument()
    vi.spyOn(needsApi, 'unlink').mockResolvedValue({ needs: [need], awaiting: true, confirmations: [], shareToken: '', sentAt: null, rooms: ['主臥'], intake: { spaces: '', lifestyle: emptyLifestyle }, things: [wardrobe] })
    fireEvent.click(landing.getByRole('button', { name: '不接主臥 衣櫃' }))
    fireEvent.click(await landing.findByRole('button', { name: '復原「主臥 衣櫃」' }))
    await waitFor(() => expect(link).toHaveBeenLastCalledWith(90, { kind: 'cabinet', id: 3, space: '主臥', name: '衣櫃' }))
    expect(await landing.findByRole('button', { name: '不接主臥 衣櫃' })).toBeInTheDocument()
    vi.restoreAllMocks()
  })
})
