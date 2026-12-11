import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetErrorReportsForTest } from '../lib/errorReport.ts'
import ErrorBoundary from './ErrorBoundary.tsx'

function Broken(): never {
  throw new Error('render failed')
}

describe('ErrorBoundary', () => {
  beforeEach(() => {
    resetErrorReportsForTest()
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('renders children when nothing fails', () => {
    render(
      <ErrorBoundary>
        <p>正常內容</p>
      </ErrorBoundary>,
    )
    expect(screen.getByText('正常內容')).toBeInTheDocument()
  })

  it('shows a friendly fallback, reports the error and reloads on demand', () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetchMock)
    const reload = vi.fn()
    vi.stubGlobal('location', { ...window.location, href: 'http://localhost/cases/1', reload })
    render(
      <ErrorBoundary>
        <Broken />
      </ErrorBoundary>,
    )
    expect(screen.getByRole('alert')).toHaveTextContent('畫面出了點問題')
    const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string) as Record<string, string>
    expect(body.kind).toBe('render')
    expect(body.message).toBe('Error: render failed')
    expect(body.url).toBe('/cases/1')
    fireEvent.click(screen.getByRole('button', { name: '重新整理' }))
    expect(reload).toHaveBeenCalled()
  })
})
