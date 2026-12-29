import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { Lead } from '../api/types.ts'
import LeadsEntry from './LeadsEntry.tsx'

const lead: Lead = {
  kind: 'case', id: 7, name: '林宅', clientName: '林小姐', step: 'measured', waitingFor: 'designer', idleDays: 3, stale: false, action: { kind: 'design_step' }, nextStep: { key: 'agreement', state: 'todo' },
}

function entry(leads: Lead[] | null, failed = false) {
  render(
    <MemoryRouter>
      <LeadsEntry leads={leads} failed={failed} today="2026-12-22" />
    </MemoryRouter>,
  )
  const link = screen.getByRole('link', { name: /^(洽談中的客人|傳需求調查給新客)/ })
  expect(link).toHaveAttribute('href', '/intakes')
  return link
}

describe('LeadsEntry', () => {
  it('counts the prospects and names the first one waiting for the designer', () => {
    const link = entry([{ ...lead, id: 8, name: '王宅', waitingFor: 'client' }, lead])
    expect(link).toHaveTextContent('2 位')
    expect(link).toHaveTextContent('1 位換你處理・林宅：準備設計委託單')
  })

  it('says when everyone is waited for', () => {
    expect(entry([{ ...lead, waitingFor: 'client' }])).toHaveTextContent('都不用你處理')
  })

  it('invites to send the questionnaire when there is nobody', () => {
    expect(entry([])).toHaveTextContent('傳需求調查給新客')
  })

  it('says that the progress did not load instead of looking empty', () => {
    const link = entry(null, true)
    expect(link).toHaveTextContent('進度沒載入')
    expect(link).not.toHaveTextContent('傳需求調查')
  })
})
