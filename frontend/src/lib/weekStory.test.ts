import { describe, expect, it } from 'vitest'
import { comingNow } from './weekStory.ts'

describe('what comes next in a report the client already has', () => {
  const report = { to: '2026-12-29', coming: '水電繼續做\n12/31（四） 泥作進場，抹平牆面\n1/1（五）元旦，工地休息\n記得帶鑰匙' }
  const visit = (trade: string, startsOn: string) => ({ trade, startsOn })

  it('stays as written while the dates hold', () => {
    expect(comingNow(report, [visit('水電', '2026-12-28'), visit('泥作', '2026-12-31')])).toBe(report.coming)
  })

  it('follows the schedule after a move, so the page never names two dates for one crew', () => {
    expect(comingNow(report, [visit('水電', '2026-12-30'), visit('泥作', '2027-01-02')]).split('\n')).toEqual([
      '水電改到 12/30（三）再來',
      '1/2（六） 泥作進場，抹平牆面（原訂 12/31（四））',
      '1/1（五）元旦，工地休息',
      '記得帶鑰匙',
    ])
  })

  it('leaves words about someone who is not on the schedule, and keeps the other trades on the line', () => {
    expect(comingNow({ ...report, coming: '水電、木作繼續做\n12/31（四） 泥作進場' }, [visit('水電', '2026-12-30'), visit('木作', '2026-12-28')]).split('\n')).toEqual([
      '木作繼續做',
      '水電改到 12/30（三）再來',
      '12/31（四） 泥作進場',
    ])
  })
})
