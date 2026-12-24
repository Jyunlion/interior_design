import { expect, it } from 'vitest'
import { likelyMaterial, pretickedMaterial } from './proposalSelections.ts'

it('does not suggest a reference photo as a material', () => {
  expect(likelyMaterial({ title: '參考圖', reaction: '' })).toBe(false)
  expect(pretickedMaterial({ title: '參考圖', reaction: 'like' })).toBe(false)
  expect(likelyMaterial({ title: '地磚', reaction: '' })).toBe(true)
  expect(pretickedMaterial({ title: '地磚', reaction: 'like' })).toBe(true)
})
