import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import MoneyReading from './MoneyReading.tsx'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

it('shows the amount at once and explains an unreadable one after a pause', () => {
  const { rerender } = render(<MoneyReading text="30萬" />)
  expect(screen.getByRole('status')).toHaveTextContent('＝ NT$ 300,000')
  rerender(<MoneyReading text="30.5" />)
  expect(screen.queryByRole('alert')).toBeNull()
  act(() => vi.advanceTimersByTime(800))
  expect(screen.getByRole('alert')).toHaveTextContent('看不懂「30.5」')
  rerender(<MoneyReading text="30.5萬" />)
  expect(screen.queryByRole('alert')).toBeNull()
  expect(screen.getByRole('status')).toHaveTextContent('＝ NT$ 305,000')
})

it('stays quiet when the field already explains the problem or shows the amount', () => {
  const { container, rerender } = render(<MoneyReading text="30k" explained />)
  expect(container).toBeEmptyDOMElement()
  rerender(<MoneyReading text="300,000" />)
  expect(container).toBeEmptyDOMElement()
})
