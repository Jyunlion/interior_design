import { describe, expect, it } from 'vitest'
import type { DesignStep } from '../api/types.ts'
import { clientStepDate, currentStepIndex, designerStepDate, designScheduleMessage, laterOpenSteps, overdueSteps, suggestedSteps } from './designSchedule.ts'

const today = '2026-12-08'

function step(id: number, name: string, dueOn: string, extra: Partial<DesignStep> = {}): DesignStep {
  return { id, caseId: 1, kind: '', name, dueOn, doneAt: null, createdAt: '2026-12-01T00:00:00Z', ...extra }
}

const steps = [
  step(1, '丈量', '2026-12-01', { doneAt: '2026-12-01T03:00:00Z', proof: 'measured' }),
  step(2, '平面配置', '2026-12-10', { changedFrom: '2026-12-07' }),
  step(3, '提案與風格', '2026-12-15', { proof: 'proposal_sent' }),
]

describe('designScheduleMessage', () => {
  it('lists every step with its state for LINE and keeps internal reasons out', () => {
    expect(designScheduleMessage({ name: '林宅', clientName: '王太太' }, steps, today)).toBe(
      '王太太您好，「林宅」的設計時程：\n✓ 丈量：已完成\n▶ 平面配置：預計 12/10（四），原訂 12/7（一）\n・提案與風格：預計 12/15（二）\n日期有調整會更新在這個連結，隨時可以點開看：',
    )
  })
})

describe('design step dates', () => {
  it('does not promise a date that has passed', () => {
    expect(clientStepDate({ name: '平面配置', dueOn: '2026-12-07', done: false }, today)).toBe('原訂 12/7（一），新日期待設計師更新')
    expect(clientStepDate({ name: '平面配置', dueOn: today, done: false }, today)).toBe('預計 12/8（二）')
  })

  it('tells the designer how late a step is', () => {
    expect(designerStepDate(step(1, '丈量', '2026-12-05'), today)).toBe('12/5（六）・已過 3 天')
    expect(designerStepDate(step(1, '丈量', today), today)).toBe('12/8（二）・今天')
    expect(designerStepDate(steps[0], today)).toBe('12/1（二）・已完成')
    expect(designerStepDate(steps[1], today)).toBe('12/10（四）・原訂 12/7（一）')
  })
})

describe('design step lists', () => {
  it('finds the current, suggested, later and overdue steps', () => {
    expect(currentStepIndex([{ name: '丈量', dueOn: today, done: true }])).toBe(-1)
    expect(suggestedSteps(steps).map((item) => item.id)).toEqual([3])
    expect(laterOpenSteps(steps, 1).map((item) => item.id)).toEqual([2, 3])
    expect(laterOpenSteps(steps, 3)).toEqual([])
    expect(overdueSteps(steps, '2026-12-11').map((item) => item.id)).toEqual([2])
  })
})
