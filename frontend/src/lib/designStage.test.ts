import { describe, expect, it } from 'vitest'
import type { DesignStage, DesignStageStep, DesignStageStepKey } from '../api/types.ts'
import { designStepStatus, designStepTarget, nextStepText, noNextStepText } from './designStage.ts'

const step = (key: DesignStageStepKey, extra: Partial<DesignStageStep> = {}): DesignStageStep => ({ key, state: 'todo', ...extra })

describe('design stage', () => {
  it('names the next action by how far the step is', () => {
    expect(nextStepText(step('estimate'))).toBe('抓概算')
    expect(nextStepText(step('estimate', { state: 'draft' }))).toBe('把概算傳給業主')
    expect(nextStepText(step('meet'))).toBe('約見面')
    expect(nextStepText(step('meet', { on: '2026-12-28' }))).toBe('12/28 見面，挑要談的')
    expect(nextStepText(step('meet', { on: '2026-12-28' }), true)).toBe('12/28 見面，問卷要追問')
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
      'schedule', '/cases/7/agenda', 'meetings', '/cases/7/estimate', 'design-agreement', '/design-agreements/5', '/cases/7/measurements',
      '/cases/7/needs', 'proposals', '/proposals/6', '/cases/7/final', 'quotes', expect.stringContaining('/quotes/8'), 'quotes',
    ])
  })

  it('shows the booked day instead of the state', () => {
    expect([step('measure', { on: '2026-12-29' }), step('quote', { state: 'draft' }), step('needs', { state: 'passed' })].map(designStepStatus)).toEqual(['12/29（二）', '還沒傳給業主', '略過'])
  })

  it('waits for the client, or points at the reminders above, when nothing is open', () => {
    const waiting: DesignStage = { steps: [step('quote', { state: 'done' }), step('sign', { state: 'waiting' })] }
    expect(noNextStepText(waiting, false)).toBe('等業主回覆')
    expect(noNextStepText(waiting, true)).toBe('先處理上面列的事')
    expect(noNextStepText({ steps: [...waiting.steps, step('needs', { state: 'asked' })] }, false)).toBe('先處理上面列的事')
  })
})
