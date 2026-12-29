import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ShareCrew } from '../../api/types.ts'
import { CrewDoneReport } from './CrewDone.tsx'

const crew = {
  doneAt: '2026-12-23T08:00:00Z', doneBy: '阿木', doneNote: '', photoIds: [5, 6], handoff: { note: '', photoIds: [7] }, removablePhotoIds: [6, 7], unfinished: [],
} as unknown as ShareCrew

describe('CrewDoneReport', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('removes a wrong photo in place and says whom to ask about the others', async () => {
    const calls: string[] = []
    vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => {
      calls.push(`${init?.method} ${url}`)
      return Promise.resolve(new Response(JSON.stringify({ kind: 'crew' }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    }))
    const onUpdated = vi.fn()
    render(<CrewDoneReport token="abc" crew={crew} onUpdated={onUpdated} />)
    expect(screen.getByText('沒有「刪除」的照片，設計師已經確認或用到，拍錯了請 LINE 設計師。')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '刪除第 1 張完工照片', hidden: true })).toBeNull()
    expect(screen.getByRole('button', { name: '刪除交接照片', hidden: true })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '刪除第 2 張完工照片', hidden: true }))
    fireEvent.click(within(screen.getByRole('alertdialog', { hidden: true })).getByRole('button', { name: '確定刪除', hidden: true }))
    await waitFor(() => expect(onUpdated).toHaveBeenCalledWith({ kind: 'crew' }, '✓ 已刪除'))
    expect(calls).toEqual(['POST /api/share/abc/done-photos/6/remove'])
  })

  it('only says to ask the designer once everything is confirmed, and nothing while all can go', () => {
    const { rerender } = render(<CrewDoneReport token="abc" crew={{ ...crew, removablePhotoIds: undefined }} onUpdated={vi.fn()} />)
    expect(screen.getByText('設計師已經確認或用到，拍錯了請 LINE 設計師。')).toBeInTheDocument()
    rerender(<CrewDoneReport token="abc" crew={{ ...crew, removablePhotoIds: [5, 6, 7] }} onUpdated={vi.fn()} />)
    expect(screen.queryByText(/請 LINE 設計師/)).toBeNull()
  })
})
