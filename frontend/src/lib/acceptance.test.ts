import { describe, expect, it } from 'vitest'
import { holdLine, workLeftLines } from './acceptance.ts'

describe('what is left before acceptance', () => {
  it('lists dates, the unsigned quote, crews and trades without a crew', () => {
    const lines = workLeftLines({
      startsOn: '2026-01-05',
      quoteUnsigned: true,
      visits: [
        { trade: '木作', crewName: '阿木', startsOn: '2026-01-01', endsOn: '2026-01-02', reported: true },
        { trade: '水電', startsOn: '2026-01-03', endsOn: '2026-01-04' },
        { trade: '油漆', startsOn: '2026-01-08', endsOn: '2026-01-09', coming: true },
      ],
      trades: ['窗簾', '廚具'],
    })
    expect(lines.map(({ what }) => what)).toEqual(['預計開工', '報價單', '木作 阿木', '水電', '油漆', '窗簾、廚具'])
    expect(lines.map(({ state }) => state).slice(1)).toEqual(['業主還沒簽', '說做完了，等你確認', '還沒回報做完', expect.stringMatching(/才進場$/), '還沒排師傅'])
  })

  it('keeps a long schedule short', () => {
    const visits = Array.from({ length: 8 }, (_, index) => ({ trade: `工種${index}`, startsOn: '2026-01-01', endsOn: '2026-01-01' }))
    expect(workLeftLines({ visits }).at(-1)).toEqual({ what: '另外 3 組師傅', state: '也還沒做完' })
  })

  it('only sends the designer away for what can be undone', () => {
    expect(holdLine(7, { kind: 'payment_requested', name: '保留款', milestoneId: 4 })).toEqual({ text: '「保留款」已經請款，先撤回請款', link: '去撤回', path: '/cases/7?tab=payments#payment-4', undoable: true })
    expect(holdLine(7, { kind: 'payment_received', name: '尾款', milestoneId: 5 })).toMatchObject({ path: '/cases/7?tab=payments#payment-5', undoable: true })
    expect((['handover_signed', 'settlement_signed'] as const).map((kind) => holdLine(7, { kind }).undoable)).toEqual([false, false])
  })
})
