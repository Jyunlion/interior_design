import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import HelpFold from './HelpFold.tsx'

describe('HelpFold', () => {
  it('keeps the help closed until it is opened and shows its topic', () => {
    render(<HelpFold topic="坪數怎麼算">坪＝m² ÷ 3.3058</HelpFold>)
    const help = screen.getByText('坪＝m² ÷ 3.3058')
    expect(help).not.toBeVisible()
    fireEvent.click(screen.getByText('坪數怎麼算'))
    expect(help).toBeVisible()
  })
})
