import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { CrewOutletLine, ShareCrewOutlets } from '../../api/types.ts'
import CrewOutlets from './CrewOutlets.tsx'

const line: CrewOutletLine = { id: 1, space: '廚房', kind: '專用迴路', quantity: 1, heightCm: 110, purpose: '電鍋', note: '' }
const list: ShareCrewOutlets = { lines: [line], confirmedAt: '2026-12-22T03:00:00Z' }

describe('CrewOutlets', () => {
  it('says whether the client has confirmed and which line still waits for the designer', () => {
    const { rerender } = render(<CrewOutlets outlets={list} changed={false} />)
    expect(screen.getByText('業主已確認')).toBeTruthy()
    expect(screen.getByText('離地 110 cm')).toBeTruthy()
    expect(screen.getByRole('heading', { name: '開關插座' }).closest('details')).not.toHaveAttribute('open')
    rerender(<CrewOutlets outlets={{ ...list, confirmedAt: null, lines: [{ ...line, checking: true }] }} changed />)
    expect(screen.getByText('業主還沒確認，數量和高度可能會改，先不要開槽配線')).toBeTruthy()
    expect(screen.getByText('業主有補充，等設計師確認後再做這一項')).toBeTruthy()
    expect(screen.getByText('有改動')).toHaveClass('share-fold__changed')
    expect(screen.getByText('1 項・廚房')).toBeInTheDocument()
  })

  it('says in the title how many lines are still open after the client confirmed', () => {
    render(<CrewOutlets outlets={{ ...list, lines: [line, { ...line, id: 2, kind: '業主想加', purpose: '中島充電', heightCm: null }, { ...line, id: 3, checking: true }] }} changed={false} />)
    expect(screen.getByText('業主已確認，2 項待定')).toBeTruthy()
    expect(screen.getByText('業主想加，設計師還沒定規格，先不要做這一項')).toBeTruthy()
  })

  it('does not call a socket without a height settled', () => {
    render(<CrewOutlets outlets={{ ...list, lines: [{ ...line, heightCm: null }] }} changed={false} />)
    expect(screen.getByText('業主已確認，1 項待定')).toBeInTheDocument()
    expect(screen.getByText('高度還沒定，先不要開槽')).toBeInTheDocument()
  })

  it('asks the crew to hold while the designer edits a list already sent', () => {
    render(<CrewOutlets outlets={{ ...list, confirmedAt: null, revising: true }} changed={false} />)
    expect(screen.getByText('設計師正在修改')).toBeTruthy()
    expect(screen.getByText(/先不要開槽配線。下面是上次傳給業主的內容/)).toBeTruthy()
  })

  it('tells a list nobody confirmed from one being edited and one with open lines by shape, not only by colour', () => {
    const toneOf = (outlets: ShareCrewOutlets, text: string) => {
      const { unmount } = render(<CrewOutlets outlets={outlets} changed={false} />)
      const { className } = screen.getByText(text)
      unmount()
      return className.replace('share-fold__meta', '').trim()
    }
    expect(toneOf({ ...list, confirmedAt: null }, '業主還沒確認')).toBe('share-fold__meta--stop')
    expect(toneOf({ ...list, revising: true }, '設計師正在修改')).toBe('share-fold__meta--revising')
    expect(toneOf({ ...list, lines: [{ ...line, checking: true }] }, '業主已確認，1 項待定')).toBe('share-fold__meta--part')
    expect(toneOf(list, '業主已確認')).toBe('')
  })

  it('stays away when there is no list, but tells a crew that saw one that it is now empty', () => {
    const { container, rerender } = render(<CrewOutlets outlets={undefined} changed={false} />)
    expect(container.textContent).toBe('')
    rerender(<CrewOutlets outlets={{ lines: [], confirmedAt: null }} changed />)
    expect(screen.getByText('目前沒有列出項目，請 LINE 問設計師。')).toBeTruthy()
  })
})
