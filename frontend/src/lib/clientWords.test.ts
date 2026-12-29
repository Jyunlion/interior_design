import { expect, it } from 'vitest'
import table from './clientWords.cases.json'
import { amountIn, withoutAmounts } from './clientWords.ts'

it.each(table.cases)('keeps the crew price out of what the client reads: $text', ({ text, told }) => {
  expect(withoutAmounts(text)).toBe(told)
  expect(amountIn(told)).toBe('')
  expect(amountIn(text) === '').toBe(text === told)
})
