import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { tapeRatio } from '../lib/format.ts'
import TapeMeasure from './TapeMeasure.tsx'

describe('tapeRatio', () => {
  it('clamps to the contract total and handles an empty contract', () => {
    expect(tapeRatio(50, 200)).toBe(0.25)
    expect(tapeRatio(300, 200)).toBe(1)
    expect(tapeRatio(-10, 200)).toBe(0)
    expect(tapeRatio(100, 0)).toBe(0)
  })
})

describe('TapeMeasure', () => {
  it('describes progress and places milestone marks along the tape', () => {
    render(<TapeMeasure total={1000} filled={200} marks={[200, 500]} />)
    expect(screen.getByRole('img', { name: '已收工程款 NT$ 200，合約 NT$ 1,000，20%' })).toBeInTheDocument()
    const marks = screen.getAllByTestId('tape-mark')
    expect(marks.map((mark) => mark.style.left)).toEqual(['20%', '50%'])
  })

  it('says 100% only when nothing is left to collect', () => {
    const { rerender } = render(<TapeMeasure total={128340} filled={128000} />)
    expect(screen.getByRole('img')).toHaveAccessibleName(/，99%$/)
    expect(screen.getByText(/^99%/)).toBeVisible()
    rerender(<TapeMeasure total={128340} filled={128340} />)
    expect(screen.getByRole('img')).toHaveAccessibleName(/，100%$/)
  })
})
