import { afterEach, describe, expect, it } from 'vitest'
import type { Studio } from '../api/types.ts'
import {
  bankGapText,
  contactGapText,
  dismissSetupCard,
  gateSkipped,
  safeReturnPath,
  setupCardDismissed,
  skipGate,
  studioGaps,
  studioIncomplete,
  studioLink,
} from './studioProfile.ts'

const empty: Studio = { name: '', phone: '', lineId: '', taxId: '', address: '', bankName: '', bankAccount: '', accountName: '', targetMarginPercent: 30 }

describe('studioGaps', () => {
  it('needs a name and a phone or LINE ID before sharing client links', () => {
    expect(studioGaps(empty, 'contact')).toEqual([contactGapText])
    expect(studioGaps({ ...empty, name: '木與光' }, 'contact')).toEqual([contactGapText])
    expect(studioGaps({ ...empty, name: '木與光', lineId: 'wood' }, 'contact')).toEqual([])
    expect(studioGaps({ ...empty, name: '  ', phone: '0912' }, 'contact')).toEqual([contactGapText])
  })

  it('also needs a bank account for payment requests', () => {
    expect(studioGaps(empty, 'payment')).toEqual([contactGapText, bankGapText])
    expect(studioGaps({ ...empty, name: '木與光', phone: '0912' }, 'payment')).toEqual([bankGapText])
    expect(studioGaps({ ...empty, name: '木與光', phone: '0912', bankAccount: '123' }, 'payment')).toEqual([])
  })

  it('treats the profile as incomplete until contact and bank account are filled', () => {
    expect(studioIncomplete(empty)).toBe(true)
    expect(studioIncomplete({ ...empty, name: '木與光', phone: '0912' })).toBe(true)
    expect(studioIncomplete({ ...empty, name: '木與光', phone: '0912', bankAccount: '123' })).toBe(false)
  })
})

describe('remembered choices', () => {
  afterEach(() => localStorage.clear())

  it('remembers skipping per kind', () => {
    expect(gateSkipped('contact')).toBe(false)
    skipGate('contact')
    expect(gateSkipped('contact')).toBe(true)
    expect(gateSkipped('payment')).toBe(false)
  })

  it('remembers dismissing the home card', () => {
    expect(setupCardDismissed()).toBe(false)
    dismissSetupCard()
    expect(setupCardDismissed()).toBe(true)
  })
})

describe('return path', () => {
  it('links to the studio page with the current page to come back to', () => {
    expect(studioLink('/cases/4?tab=payments')).toBe('/studio?return=%2Fcases%2F4%3Ftab%3Dpayments')
  })

  it('only accepts paths inside the app', () => {
    expect(safeReturnPath('/quotes/4')).toBe('/quotes/4')
    expect(safeReturnPath(null)).toBeNull()
    expect(safeReturnPath('https://evil.example')).toBeNull()
    expect(safeReturnPath('//evil.example')).toBeNull()
    expect(safeReturnPath('/\\evil.example')).toBeNull()
  })
})
