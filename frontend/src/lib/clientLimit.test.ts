import { expect, it } from 'vitest'
import { overLimit, overLimitText, overLimitUnlessBudget, trialTarget } from './clientLimit.ts'

it('says how much is over what the client can pay, and nothing otherwise', () => {
  expect(overLimitText(overLimit(950_000, 968_900))).toBe('比業主說的上限多 NT$ 18,900')
  expect(overLimitText(overLimit(950_000, 950_000))).toBe('')
  expect(overLimit(undefined, 968_900)).toBe(0)
})

it('leaves it to the budget card when both are the same number', () => {
  expect(overLimitUnlessBudget({ clientLimit: 950_000, budget: 950_000 }, 968_900)).toBe(0)
  expect(overLimitUnlessBudget({ clientLimit: 950_000, budget: 1_200_000 }, 968_900)).toBe(18_900)
})

it('starts from the kept limit, then this phone, then the budget', () => {
  expect(trialTarget({ clientLimit: 950_000, budget: 1_200_000 }, 900_000)).toBe(950_000)
  expect(trialTarget({ budget: 1_200_000 }, 900_000)).toBe(900_000)
  expect(trialTarget({ budget: 1_200_000 })).toBe(1_200_000)
})
