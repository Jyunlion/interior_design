import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Cabinet } from '../api/types.ts'
import CabinetsPage from './CabinetsPage.tsx'

const shoes: Cabinet = { id: 1, space: '玄關', name: '鞋櫃', kind: '系統櫃', form: '高櫃', widthCm: 120, depthCm: 40, heightCm: null, toCeiling: true, door: '', board: '', hardware: '', interior: '', note: '', clientNote: '', addedByClient: false, needsReview: false, createdAt: '' }
const carpenter = { id: 3, trade: '木作', crewName: '阿木', startsOn: '2026-12-28', endsOn: '2026-12-30', contentChange: { cabinets: { before: [], after: [{ ...shoes, kind: '木作' }] } } }
const list = { cabinets: [shoes], awaiting: true, confirmations: [], shareToken: '', sentAt: null, rooms: [] }

function showPage(shown: object = list, clientItems: object[] = [], schedule: object[] = []) {
  const sent: { url: string; body: unknown }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (init?.method === 'POST' || init?.method === 'PUT') {
        sent.push({ url, body: JSON.parse(String(init.body)) })
      }
      const body = url.endsWith('/sources') ? pastCases : url.includes('/cabinets') ? shown : url.endsWith('/client-items') ? { items: clientItems } : url.endsWith('/cases/7') ? { id: 7, name: '陳宅', clientName: '' } : url.endsWith('/schedule') ? schedule : []
      return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    }),
  )
  render(
    <MemoryRouter initialEntries={['/cases/7/cabinets']}>
      <Routes>
        <Route path="/cases/:caseId/cabinets" element={<CabinetsPage />} />
      </Routes>
    </MemoryRouter>,
  )
  return sent
}

let pastCases = [{ caseId: 3, name: '林宅', count: 2 }]

