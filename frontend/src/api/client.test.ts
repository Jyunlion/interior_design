import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, api, errorMessage, isRetryableError } from './client.ts'

describe('api request errors', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('reports a dropped connection as an unstable network', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    const failure = await api.listCases().catch((error: unknown) => error)
    expect(failure).toBeInstanceOf(ApiError)
    expect(errorMessage(failure)).toBe('網路不穩，請稍後再試')
    expect(isRetryableError(failure)).toBe(true)
  })

  it('reports a gateway error page as an unstable network', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>Bad Gateway</html>', { status: 502 })))
    const failure = await api.listCases().catch((error: unknown) => error)
    expect(errorMessage(failure)).toBe('網路不穩，請稍後再試')
    expect(isRetryableError(failure)).toBe(true)
  })

  it('keeps the server message for client errors and does not retry them', async () => {
    const body = JSON.stringify({ error: 'invalid', message: '照片格式不支援' })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body, { status: 400, headers: { 'Content-Type': 'application/json' } })))
    const failure = await api.uploadPhoto(1, new File(['x'], 'a.jpg', { type: 'image/jpeg' })).catch((error: unknown) => error)
    expect(errorMessage(failure)).toBe('照片格式不支援')
    expect(isRetryableError(failure)).toBe(false)
  })
})
