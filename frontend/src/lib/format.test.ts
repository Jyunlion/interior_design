import { afterEach, describe, expect, it, vi } from 'vitest'
import { formatDateTime, formatMoney, formatNearDate, formatNearDateTime, formatShortDateTime, formatQuantity, lineAmount, onlyDigits, parseMoney, parseQuantity, parseWholeNumber, readMoney, runningTotals, spentPercent, unbrokenMoney, wholeAmounts } from './format.ts'

describe('format', () => {
  it('formats money as NT$ with thousands separators', () => {
    expect(formatMoney(1234567)).toBe('NT$ 1,234,567')
    expect(formatMoney(-30000)).toBe('-NT$ 30,000')
  })

  it('never rounds the spent share up to all of it, and shows how far it went over', () => {
    expect([[996, 1000], [1, 3], [1000, 1000], [1204, 1000]].map(([spent, whole]) => spentPercent(spent, whole))).toEqual([99, 33, 100, 120])
  })

  it('round-trips quantities in thousandths', () => {
    expect(parseQuantity('2.5')).toBe(2500)
    expect(parseQuantity('32.125')).toBe(32125)
    expect(parseQuantity('1.2345')).toBeNull()
    expect(['１２．５', '1,200', ' １，２００.5 ', '－3'].map(parseQuantity)).toEqual([12500, 1200000, 1200500, -3000])
    expect(parseQuantity('abc')).toBeNull()
    expect(formatQuantity(2500)).toBe('2.5')
    expect(formatQuantity(3000)).toBe('3')
  })

  it('keeps full-width digits when only digits may stay', () => {
    expect(onlyDigits('末五碼１２3-45')).toBe('12345')
  })

  it('parses whole-dollar amounts only', () => {
    expect(parseMoney('12,000')).toBe(12000)
    expect(parseMoney('12.5')).toBeNull()
  })

  it.each([
    ['30萬', 300000],
    ['1.5萬', 15000],
    ['1.2345 萬', 12345],
    ['０.５萬', 5000],
    ['３００，０００', 300000],
    ['１２萬元', 120000],
    ['5000元', 5000],
    ['-2萬', -20000],
    ['0萬', 0],
  ])('reads %s the way a designer means it', (text, amount) => {
    expect(parseMoney(text)).toBe(amount)
  })

  it.each(['1.23456萬', '.5萬', '萬', '30萬5', '三十萬', '30k', '1.5', ''])('refuses %s instead of guessing', (text) => {
    expect(parseMoney(text)).toBeNull()
  })

  it('never reads a count or a percentage in units of 萬', () => {
    expect(parseWholeNumber('0.01萬')).toBeNull()
    expect(parseWholeNumber('５０')).toBe(50)
  })

  it('says what it understood only when that is not already on screen', () => {
    expect(readMoney('300,000')).toEqual({ understood: '', problem: '' })
    expect(readMoney('30萬').understood).toBe('＝ NT$\u00a0300,000')
    expect(readMoney('30k')).toEqual({ understood: '', problem: '看不懂「30k」，請填整數金額，例如 300,000 或 30 萬' })
  })

  it('matches the backend half-up rounding', () => {
    expect(lineAmount(2500, 3333)).toBe(8333)
    expect(lineAmount(1500, 3)).toBe(5)
    expect(lineAmount(-1500, 3)).toBe(-5)
  })

  it('builds running totals for milestone marks', () => {
    expect(runningTotals([100, 200, 50])).toEqual([100, 300, 350])
    expect(runningTotals([])).toEqual([])
  })
})

describe('formatShortDateTime', () => {
  it('shows month, day and 24-hour time in Taipei', () => {
    expect(formatShortDateTime('2026-12-10T14:02:45Z')).toBe('12/10 22:02')
    expect(formatShortDateTime('2026-12-31T16:05:00Z')).toBe('1/1 00:05')
  })
})

describe('wholeAmounts', () => {
  it('ties every amount in a sentence to its currency sign', () => {
    expect(wholeAmounts('已付 NT$ 1,000・尚待付款 NT$ 12,345,678')).toBe('已付 NT$\u00a01,000・尚待付款 NT$\u00a012,345,678')
    expect(unbrokenMoney(-85333)).toBe('-NT$\u00a085,333')
  })
})

describe('dates', () => {
  afterEach(() => vi.useRealTimers())

  it('keeps the year and the minute, never the seconds, on records and signatures', () => {
    expect(formatDateTime('2026-11-16T01:00:42Z')).toBe('2026/11/16 09:00')
    expect(formatDateTime(null)).toBe('')
  })

  it('leaves out the year only while it is the current one in Taipei', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-31T15:59:00Z') })
    expect(formatNearDate('2026-11-16T01:00:00Z')).toBe('11/16')
    expect(formatNearDateTime('2026-11-16T01:00:42Z')).toBe('11/16 09:00')
    expect(formatNearDate('2025-11-16T01:00:00Z')).toBe('2025/11/16')
    vi.setSystemTime(new Date('2026-12-31T16:00:00Z'))
    expect(formatNearDate('2026-11-16T01:00:00Z')).toBe('2026/11/16')
    expect(formatNearDateTime(null)).toBe('')
  })
})
