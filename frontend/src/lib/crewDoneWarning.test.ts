import { describe, expect, it } from 'vitest'
import { doneWarning } from './crewDoneWarning.ts'

const punch = { id: 1, location: '', description: '', photoIds: [], fixReport: null, createdAt: '' }

describe('doneWarning', () => {
  it('is empty on or after the start date with nothing open', () => {
    expect(doneWarning({ startsOn: '2026-12-21' }, '2026-12-21')).toBe('')
  })

  it('warns before the start date', () => {
    expect(doneWarning({ startsOn: '2026-12-21' }, '2026-12-20')).toBe('還沒到進場日，確定要回報完工嗎？')
  })

  it('counts only punch items without a fix report', () => {
    const fixed = { ...punch, id: 2, fixReport: { by: '阿明', at: '', note: '', photoIds: [] } }
    expect(doneWarning({ startsOn: '2026-12-14', punchItems: [punch, fixed] }, '2026-12-20')).toBe('還有 1 項缺失待改善，確定要回報完工嗎？')
  })

  it('combines both reasons', () => {
    expect(doneWarning({ startsOn: '2026-12-21', punchItems: [punch] }, '2026-12-20')).toBe('還沒到進場日，還有 1 項缺失待改善，確定要回報完工嗎？')
  })
})
