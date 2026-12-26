import { describe, expect, it } from 'vitest'
import type { CaseSummary, StandInCandidate, VisitAsk } from '../api/types.ts'
import { alreadyFoundMessage, askStatus, busyText, newestAnswer, notThisTimeMessage, takenOverMessage, replyText, standInGroups, stillNeeded, toAskFirst, visitQuestion } from './standIn.ts'
import { standInAnswersText, standInAnswersFirst } from './standInAnswers.ts'

const visit = { trade: '水電', caseName: '王宅', startsOn: '2026-12-28', endsOn: '2026-12-30' }

function ask(fields: Partial<VisitAsk> = {}): VisitAsk {
  return { id: 1, contactId: 1, crewName: '阿明', startsOn: visit.startsOn, endsOn: visit.endsOn, shareToken: 'tok', sentAt: null, openedAt: null, toldAt: null, answer: '', answerStartsOn: '', answerEndsOn: '', note: '', answeredAt: null, ...fields }
}

function candidate(contactId: number, fields: Partial<StandInCandidate> = {}): StandInCandidate {
  return { contactId, name: `阿${contactId}`, phone: '', trades: ['水電'], sameTrade: true, busy: [], lastCase: '', ...fields }
}

describe('stand-in messages', () => {
  it('asks with trade, dates and district only', () => {
    const message = visitQuestion('阿明', visit, '台北市信義區', 'tok')
    expect(message).toBe(`阿明師傅您好，想請問水電工程這次您能不能來？\n日期：12/28（一）～12/30（三）\n地點：台北市信義區\n點連結按一下就能回覆：${window.location.origin}/s/tok\n謝謝！`)
    expect(message).not.toContain('王宅')
    expect(visitQuestion('阿明', visit, '', 'tok')).not.toContain('地點')
  })

  it('tells the others politely, naming the case only to the crew who had it', () => {
    expect(alreadyFoundMessage('阿土', visit, visit)).toBe('阿土師傅您好，上次問您水電工程 12/28（一）～12/30（三）能不能來，這次已經找到人了，謝謝您！')
    expect(notThisTimeMessage('阿德', visit, visit)).toContain('「王宅」水電工程 12/28（一）～12/30（三）這次不用過來了')
  })
})

describe('stand-in list', () => {
  it('groups by answer and puts a plain yes first', () => {
    const later = candidate(1, { ask: ask({ answer: 'other_dates' }) })
    const yes = candidate(2, { ask: ask({ answer: 'yes' }) })
    const no = candidate(3, { ask: ask({ answer: 'no' }) })
    const quiet = candidate(4)
    const carpenter = candidate(5, { sameTrade: false })
    const askedCarpenter = candidate(6, { sameTrade: false, ask: ask({ sentAt: '2026-12-25T01:00:00Z' }) })
    expect(standInGroups([later, yes, no, quiet, carpenter, askedCarpenter])).toEqual({ can: [yes, later], waiting: [quiet, askedCarpenter], cannot: [no], otherTrades: [carpenter] })
  })

  it('never claims that a crew without visits is free', () => {
    expect(busyText([])).toBe('這幾天沒排')
    const busy = { id: 1, caseId: 1, caseName: '林宅', trade: '水電', startsOn: '2026-12-29', endsOn: '2026-12-29', confirmed: false }
    expect(busyText([busy, busy])).toBe('12/29（二）在林宅，還有 1 處')
  })

  it('says when somebody was asked and what they answered', () => {
    expect(askStatus(undefined)).toBe('')
    expect(askStatus(ask())).toBe('')
    expect(askStatus(ask({ sentAt: '2026-12-25T01:00:00Z' }))).toMatch(/問過，還沒回$/)
    expect(askStatus(ask({ sentAt: '2026-12-25T01:00:00Z', openedAt: '2026-12-25T02:00:00Z' }))).toMatch(/問過，看過，還沒回$/)
    expect(replyText(ask({ answer: 'other_dates', answerStartsOn: '2027-01-04', answerEndsOn: '2027-01-06' }))).toBe('可以，要改到 1/4（一）～1/6（三）')
  })

  it('makes questions for the first twenty of the trade only', () => {
    const many = Array.from({ length: 25 }, (_, index) => candidate(index + 1, index === 0 ? { ask: ask() } : {}))
    expect(toAskFirst([candidate(99, { sameTrade: false }), ...many])).toEqual(many.slice(1, 20).map(({ contactId }) => contactId))
  })

  it('finds the newest answer', () => {
    expect(newestAnswer([candidate(1)])).toBe('')
    expect(newestAnswer([candidate(1, { ask: ask({ answeredAt: '2026-12-25T01:00:00Z' }) }), candidate(2, { ask: ask({ answeredAt: '2026-12-25T01:00:00.5Z' }) })])).toBe('2026-12-25T01:00:00.5Z')
  })

  it('stops looking for a visit that is over, done, called off or already reported on', () => {
    const open = { visit: { ...visit, doneAt: null } as never, blocked: false }
    expect(stillNeeded(open, '2026-12-30')).toBe(true)
    expect(stillNeeded(open, '2026-12-31')).toBe(false)
    expect(stillNeeded({ ...open, blocked: true }, '2026-12-28')).toBe(false)
  })
})

describe('stand-in answers on the home page', () => {
  it('names the most useful answer first', () => {
    const answer = { assignmentId: 9, trade: '水電', startsOn: '2026-12-28', endsOn: '2026-12-30' }
    const summary = { standInAnswers: [{ ...answer, crewName: '阿明', answer: 'no' }, { ...answer, crewName: '阿土', answer: 'yes' }] } as CaseSummary
    expect(standInAnswersText(standInAnswersFirst(summary))).toBe('水電 12/28（一）：阿土可以來（共 2 位回覆）')
  })
})

describe('telling the crew who hands over', () => {
  const before = { name: '阿德', startsOn: visit.startsOn, endsOn: visit.endsOn, told: true, toldAt: null }

  it('says until when they work, or that their claims still count', () => {
    expect(takenOverMessage('阿德', visit, { ...before, keeps: { startsOn: '2026-12-28', endsOn: '2026-12-29' } })).toBe('阿德師傅您好，「王宅」水電工程您做到 12/29（二），後面的我另外安排別人接。已經做的照算，謝謝您！')
    expect(takenOverMessage('阿德', visit, { ...before, claimedPay: 8000 })).toBe(`${notThisTimeMessage('阿德', visit, before)}之前的請款照常處理。`)
    expect(takenOverMessage('阿德', visit, before)).toBe(notThisTimeMessage('阿德', visit, before))
  })
})
