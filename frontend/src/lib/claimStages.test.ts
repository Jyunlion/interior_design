import { describe, expect, it } from 'vitest'
import type { CrewPayStage, ShareCrewPay } from '../api/types.ts'
import { claimableOnceDone, claimStagesLine, earlyClaimReason, suggestedClaim } from './claimStages.ts'

const stages: CrewPayStage[] = [
  { at: 'entry', percent: 30, amount: 19_500 },
  { at: 'finish', percent: 60, amount: 39_001 },
  { at: 'acceptance', percent: 10, amount: 6_500 },
]
const today = '2026-12-20'
const crew = (pay: Partial<ShareCrewPay> | null, doneAt: string | null = null, startsOn = '2026-12-14') => ({ startsOn, doneAt, pay: pay && { agreed: 65_001, claimed: 0, stages, ...pay } })
const done = '2026-12-19T08:00:00Z'
const later = '2026-12-28'

describe('the amount offered for the next claim', () => {
  it.each([
    ['nothing claimed after entry', crew({}), 19_500],
    ['nothing claimed before entry', crew({}, null, later), 19_500],
    ['entry partly claimed', crew({ claimed: 10_000 }), 9_500],
    ['entry claimed, not done yet', crew({ claimed: 19_500 }), 39_001],
    ['entry claimed and a bit of the next', crew({ claimed: 20_000 }), 38_501],
    ['done after the entry share', crew({ claimed: 19_500 }, done), 39_001],
    ['done without ever claiming takes both shares', crew({}, done), 58_501],
    ['only the last share is left', crew({ claimed: 58_501 }, done), 6_500],
    ['accepted', crew({ claimed: 19_500, caseAccepted: true }, done), 45_501],
    ['everything claimed', crew({ claimed: 65_001 }, done), 0],
    ['more than everything claimed', crew({ claimed: 70_000 }, done), 0],
    ['the designer recorded 5,000 less than asked', crew({ claimed: 14_500 }), 5_000],
    ['part was recorded outside the claims', crew({ claimed: 10_000, direct: 4_000 }), 5_500],
    ['paid outside the claims past the entry share', crew({ direct: 20_000 }), 38_501],
    ['everything recorded outside the claims', crew({ direct: 70_000 }, done), 0],
    ['recorded outside the claims without a split', crew({ stages: undefined, claimed: 5_000, direct: 1 }), 60_000],
    ['less recorded, then an addition paid when done', crew({ agreed: 70_001, claimed: 14_500, stages: [{ at: 'entry', percent: 0, amount: 19_500 }, { at: 'finish', percent: 0, amount: 44_001 }, { at: 'acceptance', percent: 0, amount: 6_500 }] }, done), 49_001],
    ['an addition after the entry share was claimed', crew({ agreed: 75_001, claimed: 19_500, stages: [{ at: 'entry', percent: 30, amount: 22_500 }, { at: 'finish', percent: 70, amount: 52_501 }] }), 3_000],
    ['only words say how it is split', crew({ stages: undefined, splitUnknown: true, claimed: 5_000 }), 0],
    ['no split at all keeps offering the rest', crew({ stages: undefined, claimed: 5_000 }), 60_001],
    ['no agreed pay', crew(null), 0],
  ])('%s', (_name, given, want) => {
    expect(suggestedClaim(given, today)).toBe(want)
  })

  it('counts reported work for day labour', () => {
    const labor = { dayRate: 3_000, claimed: 3_000, days: [{ workOn: '2026-12-14', workers: 3, note: '' }] }
    expect(suggestedClaim({ ...crew(null), labor }, today)).toBe(6_000)
    expect(claimableOnceDone({ pay: null, labor })).toBe(6_000)
    expect(suggestedClaim({ ...crew(null), labor: { ...labor, direct: 1_000 } }, today)).toBe(5_000)
  })

  it('leaves the acceptance share out when the crew is done', () => {
    expect(claimableOnceDone(crew({ claimed: 58_501 }))).toBe(0)
    expect(claimableOnceDone(crew({ claimed: 58_501, caseAccepted: true }))).toBe(6_500)
    expect(claimableOnceDone(crew({ claimed: 58_501, stages: undefined }))).toBe(6_500)
  })
})

describe('claiming before the time', () => {
  it.each([
    ['before entry', crew({}, null, later), 19_500, '還沒進場，進場日是 12/28（一）。'],
    ['before entry without a split', crew({ stages: undefined }, null, later), 500, '還沒進場，進場日是 12/28（一）。'],
    ['before entry without agreed pay', crew(null, null, later), 500, '還沒進場，進場日是 12/28（一）。'],
    ['on the entry day', crew({}, null, today), 19_500, ''],
    ['a dollar over the entry share', crew({}), 19_501, '裡面有完工 60%那期，您還沒回報完工。'],
    ['a dollar over the entry share with pay recorded directly', crew({ direct: 19_500 }), 1, '裡面有完工 60%那期，您還沒回報完工。'],
    ['the finish share when done', crew({ claimed: 19_500 }, done), 39_001, ''],
    ['the acceptance share when done', crew({ claimed: 58_501 }, done), 6_500, '裡面有驗收後 10%那期，業主還沒驗收。'],
    ['the acceptance share when accepted', crew({ claimed: 58_501, caseAccepted: true }, done), 6_500, ''],
    ['more than agreed is another warning', crew({ claimed: 65_001 }), 500, ''],
    ['no split', crew({ stages: undefined }), 65_001, ''],
  ])('%s', (_name, given, amount, want) => {
    expect(earlyClaimReason(given, amount, today)).toBe(want)
  })
})

describe('which stage a claim belongs to', () => {
  it.each([
    ['one stage', 0, 19_500, '這筆是進場 30%（NT$ 19,500）'],
    ['part of a stage', 10_000, 5_000, '這筆是進場 30% 的一部分（NT$ 5,000）'],
    ['the start of a stage', 0, 5_000, '這筆是進場 30% 的一部分（NT$ 5,000）'],
    ['the rest of a stage', 10_000, 9_500, '這筆是進場 30% 還差的（NT$ 9,500）'],
    ['the rest of one stage and all of the next', 14_500, 44_001, '這筆是進場 30% 還差的（NT$ 5,000）＋完工 60%（NT$ 39,001）'],
    ['two stages', 10_000, 20_000, '這筆是進場 30% 還差的（NT$ 9,500）＋完工 60% 的一部分（NT$ 10,500）'],
    ['the next stage', 19_500, 1, '這筆是完工 60% 的一部分（NT$ 1）'],
    ['beyond everything', 65_001, 500, ''],
    ['no amount', 0, null, ''],
  ])('%s', (_name, before, amount, want) => {
    expect(claimStagesLine(stages, before, amount).replaceAll('\u00a0', ' ')).toBe(want)
  })

  it('leaves the percentage out when additions are split another way', () => {
    expect(claimStagesLine([{ at: 'finish', percent: 0, amount: 100 }], 0, 100).replaceAll('\u00a0', ' ')).toBe('這筆是完工（NT$ 100）')
    expect(claimStagesLine(undefined, 0, 100)).toBe('')
  })
})
