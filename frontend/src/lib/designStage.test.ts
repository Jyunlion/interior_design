import { describe, expect, it } from 'vitest'
import type { DesignStageStep, DesignStageStepKey } from '../api/types.ts'
import { bookedLater, designStepStatus, designStepTarget, nextStepLabel, nextStepText, noNextStepText } from './designStage.ts'

const step = (key: DesignStageStepKey, extra: Partial<DesignStageStep> = {}): DesignStageStep => ({ key, state: 'todo', ...extra })

describe('design stage', () => {
  it('names the next action by how far the step is', () => {
    expect(nextStepText(step('estimate'))).toBe('抓概算')
    expect(nextStepText(step('estimate', { state: 'draft' }))).toBe('把概算傳給業主')
    expect(nextStepText(step('meet'))).toBe('約見面')
    expect(nextStepText(step('meet', { on: '2026-12-28' }))).toBe('12/28 見面，看要問的問題')
    expect(nextStepText(step('meet', { on: '2026-12-28' }), true)).toBe('12/28 見面，看還要問的問題')
    expect(nextStepText(step('measure', { on: '2026-12-29' }))).toBe('12/29 丈量')
  })

  it('asks for a new version when the client wanted none of the options', () => {
    const asked = step('proposal', { state: 'asked', targetId: 4 })
    expect([nextStepText(asked), designStepStatus(asked), designStepTarget(1, asked)]).toEqual(['照業主的意見改設計提案', '業主請你修改', { to: '/proposals/4' }])
  })

  it('leads each step to the screen where it is done', () => {
    const targets = [
      step('meet'), step('meet', { on: '2026-12-28' }), step('meet', { state: 'done' }), step('estimate'), step('agreement'), step('agreement', { targetId: 5 }), step('measure'),
      step('needs'), step('proposal'), step('proposal', { targetId: 6 }), step('choices'), step('quote'), step('quote', { targetId: 8 }), step('sign'),
    ].map((each) => Object.values(designStepTarget(7, each))[0])
    expect(targets).toEqual([
      '/cases/7?tab=schedule&visit=meet', '/cases/7/first-meeting', 'meetings', '/cases/7/estimate', 'design-agreement', '/design-agreements/5', '/cases/7/measurements',
      '/cases/7/needs', 'proposals', '/proposals/6', '/cases/7/final', 'quotes', expect.stringContaining('/quotes/8'), 'quotes',
    ])
  })

  it('shows the booked day instead of the state', () => {
    expect([step('measure', { on: '2026-12-29' }), step('quote', { state: 'draft' }), step('meet', { state: 'passed', on: '2026-12-29' })].map(designStepStatus)).toEqual(['12/29（二）', '還沒傳給業主', '略過'])
  })

  it('waits for the client, or points at the reminders above, when nothing is open', () => {
    expect(noNextStepText({ clientTurn: true })).toBe('等業主回覆')
    expect(noNextStepText({})).toBe('先處理上面列的事')
    expect(noNextStepText({ dismissed: true })).toBe('報價不需要')
  })

  it('names the open contract once trades are at work', () => {
    expect([nextStepLabel({}), nextStepLabel({ building: true })]).toEqual(['下一步：', '報價還沒簽：'])
  })

  it('keeps a later visit apart from the next step, once per day', () => {
    const meet = step('meet', { on: '2026-12-30' })
    const measure = step('measure', { on: '2026-12-30' })
    const later = step('measure', { on: '2027-01-05' })
    const quote = step('quote', { state: 'draft' })
    expect(bookedLater({ steps: [meet, measure, quote], next: 'quote' })).toBe(meet)
    expect(bookedLater({ steps: [meet, measure, quote], next: 'meet' })).toBeUndefined()
    expect(bookedLater({ steps: [meet, later, quote], next: 'meet' })).toBe(later)
    expect(bookedLater({ steps: [{ ...meet, state: 'passed' }, { ...measure, state: 'skipped' }], next: 'quote' })).toBeUndefined()
  })
})
