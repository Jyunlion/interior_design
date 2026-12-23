import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { CrewStatementClaim } from '../../api/types.ts'
import CrewStatementView from './CrewStatementView.tsx'

const claim: CrewStatementClaim = { caseName: '林宅', claimedOn: '2026-12-10', amount: 12000, description: '木作', status: 'pending', returnReason: '', resubmitted: false }

function show(claims: CrewStatementClaim[]) {
  render(<CrewStatementView statement={{ crewName: '阿木', cases: [], paidTotal: 0, unpaidTotal: 0, claims, fingerprint: '' }} />)
  return screen.getByLabelText('合計')
}

describe('CrewStatementView', () => {
  it('says how much is still waiting to be checked next to an unpaid total of zero', () => {
    const totals = show([claim, { ...claim, amount: 8000 }, { ...claim, amount: 500, status: 'returned' }])
    expect(totals).toHaveTextContent('待核對 2 筆，共NT$ 20,000')
  })

  it('says nothing when no claim is waiting', () => {
    expect(show([{ ...claim, status: 'returned' }])).not.toHaveTextContent('待核對')
  })
})
