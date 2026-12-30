import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { ShareEstimate } from '../../api/types.ts'
import EstimateView from './EstimateView.tsx'

const estimate: ShareEstimate = {
  version: 1, areaMilli: 28500, houseType: 'resale', level: 'standard', taxRate: 5,
  included: [{ name: '水電', low: 310000, high: 400000 }, { name: '木作', low: 400000, high: 550000 }], excluded: ['冷氣'],
  subtotal: { low: 710000, high: 950000 }, tax: { low: 35500, high: 47500 }, total: { low: 745500, high: 997500 },
  raises: '更換建材\n增加櫃體', lowers: '保留地板', sentAt: '2026-12-01T02:00:00Z', quoteSent: false, latestVersion: 1,
}

const show = (over: Partial<ShareEstimate> = {}) =>
  render(
    <MemoryRouter>
      <EstimateView estimate={{ ...estimate, ...over }} />
    </MemoryRouter>,
  )

describe('EstimateView', () => {
  it('says it is not a quote, what it covers and what moves it, without a signature', () => {
    show()
    expect(screen.getByText('這是概算，不是報價')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: '大概費用（含 5% 營業稅）' })).toHaveTextContent('NT$ 745,500～997,500')
    expect(screen.getByRole('region', { name: '大概費用（含 5% 營業稅）' })).toHaveTextContent('28.5 坪・中古屋・中等規格')
    expect(within(screen.getByRole('region', { name: '包含哪些' })).getAllByRole('listitem')).toHaveLength(4)
    expect(screen.getByRole('region', { name: '不包含哪些' })).toHaveTextContent('冷氣')
    expect(within(screen.getByRole('region', { name: '什麼會讓費用改變' })).getAllByRole('listitem')).toHaveLength(3)
    expect(screen.queryByRole('button')).toBeNull()
    expect(decodeURIComponent(screen.getByRole('link', { name: '有想調整的，用 LINE 跟設計師說' }).getAttribute('href') ?? '')).toContain('裝修概算第 1 版，想請您改：')
  })

  it('points to the new version and to the formal quote', () => {
    show({ latestVersion: 2, latestToken: 'tok2', quoteSent: true })
    expect(screen.getByRole('link', { name: '看第 2 版' })).toHaveAttribute('href', '/s/tok2')
    expect(screen.getByText(/金額請以報價單為準/)).toBeInTheDocument()
  })
})
