import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SurfaceChoice, SurfaceFinish, SurfaceFinishInput, SurfaceSchedule } from '../api/types.ts'
import SurfacesPage from './SurfacesPage.tsx'

const living = { name: '客廳', lengthCm: 500, widthCm: 400, heightCm: 280, note: '', openings: [{ kind: 'door' as const, widthCm: 90, heightCm: 210, count: 1 }] }
const bedroom = { name: '主臥', lengthCm: 400, widthCm: 300, heightCm: 0, note: '', openings: [] }
const wood: SurfaceChoice = { id: 1, location: '全室', item: '木地板', spec: '橡木', trade: '木作', options: 1, status: 'confirmed' }
const tv: SurfaceChoice = { id: 2, location: '客廳', item: '電視牆', spec: '', trade: '', options: 3, status: 'waiting' }
const bathTile: SurfaceChoice = { id: 3, location: '主浴', item: '壁磚', spec: '白磚', trade: '泥作', options: 1, status: 'waiting' }
const blank: SurfaceFinishInput = { part: '', widthCm: 0, heightCm: 0, selectionId: 0, material: '', wastePercent: 0, skipped: false }
const finish = (id: number, space: string, surface: SurfaceFinish['surface'], change: Partial<SurfaceFinish>): SurfaceFinish => ({ ...blank, id, space, surface, ...change })
const measured: SurfaceSchedule = { rooms: [living, bedroom], choices: [wood, tv, bathTile], finishes: [] }

function showPage(shown: SurfaceSchedule, query = '') {
  const sent: unknown[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (init?.method === 'PUT') {
        sent.push(JSON.parse(String(init.body)))
      }
      const body = url.endsWith('/surfaces') ? shown : url.endsWith('/cases/7') ? { id: 7, name: '陳宅', clientName: '' } : []
      return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    }),
  )
  render(
    <MemoryRouter initialEntries={[`/cases/7/surfaces${query}`]}>
      <Routes>
        <Route path="/cases/:caseId/surfaces" element={<SurfacesPage />} />
      </Routes>
    </MemoryRouter>,
  )
  return sent
}

const roomOf = (name: string) => screen.getByRole('heading', { name }).closest('details') as HTMLElement

