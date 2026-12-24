import { describe, expect, it } from 'vitest'
import type { AgreedDesignEnd, DesignStep } from '../api/types.ts'
import { agreedBasisText, agreedEndText, changeSeenText, clientStepDate, clientVisibleSteps, currentStepIndex, designerStepDate, designScheduleMessage, laterOpenSteps, overdueSteps, pastAgreedEnd, plannedAfterMove, suggestedSteps } from './designSchedule.ts'

const today = '2026-12-08'

function step(id: number, name: string, dueOn: string, extra: Partial<DesignStep> = {}): DesignStep {
  return { id, caseId: 1, kind: '', name, dueOn, doneAt: null, finished: false, createdAt: '2026-12-01T00:00:00Z', ...extra }
}

const steps = [
  step(1, '丈量', '2026-12-01', { doneAt: '2026-12-01T03:00:00Z', finished: true, proof: 'measured' }),
  step(2, '平面配置', '2026-12-10', { changedFrom: '2026-12-07' }),
  step(3, '提案與風格', '2026-12-15', { finished: true, proof: 'proposal_sent' }),
]

describe('designScheduleMessage', () => {
  it('lists every step with its state for LINE and keeps internal reasons out', () => {
    expect(designScheduleMessage({ name: '林宅', clientName: '王太太' }, { steps, started: false, signed: false }, today, 'p')).toBe(
      '王太太您好，「林宅」的設計時程：\n✓ 丈量：已完成\n▶ 平面配置：預計 12/10（四），原訂 12/7（一）\n✓ 提案與風格：已完成\n日期有調整會更新在這個連結，隨時可以點開看：\nhttp://localhost:3000/s/p#design-progress-title',
    )
  })
})

describe('designScheduleMessage after a change', () => {
  const moved = { ...steps[1], unseenChangeFrom: '2026-12-07' }

  it('leads with the changed steps and asks the client to acknowledge them', () => {
    expect(designScheduleMessage({ name: '林宅', clientName: '王太太' }, { steps: [steps[0], moved], started: false, signed: false }, today, 'p')).toBe(
      '王太太您好，「林宅」的設計日期有調整：\n・平面配置：12/7（一）改到 12/10（四）\n\n設計時程：\n✓ 丈量：已完成\n▶ 平面配置：預計 12/10（四），原訂 12/7（一）\n看過後請在這個連結按「知道了」：\nhttp://localhost:3000/s/p#client-todo-design-dates',
    )
  })

  it.each([
    ['construction started', { started: true, signed: true }],
    ['the client signed, even before construction', { started: false, signed: true }],
  ])('lists only unfinished steps once %s', (_, phase) => {
    const skipped = step(4, '3D 圖', '2026-12-12', { skippedAt: '2026-12-08T00:00:00Z' })
    expect(designScheduleMessage({ name: '林宅', clientName: '王太太' }, { steps: [...steps, skipped], ...phase }, today, 'p')).toBe(
      '王太太您好，「林宅」的還在進行的設計：\n・平面配置：預計 12/10（四），原訂 12/7（一）\n日期有調整會更新在這個連結，隨時可以點開看：\nhttp://localhost:3000/s/p#design-open-title',
    )
    expect(clientVisibleSteps({ steps: [...steps, skipped], started: false, signed: false }).map((item) => item.id)).toEqual([1, 2, 3])
  })

  it('tells the designer whether the client saw the change', () => {
    expect(changeSeenText(moved)).toBe('業主還沒按「知道了」')
    expect(changeSeenText({ ...steps[1], changeSeenAt: '2026-12-22T03:00:00Z' })).toBe('業主知道了 12/22')
    expect(changeSeenText(steps[2])).toBe('')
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
    const notNeeded = steps.map((item) => ({ ...item, skippedAt: '2026-12-08T00:00:00Z' }))
    expect([suggestedSteps(notNeeded), laterOpenSteps(notNeeded, 1), overdueSteps(notNeeded, '2026-12-31')]).toEqual([[], [], []])
    expect(suggestedSteps(steps).map((item) => item.id)).toEqual([3])
    expect(laterOpenSteps(steps, 1).map((item) => item.id)).toEqual([2, 3])
    expect(laterOpenSteps(steps, 3)).toEqual([])
    expect(overdueSteps(steps, '2026-12-11').map((item) => item.id)).toEqual([2])
  })
})

describe('agreed design end', () => {
  const agreed: AgreedDesignEnd = { days: 30, startOn: '2026-12-01', endOn: '2026-12-31', basis: 'signed', waitingExcluded: false }
  const drawings = step(5, '施工圖', '2027-01-04', { kind: 'drawings' })
  const quote = step(6, '報價與簽約', '2027-01-07', { kind: 'quote' })

  it('compares the last open design step, leaving out the construction quote', () => {
    expect(pastAgreedEnd([...steps, drawings, quote], agreed)?.id).toBe(5)
    expect(pastAgreedEnd([...steps, quote], agreed)).toBeUndefined()
    expect(pastAgreedEnd([step(5, '施工圖', '2026-12-31')], agreed)).toBeUndefined()
    expect(pastAgreedEnd([{ ...drawings, doneAt: '2026-12-20T00:00:00Z' }], agreed)).toBeUndefined()
    expect(pastAgreedEnd([{ ...drawings, skippedAt: '2026-12-20T00:00:00Z' }], agreed)).toBeUndefined()
    expect(pastAgreedEnd([drawings], undefined)).toBeUndefined()
  })

  it('previews the last step before a date is saved', () => {
    const early = { ...drawings, dueOn: '2026-12-30' }
    const list = [step(4, '依意見修圖', '2026-12-22'), early]
    expect(plannedAfterMove(list, undefined, 4, '2026-12-24', true).at(-1)?.dueOn).toBe('2027-01-01')
    expect(plannedAfterMove(list, undefined, 4, '2026-12-24', false).at(-1)?.dueOn).toBe('2026-12-30')
    expect(plannedAfterMove(list, undefined, 4, '2027-01-05', false).at(-1)?.id).toBe(4)
  })

  it('explains both dates and where the count starts', () => {
    expect(agreedEndText(drawings, agreed)).toBe('最後一步設計「施工圖」排到 1/4（一），比設計委託單的預計完成日 12/31（四）晚。')
    expect(agreedBasisText(agreed)).toBe('委託單寫預計 30 天，從業主簽名日 12/1（二）起算。')
    expect(agreedBasisText({ ...agreed, basis: 'awaiting_first_fee', waitingExcluded: true })).toBe(
      '委託單寫預計 30 天，收到第一期設計費後才起算；現在還沒收到，先從業主簽名日 12/1（二）算。等業主確認的時間不算在內。',
    )
    expect(agreedBasisText({ ...agreed, basis: 'first_fee', startOn: '2026-12-05', waitingExcluded: true })).toBe(
      '委託單寫預計 30 天，從收到第一期設計費的 12/5（六）起算。等業主確認的時間不算在內。',
    )
  })
})
