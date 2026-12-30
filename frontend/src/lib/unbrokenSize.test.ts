import { expect, it } from 'vitest'
import { unbrokenSize } from './unbrokenSize.ts'

it('keeps each number with its name and unit, and lets the line break only at ×', () => {
  expect(unbrokenSize('寬 270 × 深 40 × 高 45 cm').split(' ')).toEqual(['寬\u00a0270', '×', '深\u00a040', '×', '高\u00a045\u00a0cm'])
  expect(unbrokenSize('寬未定 × 高 210 cm').split(' ')).toEqual(['寬未定', '×', '高\u00a0210\u00a0cm'])
})