describe('SurfacesPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('sends a case without measurements to the measuring page', async () => {
    showPage({ rooms: [], choices: [], finishes: [] })
    expect(await screen.findByRole('link', { name: '去量尺寸' })).toHaveAttribute('href', '/cases/7/measurements')
  })

  it('says per room what is not measured, not chosen and not confirmed', async () => {
    showPage({ ...measured, finishes: [finish(1, '客廳', 'floor', { selectionId: 1, wastePercent: 10 }), finish(2, '客廳', 'wall', { material: '得利 A123' }), finish(3, '客廳', 'wall', { part: '主牆', widthCm: 300, heightCm: 280, selectionId: 2 })] })
    expect(await screen.findByText('2 個空間・沒量 1・沒選 6・業主還沒確認 1')).toBeInTheDocument()
    expect(roomOf('客廳')).toHaveTextContent('沒選 2・業主還沒確認 1')
    expect(within(roomOf('客廳')).getByRole('button', { name: /^地板/ })).toHaveTextContent('地板 全室 木地板 橡木 業主已選定6.0 坪（20.0 m²），加損耗 10% 是 6.7 坪')
    expect(within(roomOf('客廳')).getByRole('button', { name: /^牆面/ })).toHaveTextContent('主牆 客廳 電視牆 3 款讓業主選 業主還沒確認2.5 坪（8.4 m²）')
    expect(within(roomOf('主臥')).getByRole('button', { name: /^牆面/ })).toHaveTextContent('沒填天花高')
  })

  it('shows ceiling, wall and floor of a room at a glance, and leaves the undecided ones empty', async () => {
    showPage({ rooms: [living, bedroom], choices: [{ ...wood, photoId: 31 }, tv], finishes: [finish(1, '客廳', 'floor', { selectionId: 1 }), finish(2, '客廳', 'wall', { material: '百合白乳膠漆' }), finish(3, '客廳', 'ceiling', { selectionId: 2 })] })
    await screen.findByRole('heading', { name: '客廳' })
    const [ceiling, wall, floor] = roomOf('客廳').querySelector('.surface-section')!.children
    expect(ceiling).toHaveClass('surface-swatch--open')
    expect(wall).toHaveStyle({ background: '#f6f4ef' })
    expect(floor).toHaveAttribute('src', expect.stringContaining('/photos/31'))
    expect(roomOf('主臥').querySelectorAll('.surface-section > .surface-swatch--open')).toHaveLength(3)
  })

  it('saves a wall with a feature wall, waste and the same paint in another room', async () => {
    const sent = showPage(measured)
    await screen.findByRole('heading', { name: '客廳' })
    fireEvent.click(within(roomOf('客廳')).getByRole('button', { name: /^牆面/ }))
    const form = screen.getByRole('form', { name: '客廳牆面' })
    const inForm = within(form)
    expect(inForm.queryByRole('button', { name: /木地板|壁磚/ })).toBeNull()
    fireEvent.click(inForm.getByRole('button', { name: '自己寫' }))
    fireEvent.change(inForm.getByLabelText('材料或色號只有你'), { target: { value: ' 得利 A123 ' } })
    fireEvent.click(inForm.getByRole('button', { name: '10%' }))
    fireEvent.click(inForm.getByRole('button', { name: '主臥' }))
    fireEvent.click(inForm.getByRole('button', { name: /分出一塊/ }))
    fireEvent.click(inForm.getByRole('button', { name: '儲存' }))
    expect(inForm.getByRole('alert')).toHaveTextContent('分出來的那一塊要寫名稱，例如主牆')
    expect(sent).toEqual([])
    const part = within(inForm.getByRole('group', { name: '分出來的一塊' }))
    fireEvent.change(part.getByLabelText('哪一塊'), { target: { value: '主牆' } })
    const named = within(inForm.getByRole('group', { name: '主牆' }))
    fireEvent.change(named.getByLabelText('寬 cm'), { target: { value: '300' } })
    fireEvent.change(named.getByLabelText('高 cm'), { target: { value: '280' } })
    fireEvent.click(named.getByRole('button', { name: /電視牆/ }))
    expect(form).toHaveTextContent('扣掉分出去的 2.5 坪，剩 12.1 坪')
    expect(form).toHaveTextContent('加損耗 10%，共 13.3 坪')
    fireEvent.click(inForm.getByRole('button', { name: '儲存' }))
    await waitFor(() => expect(screen.queryByRole('form')).toBeNull())
    const paint = { ...blank, material: '得利 A123', wastePercent: 10 }
    expect(sent).toEqual([
      {
        surfaces: [
          { space: '客廳', surface: 'wall', finishes: [paint, { ...blank, part: '主牆', widthCm: 300, heightCm: 280, selectionId: 2 }] },
          { space: '主臥', surface: 'wall', finishes: [paint] },
        ],
      },
    ])
  })

  it('keeps what she typed when the row is tapped shut or another one is opened, and brings back a part removed by mistake', async () => {
    showPage(measured)
    await screen.findByRole('heading', { name: '客廳' })
    const livingRoom = within(roomOf('客廳'))
    fireEvent.click(livingRoom.getByRole('button', { name: /^牆面/ }))
    const wall = within(screen.getByRole('form', { name: '客廳牆面' }))
    fireEvent.click(wall.getByRole('button', { name: /分出一塊/ }))
    fireEvent.change(wall.getByLabelText('哪一塊'), { target: { value: '主牆' } })
    fireEvent.click(livingRoom.getByRole('button', { name: /^牆面/ }))
    expect(await livingRoom.findByText('還沒存')).toBeInTheDocument()
    fireEvent.click(livingRoom.getByRole('button', { name: /^地板/ }))
    expect(screen.getByRole('form', { name: '客廳地板' })).toBeInTheDocument()
    expect(wall.getByLabelText('哪一塊')).toHaveValue('主牆')
    fireEvent.click(wall.getByRole('button', { name: '不分出這一塊' }))
    expect(wall.queryByLabelText('哪一塊')).toBeNull()
    fireEvent.click(wall.getByRole('button', { name: /復原/ }))
    expect(wall.getByLabelText('哪一塊')).toHaveValue('主牆')
  })

  it('stays open when she goes on typing while it is being saved', async () => {
    const sent = showPage(measured)
    await screen.findByRole('heading', { name: '客廳' })
    fireEvent.click(within(roomOf('客廳')).getByRole('button', { name: /^牆面/ }))
    const wall = within(screen.getByRole('form', { name: '客廳牆面' }))
    fireEvent.click(wall.getByRole('button', { name: '自己寫' }))
    const material = wall.getByLabelText('材料或色號只有你')
    fireEvent.change(material, { target: { value: '得利' } })
    fireEvent.click(wall.getByRole('button', { name: '儲存' }))
    fireEvent.change(material, { target: { value: '得利 A123' } })
    await waitFor(() => expect(wall.getByRole('button', { name: '儲存' })).toBeEnabled())
    expect(wall.getByLabelText('材料或色號只有你')).toHaveValue('得利 A123')
    fireEvent.click(wall.getByRole('button', { name: '儲存' }))
    await waitFor(() => expect(screen.queryByRole('form')).toBeNull())
    expect(sent).toHaveLength(2)
  })

  it('marks a material only she can see and leads to the selections, but not while that row is open', async () => {
    showPage({ rooms: [living], choices: [wood], finishes: [finish(1, '客廳', 'floor', { selectionId: 1 }), finish(2, '客廳', 'wall', { material: '得利 A123' })] })
    const wall = await screen.findByRole('button', { name: /^牆面/ })
    expect(wall).toHaveTextContent('只有你')
    expect(screen.getByRole('button', { name: /^地板/ })).not.toHaveTextContent('只有你')
    expect(screen.getByRole('link', { name: '加到選材給師傅看' })).toBeVisible()
    fireEvent.click(wall)
    expect(screen.queryByRole('link', { name: '加到選材給師傅看' })).toBeNull()
  })

  it('states a shared material once and opens the next surface without one', async () => {
    const floors = ['客廳', '主臥'].map((space, index) => finish(index + 1, space, 'floor', { selectionId: 1 }))
    showPage({ rooms: [living, bedroom], choices: [wood], finishes: floors })
    expect(await screen.findByRole('region', { name: '共用面材' })).toHaveTextContent('地板 全室 木地板 橡木')
    fireEvent.click(await screen.findByRole('button', { name: '選下一面：客廳 牆面' }))
    expect(roomOf('客廳')).toHaveAttribute('open')
    expect(screen.getByRole('form', { name: '客廳牆面' })).toBeInTheDocument()
  })

  it('previews what it read from the selections and leaves out the unticked', async () => {
    const sent = showPage(measured)
    fireEvent.click(await screen.findByRole('button', { name: '從選材對上（2 項）' }))
    const preview = within(screen.getByRole('region', { name: '從選材對上' }))
    fireEvent.click(within(preview.getByRole('group', { name: '主臥' })).getByRole('checkbox'))
    fireEvent.click(preview.getByRole('button', { name: '加入 1 項' }))
    await waitFor(() => expect(sent).toEqual([{ surfaces: [{ space: '客廳', surface: 'floor', finishes: [{ ...blank, selectionId: 1 }] }] }]))
  })

  it('opens the room a search result points at, even one no longer measured', async () => {
    showPage({ ...measured, finishes: [finish(9, '書房', 'floor', { material: '超耐磨' })] }, '?item=9')
    await screen.findByRole('heading', { name: '書房' })
    expect(roomOf('書房')).toHaveAttribute('open')
    expect(roomOf('客廳')).not.toHaveAttribute('open')
    expect(roomOf('書房')).toHaveTextContent('丈量裡沒有這個空間')
  })
})
