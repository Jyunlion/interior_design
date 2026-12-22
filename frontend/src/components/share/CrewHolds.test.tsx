import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import CrewHolds from './CrewHolds.tsx'

function renderHolds(count: number) {
  return render(<CrewHolds holds={Array.from({ length: count }, (_, index) => ({ key: `${index}`, what: `原因 ${index + 1}`, why: '先等通知' }))} />)
}

describe('CrewHolds', () => {
  it('shows nothing without a hold, and no count for a single one', () => {
    expect(renderHolds(0).container).toBeEmptyDOMElement()
    renderHolds(1)
    expect(screen.getByRole('heading')).toHaveTextContent(/^先不要做$/)
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('lists up to three holds in full', () => {
    renderHolds(3)
    expect(screen.getByRole('heading')).toHaveTextContent('先不要做（3 項）')
    expect(screen.getAllByRole('listitem')).toHaveLength(3)
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('keeps the count and the first two in sight and folds the rest', () => {
    renderHolds(6)
    expect(screen.getByRole('heading')).toHaveTextContent('先不要做（6 項）')
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['原因 1：先等通知', '原因 2：先等通知'])
    const toggle = screen.getByRole('button', { name: '還有 4 項先不要做，按這裡看' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(toggle)
    expect(screen.getAllByRole('listitem')).toHaveLength(6)
    fireEvent.click(screen.getByRole('button', { name: '收起' }))
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
  })
})
