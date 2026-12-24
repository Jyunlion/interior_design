import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import BeforeAfterCompare from './BeforeAfterCompare.tsx'

it('拖曳時改造前露出的範圍跟著變', () => {
  const { container } = render(<BeforeAfterCompare before="/b" after="/a" space="客廳" />)
  const slider = screen.getByRole('slider')
  fireEvent.change(slider, { target: { value: '80' } })
  expect(slider).toHaveAttribute('aria-valuetext', '改造前 80%')
  expect(container.querySelector<HTMLElement>('.compare')?.style.getPropertyValue('--at')).toBe('80%')
})
