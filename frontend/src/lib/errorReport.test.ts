import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clientErrorInput } from '../api/inputs.ts'
import { installErrorReporting, redactPath, redactUrl, reportClientError, resetErrorReportsForTest } from './errorReport.ts'

const token = 'aB3_dE6-gH9iJ2kL5mN8oP1qR4sT7uV0wX3yZ6aB9cD'

function sentBodies(fetchMock: ReturnType<typeof vi.fn>) {
  return fetchMock.mock.calls.map(([, init]) => JSON.parse((init as RequestInit).body as string) as Record<string, string>)
}

describe('redactPath', () => {
  it('hides share tokens and calendar secrets', () => {
    expect(redactPath(`/s/${token}`)).toBe('/s/***')
    expect(redactPath(`/api/share/${token}/photos/3`)).toBe('/api/share/***/photos/3')
    expect(redactPath(`/api/share-links/${token}`)).toBe('/api/share-links/***')
    expect(redactPath('/api/calendar/abc.ics')).toBe('/api/calendar/***.ics')
    expect(redactPath(`/anything/${token}.ics`)).toBe('/anything/***.ics')
  })

  it('keeps ordinary designer paths', () => {
    expect(redactPath('/cases/12/edit')).toBe('/cases/12/edit')
    expect(redactPath('/api/cases/12/share-links')).toBe('/api/cases/12/share-links')
  })

  it('drops the query and fragment from URLs', () => {
    expect(redactUrl(`https://example.com/s/${token}?ref=line#top`)).toBe('/s/***')
  })
})

describe('reportClientError', () => {
  let fetchMock: ReturnType<typeof vi.fn>

  beforeEach(() => {
    resetErrorReportsForTest()
    fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetchMock)
    window.history.replaceState(null, '', `/s/${token}?x=1`)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    window.history.replaceState(null, '', '/')
  })

  it('posts only the allowed fields with a redacted URL and truncated stack', () => {
    const error = new TypeError('x is undefined')
    error.stack = 'a'.repeat(5000)
    reportClientError('error', error)
    expect(fetchMock).toHaveBeenCalledWith('/api/client-errors', expect.objectContaining({ method: 'POST', keepalive: true }))
    const [body] = sentBodies(fetchMock)
    expect(body).toEqual(clientErrorInput(body as Parameters<typeof clientErrorInput>[0]))
    expect(Object.keys(body)).toHaveLength(4)
    expect(body.kind).toBe('error')
    expect(body.message).toBe('TypeError: x is undefined')
    expect(body.stack).toHaveLength(4096)
    expect(body.url).toBe('/s/***')
  })

  it('skips duplicates and stops after five reports per page', () => {
    reportClientError('error', new Error('same'))
    reportClientError('error', new Error('same'))
    for (let i = 0; i < 10; i++) {
      reportClientError('rejection', `failure ${i}`)
    }
    expect(fetchMock).toHaveBeenCalledTimes(5)
  })

  it('ignores empty and noisy messages', () => {
    reportClientError('error', '')
    reportClientError('error', 'ResizeObserver loop completed with undelivered notifications.')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('reports global errors and unhandled rejections', () => {
    const target = new EventTarget() as unknown as Window
    installErrorReporting(target)
    target.dispatchEvent(new ErrorEvent('error', { message: 'boom', error: new Error('boom') }))
    const rejection = new Event('unhandledrejection') as Event & { reason?: unknown }
    rejection.reason = 'rejected'
    target.dispatchEvent(rejection)
    expect(sentBodies(fetchMock).map((body) => body.kind)).toEqual(['error', 'rejection'])
  })
})
