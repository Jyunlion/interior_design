import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CaseSpaces } from '../api/types.ts'
import { cabinetOf, caseSpacesOf, needOf, outletOf, room, spaceOf } from '../test/spaces.ts'
import SpacesPage from './SpacesPage.tsx'

const at = (name: string) => `/cases/7/spaces/${encodeURIComponent(name)}`

const living = spaceOf('客廳', { rooms: [room('客廳')] })
const master = spaceOf('主臥', {
  names: ['主臥', '主臥室'],
  rooms: [room('主臥')],
  needs: [needOf(51, '化妝桌')],
  cabinets: [cabinetOf(21, '衣櫃', 240)],
  outlets: [outletOf(32, '冷氣', null)],
  quoteLines: [{ trade: '木作', name: '床頭板', unit: '式', quantityMilli: 1000, unitPrice: 30000, brandModel: '', amount: 30000 }],
  subtotal: 30000,
})
const unplaced = spaceOf('未分空間', { kind: 'unplaced', punches: [{ id: 61, caseId: 7, location: '', description: '電箱沒標示', trade: '', photoIds: [], status: 'open', createdAt: '', fixedAt: null }] })
const found = caseSpacesOf([living, master, unplaced], { quote: { id: 12, version: 2, status: 'confirmed', changes: 1 } })

function Address() {
  const { pathname, search } = useLocation()
  return <output>{pathname + search}</output>
}

function open(path: string, served: CaseSpaces | (() => CaseSpaces) = found) {
  const sent: unknown[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((_: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'POST') {
        sent.push(JSON.parse(String(init.body)))
      }
      return Promise.resolve(new Response(JSON.stringify(typeof served === 'function' ? served() : served), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    }),
  )
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/cases/:caseId/spaces/:space?" element={<SpacesPage />} />
        <Route path="*" element={null} />
      </Routes>
      <Address />
    </MemoryRouter>,
  )
  return sent
}

const address = () => screen.getByText(/^\/cases/).textContent

afterEach(() => vi.unstubAllGlobals())

