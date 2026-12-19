import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { FinishChange } from '../../api/types.ts'
import FinishChangeSummary from './FinishChangeSummary.tsx'

const base = { caseId: 1, changedAt: '2026-12-10T02:00:00Z' }
const changes: FinishChange[] = [
  { ...base, id: 1, fromOn: '2027-01-31', toOn: '2027-02-05', reason: '天候連續下雨，泥作停工' },
  { ...base, id: 2, fromOn: '2027-02-05', toOn: '2027-02-10', reason: '變更單 #2 加做浴室：業主同意工期增加 3 天' },
]

describe('FinishChangeSummary', () => {
  it('shows the current finish date with the number of changes and expands to reasons', () => {
    render(<FinishChangeSummary changes={changes} finishOn="2027-02-10" />)

    expect(screen.getByText('預計完工 2027/2/10（改過 2 次）')).toBeInTheDocument()
    fireEvent.click(screen.getByText('預計完工 2027/2/10（改過 2 次）'))
    expect(screen.getByText('2027/1/31 → 2027/2/5')).toBeVisible()
    expect(screen.getByText('天候連續下雨，泥作停工')).toBeVisible()
    expect(screen.getByText('變更單 #2 加做浴室：業主同意工期增加 3 天')).toBeVisible()
  })

  it('falls back to the last adjusted date when the case has no finish date', () => {
    render(<FinishChangeSummary changes={changes} />)

    expect(screen.getByText('預計完工 2027/2/10（改過 2 次）')).toBeInTheDocument()
  })

  it('renders nothing without adjustments', () => {
    const { container } = render(<FinishChangeSummary changes={[]} finishOn="2027-02-10" />)

    expect(container).toBeEmptyDOMElement()
  })
})
