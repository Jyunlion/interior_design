import { act, render, screen } from '@testing-library/react'
import { useLayoutEffect } from 'react'
import { expect, it, vi } from 'vitest'
import { usePrinting } from './usePrinting.ts'

function Sheet() {
  return <p>{usePrinting() ? '列印中' : '畫面'}</p>
}

function PrintedAsSoonAsShown() {
  useLayoutEffect(() => {
    window.dispatchEvent(new Event('beforeprint'))
  }, [])
  return <Sheet />
}

it('follows a print that starts and ends', () => {
  render(<Sheet />)
  act(() => void window.dispatchEvent(new Event('beforeprint')))
  expect(screen.getByText('列印中')).toBeInTheDocument()
  act(() => void window.dispatchEvent(new Event('afterprint')))
  expect(screen.getByText('畫面')).toBeInTheDocument()
})

it('already listens when the page first shows', () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  render(<PrintedAsSoonAsShown />)
  expect(screen.getByText('列印中')).toBeInTheDocument()
  vi.restoreAllMocks()
})
