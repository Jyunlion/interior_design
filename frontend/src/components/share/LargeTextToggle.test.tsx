import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import LargeTextToggle from './LargeTextToggle.tsx'

afterEach(() => {
  localStorage.clear()
  document.documentElement.classList.remove('share-large')
})

describe('LargeTextToggle', () => {
  it('is off by default and exposes its state', () => {
    render(<LargeTextToggle />)
    const button = screen.getByRole('button', { name: '字放大' })
    expect(button).toHaveAttribute('aria-pressed', 'false')
    expect(document.documentElement).not.toHaveClass('share-large')
  })

  it('turns large text on, remembers it and clears it when turned off', () => {
    render(<LargeTextToggle />)
    const button = screen.getByRole('button', { name: '字放大' })
    fireEvent.click(button)
    expect(button).toHaveAttribute('aria-pressed', 'true')
    expect(document.documentElement).toHaveClass('share-large')
    expect(localStorage.getItem('shareLargeText')).toBe('1')
    fireEvent.click(button)
    expect(document.documentElement).not.toHaveClass('share-large')
    expect(localStorage.getItem('shareLargeText')).toBeNull()
  })

  it('restores the remembered setting and drops the class on unmount', () => {
    localStorage.setItem('shareLargeText', '1')
    const { unmount } = render(<LargeTextToggle />)
    expect(screen.getByRole('button', { name: '字放大' })).toHaveAttribute('aria-pressed', 'true')
    expect(document.documentElement).toHaveClass('share-large')
    unmount()
    expect(document.documentElement).not.toHaveClass('share-large')
  })
})
