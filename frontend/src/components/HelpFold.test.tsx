import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import HelpFold from './HelpFold.tsx'

const help = () => screen.getByText('坪＝m² ÷ 3.3058')
const topic = () => screen.getByText('坪數怎麼算')
const fold = () => topic().closest('details')!

function rest(pointerType: string) {
  fireEvent.pointerEnter(topic(), { pointerType })
  act(() => void vi.advanceTimersByTime(500))
}

function showFold() {
  vi.useFakeTimers()
  render(<HelpFold topic="坪數怎麼算">坪＝m² ÷ 3.3058</HelpFold>)
}

describe('HelpFold', () => {
  afterEach(() => void vi.useRealTimers())

  it('keeps the help closed until it is opened and shows its topic', () => {
    render(<HelpFold topic="坪數怎麼算">坪＝m² ÷ 3.3058</HelpFold>)
    const help = screen.getByText('坪＝m² ÷ 3.3058')
    expect(help).not.toBeVisible()
    fireEvent.click(screen.getByText('坪數怎麼算'))
    expect(help).toBeVisible()
  })

  it('peeks while a mouse rests on it and closes when the mouse leaves', () => {
    showFold()
    rest('mouse')
    expect(help()).toBeVisible()
    expect(fold()).toHaveAttribute('data-peek')
    fireEvent.pointerLeave(fold(), { pointerType: 'mouse' })
    expect(help()).not.toBeVisible()
  })

  it('ignores a mouse that only passes over it', () => {
    showFold()
    fireEvent.pointerEnter(topic(), { pointerType: 'mouse' })
    fireEvent.pointerLeave(fold(), { pointerType: 'mouse' })
    act(() => void vi.advanceTimersByTime(500))
    expect(help()).not.toBeVisible()
  })

  it('closes the peek with Escape without closing the sheet around it', () => {
    showFold()
    const closeSheet = vi.fn()
    document.body.addEventListener('keydown', closeSheet)
    rest('mouse')
    fireEvent.keyDown(document.body, { key: 'Escape' })
    document.body.removeEventListener('keydown', closeSheet)
    expect(help()).not.toBeVisible()
    expect(closeSheet).not.toHaveBeenCalled()
  })

  it('stays open after a click, also when the mouse was already peeking', () => {
    showFold()
    rest('mouse')
    fireEvent.click(topic())
    fireEvent.pointerLeave(fold(), { pointerType: 'mouse' })
    expect(help()).toBeVisible()
    expect(fold()).not.toHaveAttribute('data-peek')
    fireEvent.click(topic())
    expect(help()).not.toBeVisible()
  })

  it('does not peek for a finger', () => {
    showFold()
    rest('touch')
    expect(help()).not.toBeVisible()
  })
})
