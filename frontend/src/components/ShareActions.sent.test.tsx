import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useLinkOpens } from '../lib/useLinkOpens.ts'
import { openedLabel } from '../lib/linkOpens.ts'
import ShareActions from './ShareActions.tsx'

describe('sending from a share panel', () => {
  let calls: string[]
  let sentAt: string | null
  let opened: boolean

  beforeEach(() => {
    calls = []
    sentAt = null
    opened = false
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      calls.push(`${method} ${String(input)}`)
      if (method === 'GET') {
        return Promise.resolve(new Response(JSON.stringify([{ kind: 'crew', targetId: 3, token: 'tok', sentAt, openCount: 0 }])))
      }
      if (method === 'DELETE' && opened) {
        return Promise.resolve(new Response(JSON.stringify({ error: 'wrong_state' }), { status: 409 }))
      }
      sentAt = method === 'POST' ? '2026-12-29T02:00:00Z' : null
      return Promise.resolve(new Response(null, { status: 204 }))
    }))
  })

  afterEach(() => vi.unstubAllGlobals())

  function Status() {
    return <p data-testid="status">{openedLabel(useLinkOpens(7)('crew', 3), '師傅')}</p>
  }

  function show(message = '請確認進場', tracked = true) {
    return render(<MemoryRouter><Status /><ShareActions token="tok" tracked={tracked} message={message} title="連結已產生，傳給師傅" /></MemoryRouter>)
  }

  const line = (name: string) => screen.getByRole('link', { name })

  it('records the tap, says so in the panel and in the status elsewhere, and can be taken back', async () => {
    show()
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('還沒傳給師傅'))
    fireEvent.click(line('傳到 LINE'))
    expect(screen.getByRole('status')).toHaveTextContent(/^已傳 \d+\/\d+ \d\d:\d\d$/)
    expect(line('再傳一次')).toHaveClass('button--secondary')
    expect(screen.getByTestId('status')).toHaveTextContent(/^已傳 .*，師傅還沒看$/)
    expect(calls.filter((call) => call.startsWith('POST'))).toEqual(['POST /api/share-links/tok/sent'])
    await act(async () => fireEvent.click(screen.getByRole('button', { name: '其實還沒傳' })))
    expect(screen.getByRole('status')).toHaveTextContent('連結已產生，傳給師傅')
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('還沒傳給師傅'))
    expect(line('傳到 LINE')).toHaveClass('button--line')
  })

  it('quietly forgets the tap when the link had already been opened', async () => {
    opened = true
    show()
    fireEvent.click(line('傳到 LINE'))
    await act(async () => fireEvent.click(screen.getByRole('button', { name: '其實還沒傳' })))
    expect(line('傳到 LINE')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('counts a changed message as not sent yet', () => {
    const { rerender } = show()
    fireEvent.click(line('傳到 LINE'))
    rerender(<MemoryRouter><Status /><ShareActions token="tok" message="改成 1/5 進場" title="連結已產生，傳給師傅" /></MemoryRouter>)
    expect(line('傳到 LINE')).toBeInTheDocument()
  })

  it('does not report links that keep their own record', () => {
    show('作品集', false)
    fireEvent.click(line('傳到 LINE'))
    expect(calls.filter((call) => call.startsWith('POST'))).toEqual([])
    expect(line('再傳一次')).toBeInTheDocument()
  })
})
