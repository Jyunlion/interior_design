import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { CaseDocument } from '../../api/types.ts'
import CrewDrawings from './CrewDrawings.tsx'

function drawing(id: number, title: string, trades?: string[]): CaseDocument {
  return { id, caseId: 1, groupId: id, title, category: 'drawing', version: 1, contentType: 'application/pdf', size: 1, note: '', clientVisible: true, createdAt: '2026-12-09T02:00:00Z', latest: true, trades }
}

function show(drawings: CaseDocument[], doneAt: string | null = null) {
  render(<CrewDrawings token="t" crew={{ drawings, trade: '水電', doneAt }} />)
  return screen.getByRole('heading', { name: '施工圖（最新版）' }).closest('details')!
}

describe('CrewDrawings', () => {
  it('puts the crew trade first, untagged next and folds other trades away', () => {
    const fold = show([drawing(1, '木作立面圖', ['木作']), drawing(2, '平面圖'), drawing(3, '配電圖', ['水電工程'])])
    expect(fold).toHaveAttribute('open')
    expect(within(fold).getAllByRole('link', { hidden: true }).map((link) => link.textContent)).toEqual(['配電圖', '平面圖', '木作立面圖'])
    expect(within(fold).getByText('你要看的')).toBeInTheDocument()
    const others = screen.getByText('其他工種的圖（1 份）').closest('details')!
    expect(others).not.toHaveAttribute('open')
    expect(within(others).getByText(/給木作・/)).toBeInTheDocument()
  })

  it('keeps the plain closed list when nothing is tagged', () => {
    const fold = show([drawing(1, '平面圖'), drawing(2, '立面圖')])
    expect(fold).not.toHaveAttribute('open')
    expect(screen.queryByText('你要看的')).not.toBeInTheDocument()
    expect(screen.queryByText('其他施工圖')).not.toBeInTheDocument()
    expect(screen.queryByText(/其他工種的圖/)).not.toBeInTheDocument()
  })

  it('stays closed once the crew has finished', () => {
    expect(show([drawing(3, '配電圖', ['水電'])], '2026-12-20T02:00:00Z')).not.toHaveAttribute('open')
  })
})
