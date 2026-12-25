import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DesignDateChange } from '../../api/types.ts'
import DesignDateChanges from './DesignDateChanges.tsx'

const changes: DesignDateChange[] = [{ stepId: 5, name: '施工圖', from: '2026-12-28', dueOn: '2026-12-30' }]
const latest = { kind: 'progress', progress: {} }

function stubFetch(status: number) {
  const fetched = vi.fn((_input: RequestInfo | URL, init?: RequestInit) =>
    Promise.resolve(
      init?.method === 'POST' && status !== 200
        ? new Response(JSON.stringify({ error: { code: 'wrong_state', message: '日期剛又調整過，請看新的日期' } }), { status })
        : new Response(JSON.stringify(latest), { status: 200 }),
    ),
  )
  vi.stubGlobal('fetch', fetched)
  return fetched
}

describe('DesignDateChanges', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-25T04:00:00Z') })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('does not show the client a new date that has already passed', () => {
    render(<DesignDateChanges token="prog-1" changes={[{ stepId: 6, name: '平面圖', from: '2026-12-20', dueOn: '2026-12-22' }]} onUpdated={vi.fn()} onSent={vi.fn()} />)
    expect(screen.getByRole('listitem')).toHaveTextContent('平面圖：日期有調整，新日期待設計師更新')
  })

  it('sends back exactly the dates the client saw and reports it', async () => {
    const fetched = stubFetch(200)
    const onUpdated = vi.fn()
    const onSent = vi.fn()
    render(<DesignDateChanges token="prog-1" changes={changes} onUpdated={onUpdated} onSent={onSent} />)
    expect(screen.getByRole('listitem')).toHaveTextContent('施工圖：12/28（一）改到 12/30（三）')
    fireEvent.click(screen.getByRole('button', { name: '知道了' }))
    await vi.waitFor(() => expect(onUpdated).toHaveBeenCalledWith(latest))
    expect(fetched.mock.calls[0][0]).toBe('/api/share/prog-1/design-dates-seen')
    expect(JSON.parse(String(fetched.mock.calls[0][1]?.body))).toEqual({ dates: [{ stepId: 5, dueOn: '2026-12-30' }] })
    expect(onSent).toHaveBeenCalledWith('已告訴設計師您知道了，謝謝。')
  })

  it('loads the newer dates when they changed again in the meantime', async () => {
    stubFetch(409)
    const onUpdated = vi.fn()
    render(<DesignDateChanges token="prog-1" changes={changes} onUpdated={onUpdated} onSent={() => undefined} />)
    fireEvent.click(screen.getByRole('button', { name: '知道了' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    await vi.waitFor(() => expect(onUpdated).toHaveBeenCalledWith(latest))
    expect(screen.getByRole('button', { name: '知道了' })).toBeInTheDocument()
  })
})
