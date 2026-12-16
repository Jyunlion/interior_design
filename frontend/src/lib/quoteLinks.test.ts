import { describe, expect, it } from 'vitest'
import { quoteCaseHint, quotePath } from './quoteLinks.ts'

describe('quote links', () => {
  it('carries the case id so the quote page can load the case at once', () => {
    expect(quotePath(4, 7)).toBe('/quotes/4?case=7')
  })

  it('reads only a positive whole case id from the hint', () => {
    expect(quoteCaseHint('7')).toBe(7)
    for (const value of [null, '', 'abc', '0', '-3', '1.5', '1e400']) {
      expect(quoteCaseHint(value)).toBeNull()
    }
  })
})
