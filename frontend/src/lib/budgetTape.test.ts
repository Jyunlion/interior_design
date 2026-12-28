import { describe, expect, it } from 'vitest'
import { inWanText, shownLabels, tapePercent, tapeScale } from './budgetTape.ts'

describe('tapeScale', () => {
  it('keeps the original, the target and the trial inside the tape with round marks', () => {
    const scale = tapeScale(1_211_851, 1_000_000, 1_050_000)
    for (const amount of [1_211_851, 1_000_000, 1_050_000]) {
      expect(tapePercent(scale, amount)).toBeGreaterThan(0)
      expect(tapePercent(scale, amount)).toBeLessThan(100)
    }
    expect(scale.labels.length).toBeGreaterThan(1)
    expect(scale.labels.every((amount) => amount % scale.step === 0)).toBe(true)
  })

  it('never starts below zero, even when almost everything is taken out', () => {
    const scale = tapeScale(500_000, 400_000, 0)
    expect(scale.from).toBe(0)
    expect(tapePercent(scale, 0)).toBe(0)
  })

  it('leaves out the marks the target number would cover', () => {
    const scale = tapeScale(1_211_851, 1_000_000, 1_211_851)
    expect(shownLabels(scale, 1_000_000)).not.toContain(1_000_000)
  })
})

it('writes amounts in 萬 with at most one decimal', () => {
  expect([1_200_000, 1_205_000, 1_204_900].map(inWanText)).toEqual(['120', '120.5', '120.5'])
})
