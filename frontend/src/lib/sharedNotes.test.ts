import { describe, expect, it } from 'vitest'
import type { CaseCrewAssignment, CrewReadiness, ReadinessGap } from '../api/types.ts'
import { crewFold } from './crewFold.ts'
import { noSharedNotes, sharedNotesOf, withoutSharedAsk, type NotedVisit } from './sharedNotes.ts'

const today = '2026-12-22'
const base = { crewName: '阿華', crewPhone: '', startsOn: '2026-12-30', endsOn: '2027-01-03', doneAt: null, unfinished: [], reschedule: null, nextTrade: null, agreedPay: null, dayRate: null, claimedPay: 0, photoIds: [] }
const waitsFor = (...gaps: ReadinessGap[]) => ({ assignmentId: 1, trade: '', startsOn: base.startsOn, gaps }) as unknown as CrewReadiness
const visit = (trade: string, more: Partial<CaseCrewAssignment> = {}, waits?: CrewReadiness, unseen = ''): NotedVisit => ({ assignment: { ...base, trade, ...more } as unknown as CaseCrewAssignment, waits, unseen })
const linesOf = (visits: NotedVisit[], everyCardOpen = true) => sharedNotesOf(visits, today, everyCardOpen).lines
const notAsked = waitsFor({ kind: 'crew' })

describe('sharedNotesOf', () => {
  it('says once what every crew of the group shares, and names the crews when only some do', () => {
    expect(linesOf([visit('水電', {}, notAsked), visit('木作', {}, notAsked)])).toEqual(['2 組都還沒請師傅確認進場'])
    expect(linesOf([visit('水電', {}, notAsked), visit('木作', {}, notAsked), visit('油漆')])).toEqual(['水電、木作：還沒請師傅確認進場'])
  })

  it('leaves a sentence on its own row when one crew has it', () => {
    expect(sharedNotesOf([visit('水電', {}, notAsked), visit('木作')], today, true)).toEqual({ shared: noSharedNotes, lines: [] })
  })

  it('tells two visits of one trade apart by day', () => {
    expect(linesOf([visit('水電', {}, notAsked), visit('水電', { startsOn: '2027-01-05' }, notAsked), visit('油漆')])).toEqual(['水電 12/30（三）、水電 1/5（二）：還沒請師傅確認進場'])
  })

  it.each([
    ['late without a report', { endsOn: '2026-12-20' }, '', '2 組都過了預定完工日還沒回報'],
    ['content nobody read', {}, '改了備註，師傅還沒看過', '2 組改過的內容師傅都還沒看過'],
    ['insurance running out', { insurance: { contactId: 1, expiresOn: '2026-12-31' } }, '', '2 組的意外險都會過期'],
    ['confirmed', { confirmedAt: '2026-12-20T08:00:00Z' }, '', '2 組都確認進場了'],
    ['confirmed on the phone', { confirmedAt: '2026-12-20T08:00:00Z', confirmedByPhone: true }, '', '2 組都電話確認進場了'],
  ])('covers %s, and the row does not repeat it', (_, more, unseen, line) => {
    const visits = [visit('水電', more as unknown as Partial<CaseCrewAssignment>, undefined, unseen), visit('木作', more as unknown as Partial<CaseCrewAssignment>, undefined, unseen)]
    expect(linesOf(visits)).toEqual([line])
  })

  it('leaves each crew’s state to the mark on its row once the rows fold, except pay left to record', () => {
    const settled = { doneAt: '2026-12-15T08:00:00Z', doneConfirmedAt: '2026-12-16T08:00:00Z', agreedPay: 60000 } as unknown as Partial<CaseCrewAssignment>
    expect(linesOf([visit('水電', {}, notAsked, '改了備註'), visit('木作', {}, notAsked, '改了備註')], false)).toEqual([])
    const finished = [visit('水電', settled), visit('木作', settled)]
    const { shared, lines } = sharedNotesOf(finished, today, false)
    expect(lines).toEqual(['2 組都工錢還沒記完'])
    expect(crewFold(finished[0].assignment, [], today, undefined, shared)?.note).toBe('')
  })

  it('mentions pay not agreed on the link only while every card is open', () => {
    const visits = [visit('水電', { agreedPay: 30000 }), visit('木作', { agreedPay: 40000 })]
    expect(linesOf(visits, false)).toEqual([])
    expect(linesOf(visits)).toEqual(['2 組都還沒在連結同意工錢'])
  })

  it('counts only the other gaps on a row whose question to the crew is said above', () => {
    const waits = waitsFor({ kind: 'crew' }, { kind: 'drawing', id: 3, names: ['平面圖'] })
    const { shared } = sharedNotesOf([visit('水電', {}, waits), visit('木作', {}, notAsked)], today, true)
    const left = withoutSharedAsk(waits, shared)
    expect(left?.gaps.map(({ kind }) => kind)).toEqual(['drawing'])
    expect(withoutSharedAsk(notAsked, shared)).toBeUndefined()
  })
})
