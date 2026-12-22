import { describe, expect, it } from 'vitest'
import type { DelayRisk } from '../api/types.ts'
import { crewDoneReminder, delayRiskSummary, delayRiskText, suggestedFinishOn } from './delayRisk.ts'

const finishSoon: DelayRisk = { kind: 'finishSoon', finishOn: '2026-12-28', workdaysLeft: 6, unfinished: 2 }
const unreported: DelayRisk = { kind: 'unreported', assignmentId: 3, trade: '水電', crewName: '阿明', endsOn: '2026-12-18' }

describe('delayRisk', () => {
  it('explains each reason', () => {
    expect(delayRiskText(finishSoon)).toBe('完工日 12/28（一） 剩 6 個工作天，還有 2 組工班沒完工')
    expect(delayRiskText({ ...finishSoon, workdaysLeft: 0 })).toBe('完工日 12/28（一） 已到或已過完工日，還有 2 組工班沒完工')
    expect(delayRiskText({ kind: 'afterFinish', assignmentId: 4, trade: '木作', endsOn: '2027-01-05', finishOn: '2026-12-28' })).toBe(
      '木作 排到 1/5（二），晚於完工日 12/28（一）',
    )
    expect(delayRiskText(unreported)).toBe('水電・阿明 12/18（五） 該完工，還沒回報')
  })

  it('summarises the first reason and the total', () => {
    expect(delayRiskSummary([])).toBe('')
    expect(delayRiskSummary([unreported])).toBe('水電・阿明 12/18（五） 該完工，還沒回報')
    expect(delayRiskSummary([finishSoon, unreported])).toBe('完工日 12/28（一） 剩 6 個工作天，還有 2 組工班沒完工（共 2 項）')
  })

  it('asks the crew to report done or request a new date', () => {
    expect(crewDoneReminder('林宅', unreported, 'https://x/s/abc')).toBe(
      '阿明師傅您好，「林宅」水電原定 12/18（五） 完工，做完了麻煩按連結回報完工；如果還要幾天，也請在連結裡申請改日期，我好跟業主說明：https://x/s/abc\n謝謝！',
    )
  })
})

describe('suggestedFinishOn', () => {
  it('suggests the latest end of crews not yet done when it is after the finish date', () => {
    const assignments = [
      { endsOn: '2027-01-08', doneAt: null },
      { endsOn: '2027-01-20', doneAt: '2026-12-18T02:00:00Z' },
      { endsOn: '2027-01-12', doneAt: null },
    ]
    expect(suggestedFinishOn(assignments, '2026-12-28')).toBe('2027-01-12')
  })

  it('suggests nothing when every open crew ends by the finish date', () => {
    expect(suggestedFinishOn([{ endsOn: '2026-12-20', doneAt: null }], '2026-12-28')).toBe('')
    expect(suggestedFinishOn([], '2026-12-28')).toBe('')
  })
})
