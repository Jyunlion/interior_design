import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CrewAssignment, ShareCrew } from '../api/types.ts'
import CrewDoneReview from './case/CrewDoneReview.tsx'
import CrewDone from './share/CrewDone.tsx'

const sources = import.meta.glob<string>('./**/*.tsx', { query: '?raw', import: 'default', eager: true })

function uploaders(source: string): string[] {
  return source.split('<PhotoUploader').slice(1).map((rest) => rest.slice(0, rest.indexOf('/>')))
}

describe('photo limit', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('lets the crew remove a wrong photo from a full completion report', () => {
    const crew = { photoIds: Array.from({ length: 10 }, (_, index) => index + 1), work: { items: [] }, unfinished: [], doneAt: null, startsOn: '2026-12-23', endsOn: '2026-12-24' } as unknown as ShareCrew
    render(<CrewDone token="crew" crew={crew} onUpdated={vi.fn()} />)
    expect(screen.queryByText('拍照或選照片（最多 10 張）')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '移除照片 1' }))
    expect(screen.getAllByAltText('完工照片')).toHaveLength(9)
    expect(screen.getByText('拍照或選照片（最多 10 張）')).toBeInTheDocument()
  })

  it('lets the designer remove a wrong photo from a full rework request', async () => {
    let nextId = 0
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify({ id: ++nextId }), { status: 201, headers: { 'Content-Type': 'application/json' } }))))
    const assignment = { id: 4, caseId: 2, caseName: '林宅', trade: '水電', crewName: '阿明', doneAt: '2026-12-20T02:00:00Z', doneConfirmedAt: null, rework: null } as unknown as CrewAssignment
    const { container } = render(<MemoryRouter><CrewDoneReview assignment={assignment} run={(action) => action().then(() => true)} /></MemoryRouter>)
    fireEvent.click(screen.getByRole('button', { name: '請師傅補做' }))
    const input = container.querySelector('input[type=file]')!
    fireEvent.change(input, { target: { files: Array.from({ length: 3 }, (_, index) => new File(['x'], `${index}.jpg`, { type: 'image/jpeg' })) } })
    await waitFor(() => expect(screen.getAllByAltText('補做照片')).toHaveLength(3))
    expect(container.querySelector('input[type=file]')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '移除照片 3' }))
    expect(screen.getAllByAltText('補做照片')).toHaveLength(2)
  })

  it.each([
    { picked: 5, note: '最多 10 張，有 3 張沒有加入' },
    { picked: 2, note: null },
  ])('uploads only the photos that still fit and tells how many were left out ($picked picked)', async ({ picked, note }) => {
    let nextId = 100
    const send = vi.fn(() => Promise.resolve(new Response(JSON.stringify({ id: ++nextId }), { status: 201, headers: { 'Content-Type': 'application/json' } })))
    vi.stubGlobal('fetch', send)
    const crew = { photoIds: [1, 2, 3, 4, 5, 6, 7, 8], work: { items: [] }, unfinished: [], doneAt: null, startsOn: '2026-12-23', endsOn: '2026-12-24' } as unknown as ShareCrew
    render(<CrewDone token="crew" crew={crew} onUpdated={vi.fn()} />)
    fireEvent.change(screen.getByLabelText('拍照或選照片（最多 10 張）'), { target: { files: Array.from({ length: picked }, (_, index) => new File(['x'], `${index}.jpg`, { type: 'image/jpeg' })) } })
    await waitFor(() => expect(screen.getAllByAltText('完工照片')).toHaveLength(10))
    expect(send).toHaveBeenCalledTimes(2)
    expect(screen.queryByText(/張沒有加入/)?.textContent ?? null).toBe(note)
    fireEvent.click(screen.getByRole('button', { name: '移除照片 1' }))
    expect(screen.queryByText(/張沒有加入/)).toBeNull()
  })

  it('never throws away a photo after it was uploaded', () => {
    const trimming = Object.entries(sources).filter(([, source]) => /change\([\w.]*\)\.slice\(/.test(source)).map(([file]) => file)
    expect(trimming).toEqual([])
  })

  it('never disables a photo field because it is full', () => {
    const fields = Object.entries(sources).flatMap(([file, source]) => uploaders(source).map((props) => ({ file, props })))
    expect(fields.length).toBeGreaterThan(20)
    expect(fields.filter(({ props }) => /disabled=\{[^}]*(>=|length|max)/i.test(props)).map(({ file }) => file)).toEqual([])
  })
})
