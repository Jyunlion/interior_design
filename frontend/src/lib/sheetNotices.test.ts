import { describe, expect, it } from 'vitest'
import { mostUrgentFirst, type NoticeKind } from './sheetNotices.ts'

describe('mostUrgentFirst', () => {
  it('puts crews building from old content first and what only waits last', () => {
    const kinds: NoticeKind[] = ['gap', 'crewHeld', 'remindClient', 'toReview', 'changedSinceConfirmed', 'unsent', 'clientAsked', 'crewFinishedOutdated', 'crewOutdated']
    expect(mostUrgentFirst(kinds.map((kind) => ({ id: kind, kind, title: kind }))).map(({ kind }) => kind)).toEqual(['crewOutdated', 'crewFinishedOutdated', 'clientAsked', 'toReview', 'unsent', 'remindClient', 'changedSinceConfirmed', 'crewHeld', 'gap'])
  })
})
