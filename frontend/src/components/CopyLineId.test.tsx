import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import CopyLineId from './CopyLineId.tsx'

afterEach(() => vi.unstubAllGlobals())

it('keeps the visible words in the accessible name before and after copying', async () => {
  vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn(async () => undefined) } })
  render(<CopyLineId lineId="aming" name="阿明" />)
  const button = screen.getByRole('button', { name: '複製阿明的 LINE ID' })
  expect(button).toHaveTextContent('LINE ID')
  fireEvent.click(button)
  expect(await screen.findByRole('button', { name: '已複製阿明的 LINE ID' })).toHaveTextContent('已複製')
})
