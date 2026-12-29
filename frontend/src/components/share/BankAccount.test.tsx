import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { Studio } from '../../api/types.ts'
import BankAccount from './BankAccount.tsx'

const studio: Studio = { name: '林設計', phone: '02-2700-1234', lineId: '', taxId: '', address: '', bankName: '', bankAccount: '', accountName: '', targetMarginPercent: 0 }

describe('BankAccount without an account', () => {
  it('offers LINE and the phone', () => {
    render(<BankAccount studio={studio} />)
    expect(decodeURIComponent(screen.getByRole('link', { name: '用 LINE 請設計師給帳號' }).getAttribute('href') ?? '')).toContain('麻煩把匯款帳號傳給我')
    expect(screen.getByRole('link', { name: '打電話 02-2700-1234' })).toHaveAttribute('href', 'tel:0227001234')
  })

  it('keeps LINE when no phone is known', () => {
    render(<BankAccount />)
    expect(screen.getAllByRole('link')).toHaveLength(1)
  })
})
