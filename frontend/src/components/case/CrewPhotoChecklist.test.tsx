import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CrewAssignment } from '../../api/types.ts'
import CrewPhotoChecklist from './CrewPhotoChecklist.tsx'

const assignment = {
  id: 9, caseId: 7, trade: '防水', photosMissingReason: '已經封起來了',
  photoItems: [
    { id: 1, name: '防水層與轉角', waived: false, photoIds: [31] },
    { id: 2, name: '試水水位', waived: false, photoIds: [] },
    { id: 3, name: '管線根部與地排', waived: true, photoIds: [] },
  ],
} as unknown as CrewAssignment

function renderAt(path: string, given = assignment) {
  const run = vi.fn(async (action: () => Promise<unknown>) => {
    await action()
    return true
  })
  render(
    <MemoryRouter initialEntries={[path]}>
      <CrewPhotoChecklist assignment={given} run={run} />
    </MemoryRouter>,
  )
  return run
}

describe('CrewPhotoChecklist', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('names what is missing, shows why, and opens when the readiness check links to it', () => {
    renderAt('/cases/7?tab=schedule#photo-list-9')
    const summary = screen.getByText(/封起來前要拍 1\/2/)
    expect(summary).toHaveTextContent('還缺 試水水位')
    expect(summary.closest('details')).toHaveProperty('open', true)
    expect(screen.getByText('師傅沒拍的原因：已經封起來了')).toBeInTheDocument()
  })

  it('marks an item as not needed, wants it back and removes a photo', async () => {
    const calls: string[] = []
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      calls.push(`${init?.method} ${String(input)} ${String(init?.body ?? '')}`.trim())
      return Promise.resolve(new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } }))
    }))
    renderAt('/')
    const list = within(screen.getByRole('list', { hidden: true }))
    fireEvent.click(list.getByRole('button', { name: '不用拍：試水水位', hidden: true }))
    fireEvent.click(list.getByRole('button', { name: '改回要拍：管線根部與地排', hidden: true }))
    fireEvent.click(list.getByRole('button', { name: '移除防水層與轉角照片', hidden: true }))
    fireEvent.click(list.getByRole('button', { name: '確定刪除', hidden: true }))
    await waitFor(() => expect(calls).toEqual(['PUT /api/photo-items/2/waived {"waived":true}', 'PUT /api/photo-items/3/waived {"waived":false}', 'DELETE /api/photo-items/1/photos/31']))
  })

  it('puts the reason before the list so the designer can agree', async () => {
    const calls: string[] = []
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      calls.push(`${init?.method} ${String(input)}`)
      return Promise.resolve(new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } }))
    }))
    renderAt('/', { ...assignment, photoItems: [{ id: 2, name: '試水水位', waived: false, photoIds: [], answer: '這次沒做這項' }, { id: 4, name: '門檻收邊', waived: false, photoIds: [], answer: '這次沒做這項' }] })
    const answer = screen.getByRole('region', { name: '師傅沒拍的原因' })
    expect(answer).toHaveTextContent('師傅說「這次沒做這項」，等你確認：試水水位、門檻收邊')
    expect(answer.closest('details')).toBeNull()
    fireEvent.click(within(answer).getByRole('button', { name: '同意，不用拍了' }))
    await waitFor(() => expect(calls).toEqual(['PUT /api/photo-items/2/waived', 'PUT /api/photo-items/4/waived']))
  })

  it('objects to the reason and offers the LINE text', async () => {
    const calls: string[] = []
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      calls.push(`${init?.method} ${String(input)}`)
      return Promise.resolve(new Response(JSON.stringify({ token: 'crew' }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    }))
    renderAt('/', { ...assignment, caseName: '林宅', crewName: '阿防', photoItems: [{ id: 2, name: '試水水位', waived: false, photoIds: [], answer: '已經封起來了' }] })
    fireEvent.click(screen.getByRole('button', { name: '請師傅補拍' }))
    expect(decodeURIComponent((await screen.findByRole('link', { name: '傳到 LINE' })).getAttribute('href') ?? '')).toContain('防水還有 1 項沒拍照：試水水位')
    expect(calls).toEqual(['POST /api/schedule/9/photos-needed', 'POST /api/schedule/9/link'])
  })

  it('shows nothing for a trade without a list', () => {
    renderAt('/', { ...assignment, photoItems: [] })
    expect(screen.queryByText(/封起來前要拍/)).toBeNull()
  })
})
