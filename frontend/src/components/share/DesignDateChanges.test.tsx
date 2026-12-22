import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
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
  afterEach(() => vi.unstubAllGlobals())

  it('sends back exactly the dates the client saw and thanks them', async () => {
    const fetched = stubFetch(200)
    const onUpdated = vi.fn()
    const { rerender } = render(<DesignDateChanges token="prog-1" changes={changes} onUpdated={onUpdated} />)
    expect(screen.getByRole('listitem')).toHaveTextContent('施工圖：12/28（一）改到 12/30（三）')
    fireEvent.click(screen.getByRole('button', { name: '知道了' }))
    await vi.waitFor(() => expect(onUpdated).toHaveBeenCalledWith(latest))
    expect(fetched.mock.calls[0][0]).toBe('/api/share/prog-1/design-dates-seen')
    expect(JSON.parse(String(fetched.mock.calls[0][1]?.body))).toEqual({ dates: [{ stepId: 5, dueOn: '2026-12-30' }] })
    rerender(<DesignDateChanges token="prog-1" changes={[]} onUpdated={onUpdated} />)
    expect(screen.getByRole('status')).toHaveTextContent('已告訴設計師您知道了')
  })

  it('loads the newer dates when they changed again in the meantime', async () => {
    stubFetch(409)
    const onUpdated = vi.fn()
    render(<DesignDateChanges token="prog-1" changes={changes} onUpdated={onUpdated} />)
    fireEvent.click(screen.getByRole('button', { name: '知道了' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    await vi.waitFor(() => expect(onUpdated).toHaveBeenCalledWith(latest))
    expect(screen.getByRole('button', { name: '知道了' })).toBeInTheDocument()
  })
})
