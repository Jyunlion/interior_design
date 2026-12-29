import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import type { Cabinet, StorageCheck } from '../api/types.ts'
import { blankCabinet } from '../lib/cabinets.ts'
import { heldServer } from '../test/heldServer.ts'
import StoragePage from './StoragePage.tsx'

const cabinet = (id: number, space: string, name: string, more: Partial<Cabinet> = {}): Cabinet => ({ ...blankCabinet(space), id, name, widthCm: 120, depthCm: 60, clientNote: '', addedByClient: false, needsReview: false, createdAt: '', ...more })
const household = { key: 'household', picked: ['adults:2'], value: '', note: '老大國小', skipped: false }
const blank: StorageCheck = { caseName: '林宅', answers: [], intake: null, amounts: {}, cabinets: [], needs: [], rooms: ['主臥', '玄關'] }

function show(check: Partial<StorageCheck>, after: Partial<StorageCheck> = {}) {
  const loaded = { ...blank, ...check }
  const server = heldServer({
    'GET /cases/1/storage': { body: loaded },
    'PUT /cases/1/storage/belongings': { body: {} },
    'PUT /cases/1/first-meeting/answers': { body: household },
    'PUT /cases/1/storage/cabinets': { body: { ...loaded, ...after } },
    'POST /cases/1/needs': { body: { needs: [{ id: 5, space: '玄關', text: '收納要放得下鞋子，還差約 8 雙', priority: 'want', sourceKey: 'storage:shoes', status: 'open' }] } },
  })
  render(
    <MemoryRouter initialEntries={['/cases/1/storage?from=first-meeting']}>
      <Routes>
        <Route path="/cases/:caseId/storage" element={<StoragePage />} />
      </Routes>
    </MemoryRouter>,
  )
  return server
}

const row = (list: '家裡有多少東西' | '夠不夠放', name: string) => within(within(screen.getByRole('list', { name: list })).getByRole('listitem', { name }))

afterEach(() => vi.unstubAllGlobals())

it('asks who lives here only when nobody asked, and keeps the answer with the first meeting', async () => {
  const server = show({})
  expect(await screen.findByRole('heading', { name: '幾個人住？' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: '返回' })).toHaveAttribute('href', '/cases/1/first-meeting')
  expect(screen.queryByText('家裡有多少東西')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: '大人多一位' }))
  fireEvent.click(screen.getByRole('button', { name: '大人多一位' }))
  expect(row('家裡有多少東西', '鞋子').getByText('16 雙')).toBeInTheDocument()
  await waitFor(() => expect(server.sent('PUT', '/cases/1/first-meeting/answers').map(({ body }) => body)).toEqual([{ key: 'household', picked: ['adults:2'], value: '', note: '', skipped: false }]))
})

it('takes the household from the first meeting and saves a tapped amount', async () => {
  const server = show({ answers: [household, { key: 'storage', picked: ['books'], value: '', note: '鞋子 60 雙', skipped: false }] })
  expect(await screen.findByText('大人 2 位')).toBeInTheDocument()
  expect(screen.getByText('第一次見面記的：鞋子 60 雙')).toBeInTheDocument()
  expect(screen.getByText('還有 5 樣沒問')).toBeInTheDocument()
  expect(row('家裡有多少東西', '書').getByText('300 本')).toBeInTheDocument()
  const shoes = () => row('家裡有多少東西', '鞋子')
  fireEvent.click(shoes().getByRole('button', { name: '鞋子多：30 雙' }))
  fireEvent.click(shoes().getByRole('button', { name: '鞋子：全家多 2 雙' }))
  expect(shoes().getByText('32 雙')).toBeInTheDocument()
  expect(screen.getByText('還有 4 樣沒問')).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: '要留多少位置（估計）' })).toBeInTheDocument()
  await waitFor(() => expect(server.sent('PUT', '/cases/1/storage/belongings').map(({ body }) => body)).toEqual([{ amounts: { shoes: 32 } }]))
})

it('lists cabinets it cannot count, fills their use from the name in one tap and turns a shortage into a need', async () => {
  const cabinets = [cabinet(1, '玄關', '鞋櫃', { depthCm: 38, widthCm: 60, toCeiling: false, heightCm: 100 }), cabinet(2, '走道', '高櫃')]
  const server = show({ answers: [household], cabinets, amounts: { shoes: 16 } }, { cabinets: [{ ...cabinets[0], holds: 'shoes' }, cabinets[1]] })
  const left = within(await screen.findByRole('region', { name: '還沒算的櫃子' }))
  expect(left.getAllByText('還沒選主要放什麼')).toHaveLength(2)
  fireEvent.click(left.getByRole('button', { name: '照名稱選好 1 座' }))
  expect(await screen.findByText(/算了 1 座櫃子：鞋約 8 雙/)).toHaveTextContent('還有 1 座沒算')
  expect(server.sent('PUT', '/cases/1/storage/cabinets')[0].body).toEqual({ cabinets: [{ id: 1, holds: 'shoes' }] })
  const result = row('夠不夠放', '鞋子')
  expect(result.getByText('玄關：少 8 雙')).toBeInTheDocument()
  fireEvent.click(result.getByRole('button', { name: '加成需求：鞋子' }))
  expect(await result.findByRole('link', { name: /^已在需求清單/ })).toHaveAttribute('href', '/cases/1/needs')
  expect(server.sent('POST', '/cases/1/needs')[0].body).toEqual({ needs: [{ space: '玄關', text: '收納要放得下鞋子，還差約 8 雙（家裡約 16 雙）', priority: 'want', sourceKey: 'storage:shoes' }] })
  expect(result.queryByRole('button')).toBeNull()
})
