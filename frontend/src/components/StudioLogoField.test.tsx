import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import StudioLogoField from './StudioLogoField.tsx'

const logo = { version: 'v1', width: 512, height: 128 }

function stubApi(initial: typeof logo | null) {
  const calls: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((_: RequestInfo | URL, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      calls.push(method)
      const next = method === 'PUT' ? { ...logo, version: 'v2' } : method === 'DELETE' ? null : initial
      return Promise.resolve(new Response(JSON.stringify({ logo: next }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    }),
  )
  return calls
}

function pick(label: string, type: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { files: [new File(['x'], 'logo', { type })] } })
}

describe('StudioLogoField', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('uploads, replaces and removes the logo after a confirmation', async () => {
    const calls = stubApi(null)
    render(<StudioLogoField studioName="木與光" />)
    const input = screen.getByLabelText('上傳標誌')
    await vi.waitFor(() => expect(input).toBeEnabled())
    expect(screen.queryByRole('button', { name: '移除標誌' })).toBeNull()

    pick('上傳標誌', 'image/png')
    expect(await screen.findByRole('img', { name: '木與光標誌' })).toHaveAttribute('src', '/api/studio-logo/v2')
    expect(screen.getByRole('status')).toHaveTextContent('標誌已更新')
    expect(screen.getByLabelText('更換標誌')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '移除標誌' }))
    expect(calls).not.toContain('DELETE')
    fireEvent.click(screen.getByRole('button', { name: '確定移除標誌' }))
    expect(await screen.findByLabelText('上傳標誌')).toBeInTheDocument()
    expect(screen.queryByRole('img')).toBeNull()
  })

  it('explains that SVG is not accepted without sending it', async () => {
    const calls = stubApi(logo)
    render(<StudioLogoField studioName="" />)
    await screen.findByRole('img', { name: '工作室標誌' })
    pick('更換標誌', 'image/svg+xml')
    expect(screen.getByRole('alert')).toHaveTextContent('標誌只能用 PNG、JPG 或 WebP 圖片')
    expect(calls).toEqual(['GET'])
  })
})
