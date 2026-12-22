import { describe, expect, it } from 'vitest'
import type { TodoDueOffset } from '../api/types.ts'
import cases from './todoDueOffset.cases.json'
import { dueOffsetLabel, dueOnFromOffset, validDueOffset } from './todoDueOffset.ts'

describe('todo due offsets', () => {
  it('validates offsets like the backend', () => {
    for (const { offset, want } of cases.valid) {
      expect(validDueOffset(offset as TodoDueOffset), JSON.stringify(offset)).toBe(want)
    }
  })

  it('counts back from the start or finish date like the backend', () => {
    for (const { offset, startOn, finishOn, want } of cases.dueOn) {
      expect(dueOnFromOffset(offset as TodoDueOffset, startOn, finishOn), JSON.stringify(offset)).toBe(want)
    }
  })

  it('labels offsets in plain words', () => {
    expect(dueOffsetLabel({ anchor: 'start', daysBefore: 7 })).toBe('開工前 7 天')
    expect(dueOffsetLabel({ anchor: 'finish', daysBefore: 0 })).toBe('完工當天')
    expect(dueOffsetLabel({ anchor: '', daysBefore: 0 })).toBe('')
  })
})
