import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import type { VisitLeave } from '../../api/types.ts'
import VisitRecords from './VisitRecords.tsx'

const leave = (day: number, last: boolean): VisitLeave => ({ workOn: `2026-12-${day}`, by: '老林', at: `2026-12-${day}T09:20:00Z`, last, lines: ['水龍頭關緊'] })

it('shows the latest day the crew left the site and keeps the earlier days behind it', () => {
  render(<VisitRecords visit={{ leaves: [leave(16, false), leave(15, true)] }} />)
  expect(screen.getByText('老林 12/16 17:20 離開前看過，都好了')).toBeVisible()
  expect(screen.getByText('老林 12/15 17:20 最後離開看過，都好了').closest('details')).not.toHaveAttribute('open')
})

it('needs no fold for a single day', () => {
  render(<VisitRecords visit={{ leaves: [leave(15, true)] }} />)
  expect(screen.getByText('老林 12/15 17:20 最後離開看過，都好了').tagName).toBe('P')
})
