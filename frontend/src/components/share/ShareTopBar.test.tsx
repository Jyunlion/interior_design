import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import ShareTopBar from './ShareTopBar.tsx'

const logo = { version: 'v1', width: 512, height: 128 }

describe('ShareTopBar', () => {
  it('shows only the large text toggle without a logo', () => {
    const { container } = render(<ShareTopBar studioName="木與光" />)
    expect(screen.queryByRole('img')).toBeNull()
    expect(container.children).toHaveLength(1)
    expect(container.firstElementChild).toBe(screen.getByRole('button', { name: '字放大' }))
  })

  it('shows the logo from its versioned address and drops it when it cannot load', () => {
    render(<ShareTopBar logo={logo} studioName="木與光" />)
    const image = screen.getByRole('img', { name: '木與光標誌' })
    expect(image).toHaveAttribute('src', '/api/studio-logo/v1')
    fireEvent.error(image)
    expect(screen.queryByRole('img')).toBeNull()
    expect(screen.getByRole('button', { name: '字放大' })).toBeInTheDocument()
  })
})