describe('CabinetsPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('does not offer past cases when there is none', async () => {
    pastCases = []
    showPage({ ...list, cabinets: [] })
    expect(await screen.findByText('哪一間？')).toBeVisible()
    await act(async () => undefined)
    expect(screen.queryByRole('button', { name: '從過去案件帶入' })).toBeNull()
    pastCases = [{ caseId: 3, name: '林宅', count: 2 }]
  })

  it('adds a cabinet, guessing its form from the height, and keeps the finish for the next one', async () => {
    const sent = showPage()
    fireEvent.click(await screen.findByRole('button', { name: '＋ 加櫃子' }))
    const composer = screen.getByRole('region', { name: '加櫃子' })
    const field = (name: string | RegExp) => within(composer).getByLabelText(name)
    fireEvent.click(within(composer).getByRole('button', { name: '客廳' }))
    fireEvent.change(field('櫃子名稱'), { target: { value: '電視櫃' } })
    fireEvent.change(field('寬（cm）'), { target: { value: '240' } })
    fireEvent.change(field('深（cm）'), { target: { value: '40' } })
    fireEvent.change(field('高（cm）'), { target: { value: '45' } })
    expect(within(composer).getByRole('button', { name: '矮櫃' })).toHaveAttribute('aria-pressed', 'true')
    expect(field('做到天花板（到頂）')).not.toBeChecked()
    fireEvent.change(field('門板或面材'), { target: { value: '木紋' } })
    fireEvent.click(within(composer).getByRole('button', { name: '抽屜' }))
    fireEvent.click(within(composer).getByRole('button', { name: '加入清單' }))
    await waitFor(() => expect(within(composer).getByText('已加入：客廳：電視櫃')).toBeInTheDocument())
    expect(sent).toEqual([{ url: '/api/cases/7/cabinets', body: { cabinets: [{ space: '客廳', name: '電視櫃', kind: '系統櫃', form: '矮櫃', widthCm: 240, depthCm: 40, heightCm: 45, toCeiling: false, door: '木紋', board: '', hardware: '抽屜', interior: '', note: '', holds: 'other' }] } }])
    expect(field('櫃子名稱')).toHaveValue('')
    expect(field('寬（cm）')).toHaveValue('')
    expect([field('深（cm）'), field('高（cm）')].map((input) => (input as HTMLInputElement).value)).toEqual(['', ''])
    expect(field('門板或面材')).toHaveValue('木紋')
  })

  it('follows the name for what a cabinet holds until she picks, and says what fits', async () => {
    showPage()
    fireEvent.click(await screen.findByRole('button', { name: '＋ 加櫃子' }))
    const composer = within(screen.getByRole('region', { name: '加櫃子' }))
    const pressed = (name: string) => composer.getByRole('button', { name }).getAttribute('aria-pressed')
    fireEvent.click(composer.getByRole('button', { name: '主臥' }))
    fireEvent.change(composer.getByLabelText('櫃子名稱'), { target: { value: '衣櫃' } })
    fireEvent.change(composer.getByLabelText('寬（cm）'), { target: { value: '120' } })
    fireEvent.change(composer.getByLabelText('深（cm）'), { target: { value: '60' } })
    expect(pressed('衣服掛一半')).toBe('true')
    expect(composer.getByText(/^放得下約 25 件吊掛的衣服、70 件摺好的衣服/)).toBeInTheDocument()
    fireEvent.click(composer.getByRole('button', { name: '衣服全掛' }))
    fireEvent.change(composer.getByLabelText('櫃子名稱'), { target: { value: '衣櫃 鞋' } })
    expect([pressed('衣服全掛'), pressed('鞋子')]).toEqual(['true', 'false'])
  })

  it('states what every cabinet shares once, and what differs in the row', async () => {
    const plain = { ...shoes, door: '霧面白', board: '塑合板' }
    showPage({ ...list, cabinets: [plain, { ...plain, id: 2, space: '主臥', name: '衣櫃' }, { ...plain, id: 3, space: '主臥', name: '床頭櫃', door: '橡木皮', widthCm: null, note: '留插座孔' }] })
    expect(await screen.findByRole('region', { name: '共用規格' })).toHaveTextContent('門板 霧面白板材 塑合板')
    expect(screen.getByRole('region', { name: '主臥' })).toHaveTextContent('主臥2 座')
    expect(screen.getByRole('button', { name: /^衣櫃/ })).toHaveTextContent(/高到頂$/)
    expect(screen.getByRole('button', { name: /^床頭櫃/ })).toHaveTextContent('門板：橡木皮・備註：留插座孔')
    fireEvent.click(screen.getByRole('button', { name: /1 座尺寸未定/ }))
    expect(screen.getByRole('button', { name: /^床頭櫃/ })).toHaveAttribute('aria-expanded', 'true')
  })

  it('keeps the client link and past cases under 更多 once confirmed', async () => {
    showPage({ ...list, awaiting: false, shareToken: 'tok', confirmations: [{ version: 2, lines: [shoes], confirmedAt: '2026-12-21T03:00:00Z', confirmedBy: '王太太' }] })
    expect(await screen.findByRole('region', { name: '確認狀態' })).toHaveTextContent('業主已確認第 2 版，王太太')
    expect(screen.queryByRole('button', { name: '開啟業主連結' })).toBeNull()
    fireEvent.click(await screen.findByRole('button', { name: '更多：櫃體表' }))
    expect(screen.getAllByRole('menuitem').map(({ textContent }) => textContent)).toEqual(expect.arrayContaining(['開啟業主連結', '從過去案件帶入']))
    fireEvent.click(screen.getByRole('button', { name: '＋ 加櫃子' }))
    expect(screen.getByRole('region', { name: '加櫃子' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '完成' }))
    expect(screen.queryByRole('region', { name: '加櫃子' })).toBeNull()
  })

  it('says what the client asked to change, and that the new version needs a new confirmation', async () => {
    const confirmed = { version: 1, lines: [shoes], confirmedAt: '2026-12-21T03:00:00Z', confirmedBy: '王太太' }
    const wish = { ...shoes, id: 2, space: '全室', name: '行李櫃', addedByClient: true }
    const ask = { message: '整體再淺一點', lines: [{ ...shoes, clientNote: '太寬，門會打到' }, wish], lineIds: [1, 2], askedAt: '2026-12-22T03:00:00Z', askedBy: '王太太', answered: false }
    showPage({ ...list, shareToken: 'tok', sentAt: '2026-12-21T01:00:00Z', confirmations: [confirmed], ask })
    const status = await screen.findByRole('region', { name: '確認狀態' })
    expect(within(status).getByText('業主請你修改')).toBeInTheDocument()
    const notice = within(status).getByRole('region', { name: '業主請你修改' })
    expect(notice).toHaveTextContent('整體再淺一點')
    expect(within(notice).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['玄關：鞋櫃：太寬，門會打到', '想加「全室：行李櫃」'])
    expect(screen.queryByText('業主已確認')).toBeNull()
    expect(screen.getByRole('button', { name: '再傳給業主確認' })).toBeInTheDocument()
  })

  it('offers to tell the makers only once the client has confirmed', async () => {
    const confirmed = { version: 1, lines: [shoes], confirmedAt: '2026-12-21T03:00:00Z', confirmedBy: '王太太' }
    const crews = [carpenter, { ...carpenter, id: 4, trade: '廚具', crewName: '阿廚' }]
    const told = { name: /告訴/ }
    showPage({ ...list, shareToken: 'tok', sentAt: '2026-12-21T01:00:00Z', confirmations: [confirmed] }, [], crews)
    expect(await screen.findByText('木作 阿木、廚具 阿廚還沒看過修改，等業主確認再告訴他們')).toBeInTheDocument()
    expect(screen.queryByRole('button', told)).toBeNull()
    cleanup()
    showPage({ ...list, awaiting: false, shareToken: 'tok', sentAt: '2026-12-21T01:00:00Z', confirmations: [confirmed] }, [], crews)
    expect(await screen.findAllByRole('button', told)).toHaveLength(2)
  })

  it('asks about millimetres before adding, fixes them in one tap and lets an odd size through', async () => {
    const sent = showPage()
    fireEvent.click(await screen.findByRole('button', { name: '＋ 加櫃子' }))
    const composer = screen.getByRole('region', { name: '加櫃子' })
    const field = (name: string) => within(composer).getByLabelText(name)
    const add = () => fireEvent.click(within(composer).getByRole('button', { name: '加入清單' }))
    fireEvent.click(within(composer).getByRole('button', { name: '主臥' }))
    fireEvent.change(field('櫃子名稱'), { target: { value: '衣櫃' } })
    fireEvent.change(field('寬（cm）'), { target: { value: '1800' } })
    fireEvent.change(field('深（cm）'), { target: { value: '600' } })
    fireEvent.change(field('高（cm）'), { target: { value: '2400' } })
    add()
    expect(sent).toEqual([])
    expect(within(composer).getByText('寬寫 1800：是不是 180 公分？')).toBeInTheDocument()
    fireEvent.click(within(composer).getByRole('button', { name: '沒錯，就是 1800 公分' }))
    fireEvent.click(within(composer).getByRole('button', { name: '改成 60 公分' }))
    expect(within(composer).queryByRole('button', { name: '沒錯，就是 2400 公分' })).toBeNull()
    fireEvent.click(within(composer).getByRole('button', { name: '改成 240 公分' }))
    expect(field('高（cm）')).toHaveValue('240')
    add()
    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0].body).toMatchObject({ cabinets: [{ name: '衣櫃', widthCm: 1800, depthCm: 60, heightCm: 240, toCeiling: false }] })
  })

  it('does not ask again about a size that was saved on purpose', async () => {
    const sent = showPage({ ...list, cabinets: [{ ...shoes, widthCm: 700 }] })
    fireEvent.click(await screen.findByRole('button', { name: /鞋櫃/ }))
    fireEvent.change(screen.getByLabelText('備註（選填）業主、師傅看得到'), { target: { value: '轉角' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    await waitFor(() => expect(sent).toHaveLength(1))
  })

  it('shows the appliance sizes the client filled', async () => {
    const size = { plan: 'keep', brandModel: '', widthMm: 685, depthMm: 700, heightMm: 1800, voltage: '110', photoIds: [], gaps: [], revision: 1, by: 'client', at: null, used: null, changed: false }
    showPage(list, [{ id: 3, name: '冰箱', needsSize: true, size }])
    expect(await screen.findByRole('region', { name: '家電家具尺寸' })).toHaveTextContent('冰箱 68.5×70×180 cm・110V')
  })

  it('refuses a second cabinet with the same name in a space', async () => {
    const sent = showPage()
    fireEvent.click(await screen.findByRole('button', { name: '＋ 加櫃子' }))
    const composer = screen.getByRole('region', { name: '加櫃子' })
    fireEvent.click(within(composer).getByRole('button', { name: '玄關' }))
    fireEvent.change(within(composer).getByLabelText('櫃子名稱'), { target: { value: '鞋櫃' } })
    fireEvent.click(within(composer).getByRole('button', { name: '加入清單' }))
    expect(within(composer).getByText(/這個空間已經有同名的櫃子/)).toBeInTheDocument()
    expect(sent).toEqual([])
  })

  it('turns a client wish into a cabinet with a kind before saving', async () => {
    const wish = { ...shoes, id: 2, space: '全室', name: '行李櫃', kind: '業主想加', form: '', widthCm: null, depthCm: null, toCeiling: false, addedByClient: true, needsReview: true }
    const sent = showPage({ ...list, cabinets: [wish] })
    fireEvent.click(await screen.findByRole('button', { name: /業主想加的，點開填做法和尺寸/ }))
    fireEvent.click(screen.getByRole('button', { name: '木作' }))
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0]).toMatchObject({ url: '/api/cabinets/2', body: { name: '行李櫃', kind: '木作', form: '高櫃', toCeiling: true } })
  })
})
