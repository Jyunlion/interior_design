import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import BeforeAfterAlbum from './BeforeAfterAlbum.tsx'

describe('BeforeAfterAlbum', () => {
  it('renders nothing without pairs', () => {
    const { container } = render(<BeforeAfterAlbum token="t" pairs={[]} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('shows pairs side by side, toggles one photo and enlarges with a switch to the other', () => {
    render(<BeforeAfterAlbum token="tok" pairs={[{ id: 1, space: '客廳', beforePhotoId: 11, afterPhotoId: 12 }]} />)
    const section = screen.getByRole('region', { name: '完工前後對照' })
    expect(within(section).getByAltText('客廳施工前')).toHaveAttribute('src', '/api/share/tok/photos/11?size=thumb')
    expect(within(section).getByAltText('客廳完工後')).toHaveAttribute('src', '/api/share/tok/photos/12?size=thumb')

    fireEvent.click(within(section).getByRole('button', { name: '完工後' }))
    expect(within(section).queryByAltText('客廳施工前')).not.toBeInTheDocument()
    expect(within(section).getByAltText('客廳完工後')).toHaveAttribute('src', '/api/share/tok/photos/12')

    fireEvent.click(within(section).getByRole('button', { name: '放大客廳完工後' }))
    const dialog = screen.getByRole('dialog', { name: '客廳完工後' })
    fireEvent.click(within(dialog).getByRole('button', { name: '看施工前' }))
    expect(screen.getByRole('dialog', { name: '客廳施工前' })).toBeInTheDocument()
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '關閉' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
