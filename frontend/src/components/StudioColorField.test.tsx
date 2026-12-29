import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { colorsOfPhotos } from '../lib/photoColors.ts'
import StudioColorField from './StudioColorField.tsx'

vi.mock('../lib/photoColors.ts', () => ({ colorsOfPhotos: vi.fn() }))

const logo = { version: 'v1', width: 512, height: 128 }
const saved = vi.fn()

function Field({ start = '', withLogo = false }: { start?: string; withLogo?: boolean }) {
  const [color, setColor] = useState(start)
  return (
    <StudioColorField
      color={color}
      studioName="木與光"
      logo={withLogo ? logo : null}
      onChange={(next) => {
        saved(next)
        setColor(next)
      }}
    />
  )
}

function preview() {
  return screen.getByRole('img', { name: '業主看到的樣子' })
}

describe('StudioColorField', () => {
  beforeEach(() => {
    saved.mockClear()
    vi.mocked(colorsOfPhotos).mockResolvedValue([])
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify({ works: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } }))))
  })
  afterEach(() => vi.unstubAllGlobals())

  it('shows the same question button as the page the client signs on', () => {
    render(<Field />)
    expect(preview()).toHaveTextContent('簽名前先問設計師確認並簽名')
  })

  it('previews a palette at once and goes back to the default in one tap', () => {
    render(<Field />)
    expect(screen.getByRole('button', { name: '預設' })).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(screen.getByRole('button', { name: '靛藍' }))
    expect(saved).toHaveBeenLastCalledWith('#27415e')
    expect(preview().style.getPropertyValue('--primary')).toBe('#27415e')
    expect(preview()).toHaveClass('studio-look')
    expect(screen.getByRole('status')).toBeEmptyDOMElement()

    fireEvent.click(screen.getByRole('button', { name: '預設' }))
    expect(saved).toHaveBeenLastCalledWith('')
    expect(preview()).not.toHaveClass('studio-look')
    expect(preview().style.getPropertyValue('--primary')).toBe('')
  })

  it('says which darker shade a pale colour becomes', () => {
    render(<Field start="#d3c1a5" />)
    expect(preview().style.getPropertyValue('--cover')).toBe('#d3c1a5')
    expect(screen.getByRole('status')).toHaveTextContent(`按鈕和連結用深一點的 ${preview().style.getPropertyValue('--primary').toUpperCase()}`)
  })

  it('takes a typed hex and explains one it cannot read', () => {
    render(<Field start="#27415e" />)
    const hex = screen.getByLabelText('色號')
    fireEvent.change(hex, { target: { value: '#6D2F' } })
    expect(saved).not.toHaveBeenCalled()
    expect(hex).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('status')).toHaveTextContent('色號是 6 碼')

    fireEvent.change(hex, { target: { value: '6D2F3A' } })
    expect(saved).toHaveBeenLastCalledWith('#6d2f3a')

    fireEvent.change(hex, { target: { value: '#abc' } })
    fireEvent.blur(hex)
    expect(saved).toHaveBeenLastCalledWith('#aabbcc')

    fireEvent.change(hex, { target: { value: '' } })
    fireEvent.blur(hex)
    expect(saved).toHaveBeenLastCalledWith('')
  })

  it('offers the colours of the uploaded logo without its white background', async () => {
    vi.mocked(colorsOfPhotos).mockResolvedValue([
      { name: '磚紅', hex: '#a3573c' },
      { name: '純白', hex: '#ffffff' },
    ])
    render(<Field withLogo />)
    fireEvent.click(await screen.findByRole('button', { name: '磚紅' }))
    expect(colorsOfPhotos).toHaveBeenCalledWith(['/api/studio-logo/v1'])
    expect(saved).toHaveBeenLastCalledWith('#a3573c')
    expect(screen.queryByRole('button', { name: '純白' })).toBeNull()
  })
})
