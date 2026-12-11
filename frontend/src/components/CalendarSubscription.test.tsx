import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import CalendarSubscription from './CalendarSubscription.tsx'

function json(body: unknown) {
  return Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }))
}

function stubFeed(tokens: string[]) {
  const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
    if (init?.method === 'DELETE') {
      return Promise.resolve(new Response(null, { status: 204 }))
    }
    return json({ token: tokens.shift() ?? '' })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('CalendarSubscription', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('creates a secret address with webcal and copy options', async () => {
    const fetchMock = stubFeed(['', 'secret-one'])
    render(<CalendarSubscription />)
    fireEvent.click(await screen.findByRole('button', { name: '產生訂閱網址' }))
    const input = await screen.findByLabelText('訂閱網址（私密）')
    expect(input).toHaveValue(`${window.location.origin}/api/calendar/secret-one.ics`)
    expect(screen.getByRole('link', { name: '加到 iPhone 行事曆' }).getAttribute('href')).toMatch(/^webcal:\/\/.+\/api\/calendar\/secret-one\.ics$/)
    expect(fetchMock).toHaveBeenLastCalledWith('/api/calendar-feed', expect.objectContaining({ method: 'POST' }))
  })

  it('asks before resetting and shows the new address', async () => {
    stubFeed(['secret-one', 'secret-two'])
    render(<CalendarSubscription />)
    fireEvent.click(await screen.findByRole('button', { name: '重設網址' }))
    fireEvent.click(screen.getByRole('button', { name: '確定重設' }))
    expect(await screen.findByDisplayValue(/secret-two\.ics$/)).toBeInTheDocument()
    expect(screen.getByText('已重設，舊網址已失效，請用新網址重新訂閱。')).toBeInTheDocument()
  })

  it('can stop the subscription', async () => {
    stubFeed(['secret-one'])
    render(<CalendarSubscription />)
    fireEvent.click(await screen.findByRole('button', { name: '停止訂閱' }))
    fireEvent.click(screen.getByRole('button', { name: '確定停止' }))
    expect(await screen.findByRole('button', { name: '產生訂閱網址' })).toBeInTheDocument()
    expect(screen.queryByLabelText('訂閱網址（私密）')).toBeNull()
  })
})
