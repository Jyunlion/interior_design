import { describe, expect, it } from 'vitest'
import { dueLabel, dueState } from './todos.ts'

describe('todo due dates', () => {
  it('labels due dates relative to today in Taipei', () => {
    expect(dueLabel('', '2026-12-10')).toBe('')
    expect(dueLabel('2026-12-07', '2026-12-10')).toBe('逾期 3 天')
    expect(dueLabel('2026-12-10', '2026-12-10')).toBe('今天')
    expect(dueLabel('2026-12-11', '2026-12-10')).toBe('明天')
    expect(dueLabel('2027-01-04', '2026-12-10')).toBe('1/4（一）')
    expect(dueState('2026-12-09', '2026-12-10')).toBe('overdue')
  })
})
