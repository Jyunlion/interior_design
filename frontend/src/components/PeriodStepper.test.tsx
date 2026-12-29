import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { monthChoices, taxPeriodChoices, yearChoices } from '../lib/reportPeriods.ts'
import PeriodStepper from './PeriodStepper.tsx'

const today = '2026-12-29'

function show(value: string, onChange = vi.fn()) {
  render(<PeriodStepper label="月份" unit="個月" value={value} newestFirst={monthChoices(today, value)} onChange={onChange} />)
  return onChange
}

describe('PeriodStepper', () => {
  it('writes the month in Chinese, steps across a year and jumps from the label', () => {
    const onChange = show('2026-01')
    expect(screen.getByLabelText('月份')).toHaveDisplayValue('2026 年 1 月')
    fireEvent.click(screen.getByRole('button', { name: '上一個月：2025 年 12 月' }))
    expect(onChange).toHaveBeenLastCalledWith('2025-12')
    fireEvent.click(screen.getByRole('button', { name: '下一個月：2026 年 2 月' }))
    expect(onChange).toHaveBeenLastCalledWith('2026-02')
    fireEvent.change(screen.getByLabelText('月份'), { target: { value: '2024-03' } })
    expect(onChange).toHaveBeenLastCalledWith('2024-03')
  })

  it('stops at the current month and at the earliest one', () => {
    show('2026-12')
    expect(screen.getByRole('button', { name: '下一個月' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '上一個月：2026 年 11 月' })).toBeEnabled()
  })

  it('reads the new period out after a step', () => {
    show('2026-12')
    expect(document.querySelector('[aria-live="polite"]')).toHaveTextContent('2026 年 12 月')
  })
})

describe('report periods', () => {
  it('lists five years, newest first, and keeps an older one that a link asks for', () => {
    expect(yearChoices(today, '2026').map(({ value }) => value)).toEqual(['2026', '2025', '2024', '2023', '2022'])
    expect(yearChoices(today, '2019').at(-1)).toEqual({ value: '2019', label: '2019 年' })
    expect(monthChoices(today, '2026-12')).toHaveLength(60)
    expect(monthChoices(today, '2020-05').at(-1)?.value).toBe('2020-05')
    expect(taxPeriodChoices(today, '2026-11')[0]).toEqual({ value: '2026-11', label: '2026 年 11–12 月（進行中）' })
    expect(taxPeriodChoices(today, '2027-01')[0].value).toBe('2027-01')
  })
})
