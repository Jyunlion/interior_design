import { describe, expect, it } from 'vitest'
import type { CrewTakeOver } from '../api/types.ts'
import { takeOverAnswerText, takeOverResult } from './takeOver.ts'

const at = '2026-12-15T00:10:00Z'
const taken: CrewTakeOver = { afterTrade: '木作', lines: ['板縫'], by: '阿彩', at, fine: true }

describe('takeOverResult', () => {
  it.each([
    [taken, '都沒問題'],
    [{ ...taken, fine: false, issueId: 3 }, '回報有問題'],
    [{ ...taken, issueId: 3 }, '先按沒問題，後來回報有問題'],
    [{ ...taken, fine: false, issueId: 3, withdrawn: true }, '回報的問題已撤回'],
  ])('%o', (input, text) => expect(takeOverResult(input)).toBe(text))
})

describe('takeOverAnswerText', () => {
  const answer = { by: '阿彩', at, reported: false, withdrawn: false }
  it('gives only the time on the same day and the date later', () => {
    expect(takeOverAnswerText('木作', answer, '2026-12-15')).toBe('✓ 08:10 阿彩看過木作做好的地方，都沒問題')
    expect(takeOverAnswerText('木作', answer, '2026-12-16')).toBe('✓ 12/15 08:10 阿彩看過木作做好的地方，都沒問題')
  })
  it('tells what happened to a report', () => {
    expect(takeOverAnswerText('木作', { ...answer, reported: true }, '2026-12-15')).toContain('有問題，已告訴設計師')
    expect(takeOverAnswerText('木作', { ...answer, reported: true, withdrawn: true }, '2026-12-15')).toContain('回報的問題已撤回')
  })
})
