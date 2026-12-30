import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Door } from '../api/types.ts'
import UnsavedEdits from '../components/UnsavedEdits.tsx'
import { blankDoor } from '../lib/doors.ts'
import DoorsPage from './DoorsPage.tsx'

const master: Door = { ...blankDoor('主臥'), id: 1, widthCm: 90, heightCm: 210, swing: '往內推，鉸鏈在左', finish: '木紋美耐板', lock: '水平鎖', stopper: '地上門止', clientNote: '', addedByClient: false, needsReview: false, createdAt: '' }
const doorways = [{ space: '主臥', widthCm: 90, heightCm: 210, count: 1 }, { space: '主浴', widthCm: 75, heightCm: 210, count: 1 }, { space: '玄關', widthCm: 105, heightCm: 230, count: 1 }]
const list = { doors: [master], doorways, awaiting: true, confirmations: [], shareToken: '', sentAt: null, rooms: ['主臥', '主浴', '玄關'] }

function showPage(shown: object = list) {
  const sent: { url: string; body: unknown }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (init?.method === 'POST' || init?.method === 'PUT') {
        sent.push({ url, body: JSON.parse(String(init.body)) })
      }
      const body = url.includes('/doors') ? shown : url.endsWith('/cases/7') ? { id: 7, name: '陳宅', clientName: '' } : []
      return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    }),
  )
  render(
    <MemoryRouter initialEntries={['/cases/7/doors']}>
      <UnsavedEdits page>
        <Routes>
          <Route path="/cases/:caseId/doors" element={<DoorsPage />} />
        </Routes>
      </UnsavedEdits>
    </MemoryRouter>,
  )
  return sent
}

const room = (name: string) => screen.findByRole('region', { name })

