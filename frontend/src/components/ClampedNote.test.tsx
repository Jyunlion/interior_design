import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import ClampedNote from './ClampedNote.tsx'

describe('ClampedNote', () => {
  it('shows a short note as it is', () => {
    render(<ClampedNote text="插座移到右側" about="第一次會議" />)
    expect(screen.getByText('插座移到右側')).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('clamps a long note until the whole text is asked for', () => {
    render(<ClampedNote text={'一\n二\n三\n四'} about="第一次會議" />)
    const note = screen.getByText(/一/)
    expect(note).toHaveClass('clamped-note__text--short')
    fireEvent.click(screen.getByRole('button', { name: '看全文：第一次會議', expanded: false }))
    expect(note).not.toHaveClass('clamped-note__text--short')
    fireEvent.click(screen.getByRole('button', { name: '收起：第一次會議', expanded: true }))
    expect(note).toHaveClass('clamped-note__text--short')
  })
})
