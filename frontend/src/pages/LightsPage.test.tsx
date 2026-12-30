import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Light, LightSpace } from '../api/types.ts'
import { blankLight } from '../lib/lights.ts'
import LightsPage from './LightsPage.tsx'

const ceiling: Light = { ...blankLight('客廳'), id: 1, quantity: 10, purpose: '天花', clientNote: '', addedByClient: false, needsReview: false, createdAt: '' }
const living: LightSpace = { name: '客廳', names: ['客廳'], areaCm2: 200000, outlets: 10, switch: true }
const list = { lights: [ceiling], spaces: [living], wiringListed: true, awaiting: true, confirmations: [], shareToken: '', sentAt: null, rooms: ['客廳'] }

function showPage(shown: object = list) {
  const sent: { url: string; body: unknown }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (init?.method === 'POST' || init?.method === 'PUT') {
        sent.push({ url, body: JSON.parse(String(init.body)) })
      }
      const body = url.includes('/lights') ? shown : url.endsWith('/cases/7/outlets') ? { outlets: [{ id: 5, space: '客廳', kind: '燈具出線', quantity: 4, heightCm: null, purpose: '天花', note: '' }] } : url.endsWith('/cases/7') ? { id: 7, name: '陳宅', clientName: '' } : []
      return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    }),
  )
  render(
    <MemoryRouter initialEntries={['/cases/7/lights']}>
      <Routes>
        <Route path="/cases/:caseId/lights" element={<LightsPage />} />
      </Routes>
    </MemoryRouter>,
  )
  return sent
}

const room = () => screen.findByRole('region', { name: '客廳' })

describe('LightsPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('adds a room its usual lights in the colour of the last one, with the count its area needs', async () => {
    const sent = showPage({ ...list, lights: [{ ...ceiling, kelvin: 4000 }], spaces: [living, { name: '主臥', names: ['主臥'], areaCm2: 120000, outlets: 0, switch: false }], rooms: ['客廳', '主臥'] })
    fireEvent.click(await screen.findByRole('button', { name: '＋ 加燈具' }))
    const composer = screen.getByRole('region', { name: '加燈具' })
    fireEvent.click(within(composer).getByRole('button', { name: '主臥' }))
    fireEvent.click(within(composer).getByRole('button', { name: '帶入主臥常用（2 項）' }))
    fireEvent.click(within(composer).getByRole('button', { name: '加入 2 項' }))
    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0].body).toMatchObject({ lights: [{ space: '主臥', kind: '嵌燈', quantity: 3, watts: 9, kelvin: 4000 }, { kind: '壁燈', quantity: 2, kelvin: 4000 }] })
  })

  it('adds a strip by length and keeps the colour for the next one', async () => {
    const sent = showPage()
    fireEvent.click(await screen.findByRole('button', { name: '＋ 加燈具' }))
    const composer = screen.getByRole('region', { name: '加燈具' })
    const press = (name: string) => fireEvent.click(within(composer).getByRole('button', { name }))
    press('客廳')
    press('燈條')
    press('2700K')
    fireEvent.change(within(composer).getByLabelText('長度（cm）'), { target: { value: '320' } })
    fireEvent.change(within(composer).getByLabelText('位置'), { target: { value: '電視牆' } })
    press('加入清單')
    await waitFor(() => expect(within(composer).getByText('已加入：客廳：燈條（電視牆） 320 cm')).toBeInTheDocument())
    expect(sent[0].body).toEqual({ lights: [{ space: '客廳', kind: '燈條', quantity: 1, lengthCm: 320, watts: 10, kelvin: 2700, purpose: '電視牆', model: '', hole: '', note: '' }] })
    expect(within(composer).getByLabelText('長度（cm）')).toHaveValue('')
    expect(within(composer).getByRole('button', { name: '2700K' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('says how bright a room is, and how it was estimated on demand', async () => {
    showPage()
    const living = await room()
    expect(within(living).getByRole('img', { name: '亮度剛好' })).toHaveTextContent('偏暗剛好偏亮')
    expect(living).not.toHaveTextContent('lux')
    const help = screen.getByText('亮度怎麼算').closest('details')
    expect(help).not.toHaveAttribute('open')
    expect(help).toHaveTextContent('平均約 200 lux；客廳一般抓 150 到 300 lux')
    expect(screen.queryByText(/不一樣/)).toBeNull()
  })

  it('asks for the size of a room that was not measured, and says where the outlet list disagrees', async () => {
    showPage({ ...list, spaces: [{ ...living, areaCm2: 0, outlets: 4 }] })
    expect(within(await room()).getByRole('link', { name: /還沒量客廳的長寬/ })).toHaveAttribute('href', '/cases/7/measurements')
    expect(await room()).toHaveTextContent('這張表有 1 組燈共 10 盞，開關插座表寫 4 處出線')
    const notice = screen.getByText('1 個空間的燈和開關插座表不一樣').closest('details')!
    expect(within(notice).getByRole('link', { name: '看開關插座表', hidden: true })).toHaveAttribute('href', '/cases/7/outlets')
  })

  it('makes the outlet list agree in one tap', async () => {
    const sent = showPage({ ...list, spaces: [{ ...living, outlets: 4, switch: false }] })
    fireEvent.click(await screen.findByRole('button', { name: '客廳：開關插座表改成 10 處出線，加上開關', hidden: true }))
    await waitFor(() => expect(sent).toHaveLength(2))
    expect(sent[0]).toMatchObject({ url: '/api/outlets/5', body: { kind: '燈具出線', quantity: 10, purpose: '天花' } })
    expect(sent[1]).toMatchObject({ url: '/api/cases/7/outlets', body: { outlets: [{ space: '客廳', kind: '單切開關', quantity: 1 }] } })
  })

  it('opens what the client wished for with a usual lamp to correct', async () => {
    const wish = { ...ceiling, id: 2, kind: '業主想加', quantity: 1, watts: null, kelvin: null, purpose: '沙發旁看書', addedByClient: true, needsReview: true }
    const sent = showPage({ ...list, lights: [ceiling, wish] })
    fireEvent.click(within(await room()).getByRole('button', { name: /沙發旁看書.*點開填種類和瓦數/ }))
    const panel = (await room()).querySelector<HTMLElement>('#item-2')!
    fireEvent.click(within(panel).getByRole('button', { name: '壁燈' }))
    fireEvent.click(within(panel).getByRole('button', { name: '多一盞' }))
    fireEvent.click(within(panel).getByRole('button', { name: '儲存' }))
    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0]).toMatchObject({ url: '/api/lights/2', body: { kind: '壁燈', quantity: 2, watts: 7, kelvin: 3000, purpose: '沙發旁看書' } })
  })
})
