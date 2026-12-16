import { render, screen } from '@testing-library/react'
import { Suspense } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ErrorBoundary from '../components/ErrorBoundary.tsx'
import { chunkReloadKey, lazyPage, loadPage, reloadOnceAfterChunkError, whenIdle } from './lazyPage.ts'

const chunkError = () => Promise.reject(new TypeError('Failed to fetch dynamically imported module: /assets/QuotePage-old.js'))

describe('chunk-load error recovery', () => {
  let reload: ReturnType<typeof vi.fn>

  beforeEach(() => {
    reload = vi.fn()
    vi.stubGlobal('location', { ...window.location, reload })
    window.sessionStorage.clear()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    window.sessionStorage.clear()
  })

  it('reloads the page once when a page chunk from an old deploy is gone', async () => {
    const pending = loadPage(chunkError)
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1))
    expect(Number(window.sessionStorage.getItem(chunkReloadKey))).toBeGreaterThan(0)
    const settled = await Promise.race([pending.then(() => 'settled', () => 'settled'), new Promise((r) => setTimeout(() => r('pending'), 20))])
    expect(settled).toBe('pending')
  })

  it('does not reload again right after a reload, so the error screen shows instead of a loop', async () => {
    window.sessionStorage.setItem(chunkReloadKey, String(Date.now() - 1000))
    await expect(loadPage(chunkError)).rejects.toThrow('dynamically imported module')
    expect(reload).not.toHaveBeenCalled()
  })

  it('reloads again for a later deploy once the guard window has passed', () => {
    const now = Date.now()
    window.sessionStorage.setItem(chunkReloadKey, String(now - 60_000))
    expect(reloadOnceAfterChunkError(now)).toBe(true)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('does not reload while offline, since the reload itself would fail', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    expect(reloadOnceAfterChunkError()).toBe(false)
    expect(reload).not.toHaveBeenCalled()
  })

  it('shows the error screen when the chunk still fails after the reload', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 204 })))
    window.sessionStorage.setItem(chunkReloadKey, String(Date.now()))
    const Page = lazyPage(chunkError)
    render(
      <ErrorBoundary>
        <Suspense fallback={<p>載入中…</p>}>
          <Page />
        </Suspense>
      </ErrorBoundary>,
    )
    expect(await screen.findByRole('heading', { name: '畫面出了點問題' })).toBeInTheDocument()
    expect(reload).not.toHaveBeenCalled()
  })

  it('renders the page once its chunk loads', async () => {
    const Page = lazyPage(() => Promise.resolve({ default: () => <h1>報價單</h1> }))
    render(
      <Suspense fallback={<p>載入中…</p>}>
        <Page />
      </Suspense>,
    )
    expect(screen.getByText('載入中…')).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: '報價單' })).toBeInTheDocument()
  })

  it('renders a preloaded page right away without the loading fallback', async () => {
    const importer = vi.fn(() => Promise.resolve({ default: () => <h1>分享頁</h1> }))
    const Page = lazyPage(importer)
    await Page.preload()
    render(
      <Suspense fallback={<p>載入中…</p>}>
        <Page />
      </Suspense>,
    )
    expect(screen.getByRole('heading', { name: '分享頁' })).toBeInTheDocument()
    expect(screen.queryByText('載入中…')).not.toBeInTheDocument()
    expect(importer).toHaveBeenCalledTimes(1)
  })

  it('swallows preload failures without reloading', async () => {
    const Page = lazyPage(chunkError)
    await expect(Page.preload()).resolves.toBeUndefined()
    expect(reload).not.toHaveBeenCalled()
  })
})

describe('whenIdle', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('runs the task later and can be cancelled', () => {
    vi.useFakeTimers()
    vi.stubGlobal('requestIdleCallback', undefined)
    const task = vi.fn()
    const cancel = whenIdle(task)
    cancel()
    vi.runAllTimers()
    expect(task).not.toHaveBeenCalled()
    whenIdle(task)
    vi.runAllTimers()
    expect(task).toHaveBeenCalledTimes(1)
  })
})