describe('SpacesPage', () => {
  it('lists every space with its size, how much is settled and what is missing', async () => {
    open('/cases/7/spaces')
    expect(await screen.findByRole('link', { name: /^主臥/ })).toHaveTextContent('主臥4.2 坪・高 270 cm定了 1／3還差 冷氣高度、1 項需求')
    expect(screen.getByRole('link', { name: /^客廳/ })).toHaveTextContent('還沒開始')
    expect(screen.getByRole('link', { name: /^未分空間/ })).toHaveTextContent('1 項沒寫空間')
  })

  it('shows a space by its photo, else its outline, else its name on a plate, and lists bare names last', async () => {
    const hall = spaceOf('玄關', { outlets: [outletOf(40, '感應燈', 110)] })
    const balcony = spaceOf('陽台', { needs: [needOf(70, '曬衣桿')] })
    const photographed = spaceOf('主臥', { rooms: [room('主臥')], sitePhotos: [{ id: 9, takenOn: '2026-12-02', summary: '' }] })
    open('/cases/7/spaces', caseSpacesOf([living, balcony, photographed, hall]))
    await screen.findByRole('link', { name: /^主臥/ })
    const names = screen.getAllByRole('link').map(({ textContent }) => textContent).filter((text) => /主臥|客廳|玄關|陽台/.test(text ?? ''))
    expect(names.map((text) => text?.slice(0, 2))).toEqual(['主臥', '玄關', '客廳', '陽台'])
    expect(screen.getByRole('link', { name: /^主臥/ }).querySelector('img')).not.toBeNull()
    expect(screen.getByRole('link', { name: /^客廳/ }).querySelector('svg')).not.toBeNull()
    expect(within(screen.getByRole('list', { name: '其他空間' })).getByRole('link')).toHaveTextContent('陽台定了 0／1')
  })

  it('gathers one space and links each thing to its own list with the way back', async () => {
    open(at('主臥室'))
    expect(await screen.findByRole('heading', { level: 1, name: '主臥' })).toBeInTheDocument()
    expect(screen.getByText('陳宅・也寫成 主臥室')).toBeInTheDocument()
    const back = `space=${encodeURIComponent('主臥')}`
    const linkIn = (section: string, name: RegExp) => within(screen.getByRole('region', { name: new RegExp(section) })).getByRole('link', { name })
    expect(linkIn('需求', /化妝桌/)).toHaveAttribute('href', `/cases/7/needs?item=51&${back}`)
    expect(linkIn('櫃體', /衣櫃/)).toHaveAttribute('href', `/cases/7/cabinets?item=21&${back}`)
    expect(linkIn('開關插座', /冷氣/)).toHaveTextContent('高度沒定')
    expect(linkIn('報價', /床頭板/)).toHaveAttribute('href', `/quotes/12?case=7&${back}`)
    expect(screen.getByRole('region', { name: /報價/ })).toHaveTextContent('第 2 版・業主已確認・含 1 張變更單')
    expect(screen.getByRole('region', { name: /報價/ })).toHaveTextContent('小計 NT$ 30,000')
    expect(screen.getByRole('link', { name: /^丈量尺寸/ })).toHaveAttribute('href', `/cases/7/measurements?${back}`)
  })

  it('sends the client what is settled in this space with one tap, without prices', async () => {
    open(at('主臥'))
    const message = decodeURIComponent((await screen.findByRole('link', { name: '傳 LINE：主臥目前的狀況' })).getAttribute('href') ?? '')
    expect(message).toContain('已經定的\n・衣櫃：寬 240 × 深 60 × 高 80 cm')
    expect(message).toContain('還在整理的\n・冷氣的插座高度\n・化妝桌')
    expect(message).not.toMatch(/NT|30,000|床頭板/)
  })

  it('goes to the next and the previous space without leaving the page', async () => {
    open(at('主臥'))
    fireEvent.click(await screen.findByRole('link', { name: '上一間：客廳' }))
    expect(screen.getByRole('heading', { level: 1, name: '客廳' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /^上一間/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('link', { name: '下一間：主臥' }))
    expect(address()).toBe(at('主臥'))
  })

  it('swipes to the next space', async () => {
    open(at('主臥'))
    await screen.findByRole('heading', { level: 1, name: '主臥' })
    const page = screen.getByRole('main')
    fireEvent.pointerDown(page, { pointerId: 1, isPrimary: true, button: 0, clientX: 300, clientY: 200 })
    fireEvent.pointerMove(page, { pointerId: 1, isPrimary: true, clientX: 150, clientY: 205 })
    fireEvent.pointerUp(page, { pointerId: 1, isPrimary: true, clientX: 150, clientY: 205 })
    expect(await screen.findByRole('heading', { level: 1, name: '未分空間' })).toBeInTheDocument()
  })

  it('adds a need already tagged with the space and shows it', async () => {
    let served = found
    const sent = open(at('主臥'), () => served)
    fireEvent.click(await screen.findByRole('button', { name: '＋ 加一項' }))
    const sheet = within(await screen.findByRole('dialog', { name: '加到主臥' }))
    expect(sheet.getByRole('link', { name: '材料' })).toHaveAttribute('href', `/cases/7?tab=selections&add=${encodeURIComponent('主臥')}&space=${encodeURIComponent('主臥')}`)
    expect(sheet.getByRole('link', { name: '照片' })).toHaveAttribute('href', `/cases/7/spots/new?space=${encodeURIComponent('主臥')}`)
    fireEvent.click(sheet.getByRole('button', { name: '需求' }))
    fireEvent.change(sheet.getByRole('textbox', { name: '業主說的需求' }), { target: { value: '要一張書桌' } })
    served = { ...found, spaces: [living, { ...master, needs: [...master.needs, needOf(54, '要一張書桌')] }, unplaced] }
    fireEvent.click(sheet.getByRole('button', { name: '加入清單' }))
    await waitFor(() => expect(sent).toEqual([{ needs: [{ space: '主臥', text: '要一張書桌', priority: 'want', sourceKey: '' }] }]))
    expect(await screen.findByRole('link', { name: /^要一張書桌/ })).toBeInTheDocument()
  })

  it('offers nothing to add in an archived case', async () => {
    open(at('主臥'), { ...found, archived: true })
    await screen.findByRole('heading', { level: 1, name: '主臥' })
    expect(screen.queryByRole('button', { name: /加/ })).not.toBeInTheDocument()
  })

  it('has nothing to send for an archived case', async () => {
    open(at('主臥'), { ...found, archived: true })
    await screen.findByRole('heading', { level: 1, name: '主臥' })
    expect(screen.queryByRole('link', { name: /傳 LINE/ })).not.toBeInTheDocument()
  })

  it('falls back to the list when the space no longer exists', async () => {
    open(at('書房'))
    expect(await screen.findByRole('heading', { level: 1, name: '空間總覽' })).toBeInTheDocument()
  })
})
