import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BeforeAfterPair, Case, PairablePhoto } from '../../api/types.ts'
import CaseBeforeAfter from './CaseBeforeAfter.tsx'

vi.mock('../../lib/caseRooms.ts', () => ({ useCaseRooms: () => ({ rooms: ['主臥'], ready: true }) }))

const caseData = { id: 3, name: '信義區 陳宅' } as Case

function jsonResponse(body: unknown, status = 200) {
  return new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const photos: PairablePhoto[] = [
  { id: 21, source: 'site_log', label: '施工日誌', takenOn: '2026-11-01' },
  {
    id: 22,
    source: 'punch_item',
    label: '驗收缺失・客廳',
    takenOn: '2026-12-10',
  },
]

function stubApi(pairs: BeforeAfterPair[]) {
  const requests: { method: string; url: string; body?: unknown }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      const url = String(input)
      const body = init?.body ? JSON.parse(String(init.body)) : undefined
      requests.push({ method, url, body })
      if (method === 'POST') {
        return Promise.resolve(jsonResponse({ ...body, id: 9, caseId: 3, position: 1 }, 201))
      }
      if (method === 'PUT') {
        return Promise.resolve(jsonResponse([]))
      }
      return Promise.resolve(jsonResponse(url.endsWith('/inspirations') ? [] : { pairs, photos }))
    }),
  )
  return requests
}

const pair = (id: number, space: string): BeforeAfterPair => ({
  id,
  caseId: 3,
  space,
  beforePhotoId: 21,
  afterPhotoId: 22,
  position: id,
})

describe('CaseBeforeAfter', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('creates a pair from a space chip and photos picked by source and day', async () => {
    const requests = stubApi([])
    render(<CaseBeforeAfter caseData={caseData} />)
    const section = await screen.findByRole('region', { name: /前後對照/ })
    fireEvent.click(within(section).getByRole('button', { name: /施工前.*完工後.*＋ 新增一組/ }))
    fireEvent.click(within(section).getByRole('button', { name: '浴室' }))
    expect(within(section).getByRole('button', { name: '儲存' })).toBeDisabled()

    fireEvent.click(within(section).getByRole('button', { name: '選施工前照片' }))
    const picker = screen.getByRole('dialog', { name: '選施工前照片' })
    expect(
      within(picker)
        .getAllByRole('heading')
        .map((heading) => heading.textContent),
    ).toEqual(['選施工前照片', '施工日誌', '驗收缺失'])
    fireEvent.click(within(picker).getByRole('button', { name: /施工日誌 .* 照片 21/ }))
    fireEvent.click(within(section).getByRole('button', { name: '選完工後照片' }))
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: /照片 22/,
      }),
    )
    fireEvent.click(within(section).getByRole('button', { name: '儲存' }))

    await vi.waitFor(() => expect(requests.some((r) => r.method === 'POST')).toBe(true))
    const post = requests.find((r) => r.method === 'POST')
    expect(post?.url).toBe('/api/cases/3/before-after')
    expect(post?.body).toEqual({
      space: '浴室',
      beforePhotoId: 21,
      afterPhotoId: 22,
    })
  })

  it('moves a pair down and asks twice before deleting', async () => {
    const requests = stubApi([pair(1, '客廳'), pair(2, '主臥')])
    render(<CaseBeforeAfter caseData={caseData} />)
    const section = await screen.findByRole('region', { name: /前後對照/ })
    expect(within(section).getByRole('button', { name: '上移：客廳' })).toBeDisabled()
    fireEvent.click(within(section).getByRole('button', { name: '下移：客廳' }))
    await vi.waitFor(() => expect(requests.some((r) => r.method === 'PUT')).toBe(true))
    expect(requests.find((r) => r.method === 'PUT')?.body).toEqual({
      pairIds: [2, 1],
    })

    fireEvent.click(within(section).getByRole('button', { name: '刪除：主臥' }))
    expect(requests.some((r) => r.method === 'DELETE')).toBe(false)
    fireEvent.click(within(section).getByRole('button', { name: '確定刪除「主臥」' }))
    await vi.waitFor(() => expect(requests.find((r) => r.method === 'DELETE')?.url).toBe('/api/before-after/2'))
  })
})