describe('DoorsPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('takes the kind from the room and the doorway from the measurements, so a door needs only its swing and making', async () => {
    const sent = showPage()
    fireEvent.click(await screen.findByRole('button', { name: '＋ 加一樘門' }))
    const composer = screen.getByRole('region', { name: '加室內門' })
    const press = (name: string) => fireEvent.click(within(composer).getByRole('button', { name }))
    press('主浴')
    expect(within(composer).getByRole('button', { name: '浴室門' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(composer).getByLabelText('門洞寬（cm）')).toHaveValue('75')
    expect(within(composer).getByRole('button', { name: '75 × 210' })).toHaveAttribute('aria-pressed', 'true')
    press('往外拉，鉸鏈在右')
    press('塑鋼')
    press('浴廁鎖')
    press('加入清單')
    await waitFor(() => expect(within(composer).getByText('已加入：主浴：浴室門 1 樘')).toBeInTheDocument())
    expect(sent[0].body).toEqual({ doors: [{ space: '主浴', kind: '浴室門', place: '', quantity: 1, widthCm: 75, heightCm: 210, opening: '單開', swing: '往外拉，鉸鏈在右', finish: '塑鋼', lock: '浴廁鎖', stopper: '', note: '' }] })
  })

  it('switches a sliding door to left and right, and will not add the same door twice', async () => {
    const sent = showPage()
    fireEvent.click(await screen.findByRole('button', { name: '＋ 加一樘門' }))
    const composer = screen.getByRole('region', { name: '加室內門' })
    const press = (name: string) => fireEvent.click(within(composer).getByRole('button', { name }))
    press('主臥')
    press('往內推，鉸鏈在左')
    press('加入清單')
    expect(within(composer).getByRole('alert')).toHaveTextContent('這個空間已經有一樣的門')
    press('穀倉門')
    expect(within(composer).queryByRole('button', { name: '往內推，鉸鏈在左' })).toBeNull()
    press('往左開')
    press('加入清單')
    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0].body).toMatchObject({ doors: [{ space: '主臥', kind: '穀倉門', opening: '推拉', swing: '往左開' }] })
  })

  it('keeps the next room picked while the last door is still being saved', async () => {
    showPage({ ...list, doors: [] })
    const composer = await screen.findByRole('region', { name: '加室內門' })
    const press = (name: string) => fireEvent.click(within(composer).getByRole('button', { name }))
    press('主臥')
    press('加入清單')
    press('主浴')
    await waitFor(() => expect(within(composer).getByText('已加入：主臥：房間門 1 樘')).toBeInTheDocument())
    expect(within(composer).getByRole('button', { name: '主浴' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(composer).getByRole('button', { name: '浴室門' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(composer).getByLabelText('門洞寬（cm）')).toHaveValue('75')
  })

  it('brings in every measured interior door that is not listed yet with one tap', async () => {
    const sent = showPage()
    fireEvent.click(await screen.findByRole('button', { name: '帶入丈量的門（1 項）' }))
    fireEvent.click(screen.getByRole('button', { name: '加入 1 項' }))
    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0].body).toMatchObject({ doors: [{ space: '主浴', kind: '浴室門', widthCm: 75, heightCm: 210, swing: '' }] })
  })

  it('lists size, swing and making per room, and points out what is open or differs from the measurements', async () => {
    showPage({ ...list, doorways: [{ space: '主臥', widthCm: 88, heightCm: 210, count: 1 }], doors: [master, { ...master, id: 2, space: '次臥', swing: '', lock: '' }] })
    expect(await room('主臥')).toHaveTextContent(/房間門\s*寬 90 × 高 210 cm單開，往內推，鉸鏈在左/)
    expect(within(await room('主臥')).getByRole('link', { name: '丈量的門洞是 88 × 210 cm，和這裡寫的 90 × 210 不一樣' })).toHaveAttribute('href', '/cases/7/measurements')
    fireEvent.click(screen.getByRole('button', { name: /1 項開向未定/ }))
    expect(within(await room('次臥')).getByRole('button', { name: /^房間門 *寬/ })).toHaveAttribute('aria-expanded', 'true')
  })

  it('opens what the client wished for as a usual door with the measured doorway to correct', async () => {
    const wish = { ...master, ...blankDoor('主浴', '業主想加'), id: 2, opening: '', place: '想要拉門', addedByClient: true, needsReview: true }
    const sent = showPage({ ...list, doors: [master, wish] })
    fireEvent.click(within(await room('主浴')).getByRole('button', { name: /想要拉門.*點開填門種和開法/ }))
    const panel = (await room('主浴')).querySelector<HTMLElement>('#item-2')!
    fireEvent.click(within(panel).getByRole('button', { name: '推拉門' }))
    fireEvent.click(within(panel).getByRole('button', { name: '往右開' }))
    fireEvent.click(within(panel).getByRole('button', { name: '儲存' }))
    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0]).toMatchObject({ url: '/api/doors/2', body: { space: '主浴', kind: '推拉門', widthCm: 75, heightCm: 210, opening: '推拉', swing: '往右開', place: '想要拉門' } })
  })

  describe('the bottom 完成', () => {
    const finish = () => fireEvent.click(screen.getByRole('button', { name: '完成' }))
    const openMaster = async () => {
      fireEvent.click(within(await room('主臥')).getByRole('button', { name: /^房間門 *寬/ }))
      return within((await room('主臥')).querySelector<HTMLElement>('#item-1')!)
    }
    const leaving = () => {
      const event = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(event)
      return event.defaultPrevented
    }

    it('saves the door being edited, closes it with the form for adding, and leaves nothing to lose', async () => {
      const sent = showPage()
      fireEvent.click(await screen.findByRole('button', { name: '＋ 加一樘門' }))
      const door = await openMaster()
      fireEvent.click(door.getByRole('button', { name: '塑鋼' }))
      fireEvent.click(door.getByRole('button', { name: '浴廁鎖' }))
      expect(leaving()).toBe(true)
      finish()
      expect(await screen.findByRole('button', { name: '＋ 加一樘門' })).toBeInTheDocument()
      expect(sent).toMatchObject([{ url: '/api/doors/1', body: { finish: '塑鋼', lock: '浴廁鎖' } }])
      expect(door.queryByRole('button', { name: '儲存' })).toBeNull()
      expect(door.getByRole('status')).toHaveTextContent('✓ 已儲存「主臥：房間門」')
      expect(leaving()).toBe(false)
    })

    it('replaces adding while a door is open, and only closes it when nothing changed', async () => {
      const sent = showPage()
      await openMaster()
      expect(screen.queryByRole('button', { name: '＋ 加一樘門' })).toBeNull()
      finish()
      expect(await screen.findByRole('button', { name: '＋ 加一樘門' })).toBeInTheDocument()
      expect(sent).toEqual([])
    })

    it('says what is missing and stays there', async () => {
      const sent = showPage()
      const door = await openMaster()
      fireEvent.click(door.getByRole('button', { name: '其他門種' }))
      finish()
      expect(await door.findByRole('alert')).toHaveTextContent('請選門種，或寫下門種名稱')
      expect(door.getByText('還沒存')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: '完成' })).toBeInTheDocument()
      expect(sent).toEqual([])
    })

    it('goes to a size it cannot read', async () => {
      const sent = showPage()
      const door = await openMaster()
      fireEvent.change(door.getByLabelText('門洞寬（cm）'), { target: { value: '9000' } })
      finish()
      await waitFor(() => expect(door.getByLabelText('門洞寬（cm）')).toHaveFocus())
      expect(sent).toEqual([])
    })

    it('saves what the client wished for too, which has nothing to go back to', async () => {
      const wish = { ...master, ...blankDoor('主浴', '業主想加'), id: 2, opening: '', place: '想要拉門', addedByClient: true, needsReview: true }
      const sent = showPage({ ...list, doors: [master, wish] })
      fireEvent.click(within(await room('主浴')).getByRole('button', { name: /想要拉門/ }))
      const panel = within((await room('主浴')).querySelector<HTMLElement>('#item-2')!)
      fireEvent.click(panel.getByRole('button', { name: '推拉門' }))
      finish()
      await waitFor(() => expect(sent).toHaveLength(1))
      expect(await panel.findByRole('status')).toHaveTextContent('✓ 已儲存')
      expect(panel.queryByRole('button', { name: /復原/ })).toBeNull()
    })
  })

  it('opens a door at the very field that is still open', async () => {
    showPage({ ...list, doors: [master, { ...master, id: 2, space: '次臥', finish: '' }] })
    fireEvent.click(await screen.findByRole('button', { name: /1 項材質未定/ }))
    const field = within(await room('次臥')).getByRole('group', { name: '常用材質' }).parentElement
    expect(field).toHaveFocus()
  })
})
