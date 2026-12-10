import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case, MeetingNote } from '../../api/types.ts'
import MeetingsTab from './MeetingsTab.tsx'

const caseData = { id: 7, name: '王宅', clientName: '王先生' } as Case

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

describe('MeetingsTab', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('writes a meeting note and sends it to the client', async () => {
    let notes: MeetingNote[] = []
    const requests: { method: string; url: string; body?: unknown }[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        const url = String(input)
        requests.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined })
        if (method === 'POST' && url.endsWith('/meetings')) {
          const body = JSON.parse(String(init?.body))
          const created: MeetingNote = { ...body, id: 1, caseId: 7, status: 'draft', createdAt: '', sentAt: null, confirmedAt: null, confirmedBy: '', shareToken: '' }
          notes = [created]
          return Promise.resolve(jsonResponse(created, 201))
        }
        if (method === 'POST' && url.endsWith('/send')) {
          notes = notes.map((note) => ({ ...note, status: 'sent', shareToken: 'tok' }))
          return Promise.resolve(jsonResponse(notes[0]))
        }
        return Promise.resolve(jsonResponse(notes))
      }),
    )
    render(<MeetingsTab caseData={caseData} />)

    fireEvent.click(await screen.findByRole('button', { name: '新增會議紀錄' }))
    expect(screen.getByLabelText('參與者')).toHaveValue('王先生')
    fireEvent.change(screen.getByLabelText('日期'), { target: { value: '2026-12-01' } })
    fireEvent.change(screen.getByLabelText('主題'), { target: { value: '廚房現場討論' } })
    fireEvent.change(screen.getByLabelText('決議事項'), { target: { value: '1. 廚房改 L 型' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))

    fireEvent.click(await screen.findByRole('button', { name: '傳給業主確認' }))
    expect(await screen.findByRole('link', { name: '傳到 LINE' })).toHaveAttribute('href', expect.stringContaining(encodeURIComponent('廚房現場討論的討論結果')))
    expect(requests.find((r) => r.method === 'POST' && r.url.endsWith('/meetings'))?.body).toEqual({
      heldOn: '2026-12-01',
      title: '廚房現場討論',
      attendees: '王先生',
      body: '1. 廚房改 L 型',
    })
  })
})
