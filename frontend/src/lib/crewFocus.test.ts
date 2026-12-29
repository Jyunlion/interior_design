import { describe, expect, it } from 'vitest'
import type { ShareCrew } from '../api/types.ts'
import { afterDoneClaim, crewDefectsFirst, crewFocus, crewLayout, doneWaitText, type CrewFocus } from './crewFocus.ts'

const today = '2026-12-15'
const at = '2026-12-10T02:00:00Z'
const ack = { at, by: '阿明', amount: 60000 }

const crew: ShareCrew = {
  trade: '水電', crewName: '阿明', startsOn: '2026-12-14', endsOn: '2026-12-18', note: '', siteRules: '', confirmedAt: at, confirmedBy: '阿明', doneAt: null, doneBy: '', doneNote: '',
  unfinished: [], photoIds: [], drawings: [], reschedule: null, neighbors: [], work: { hasConfirmedQuote: false, items: [] }, pay: { agreed: 60000, claimed: 0, ack },
}
const done = { ...crew, doneAt: at }
const update = { documentId: 1, title: '配電圖', version: 2, updatedAt: at, contentType: 'image/png', changes: [], previous: null }
const punch = { id: 1, location: '', description: '面板歪了', photoIds: [], fixReport: null, createdAt: at }
const claim = { id: 1, amount: 30000, description: '', claimant: '阿明', status: 'returned' as const, returnReason: '看不清楚', createdAt: at, resolvedAt: null, photoIds: [], resubmitted: false, resubmission: false }
const rework = { requestedAt: at, note: '補矽利康', photoIds: [], doneAt: null, doneBy: '', doneNote: '' }

describe('crewFocus', () => {
  const cases: [string, ShareCrew, CrewFocus][] = [
    ['not confirmed yet, even with a new drawing', { ...crew, confirmedAt: null, drawingUpdates: [update] }, 'confirm'],
    ['a new drawing before anything else once confirmed', { ...crew, drawingUpdates: [update] }, 'drawing'],
    ['pay not agreed before entry', { ...crew, startsOn: '2026-12-18', pay: { agreed: 60000, claimed: 0, ack: null } }, 'pay'],
    ['nothing to do before entry', { ...crew, startsOn: '2026-12-18' }, 'go'],
    ['day labor not reported today', { ...crew, pay: null, labor: { dayRate: 3200, claimed: 0, days: [{ workOn: '2026-12-14', workers: 1, note: '' }] } }, 'labor'],
    ['day labor reported today', { ...crew, pay: null, labor: { dayRate: 3200, claimed: 0, days: [{ workOn: today, workers: 1, note: '' }] } }, 'finish'],
    ['day labor past the last day', { ...crew, endsOn: '2026-12-14', pay: null, labor: { dayRate: 3200, claimed: 0, days: [] } }, 'finish'],
    ['the day the crew comes', { ...crew, startsOn: today }, 'arrive'],
    ['once the crew said it is there', { ...crew, startsOn: today, arrivedAt: at }, 'finish'],
    ['day labor says it by reporting the day', { ...crew, startsOn: today, pay: null, labor: { dayRate: 3200, claimed: 0, days: [] } }, 'labor'],
    ['working', crew, 'finish'],
    ['past the last day without ever confirming', { ...crew, confirmedAt: null, endsOn: '2026-12-14' }, 'finish'],
    ['the last day itself, not confirmed', { ...crew, confirmedAt: null, endsOn: today }, 'confirm'],
    ['rework asked', { ...done, rework, punchItems: [punch] }, 'rework'],
    ['rework asked of a crew that never reported done', { ...crew, endsOn: '2026-12-14', rework }, 'rework'],
    ['items left', { ...done, unfinished: [{ key: 'a', name: '插座', changeOrderNumber: 0 }] }, 'leftover'],
    ['defects waiting', { ...done, punchItems: [punch] }, 'punch'],
    ['photos still missing', { ...done, photoItems: [{ id: 1, name: '水管', photoIds: [] }] }, 'photos'],
    ['photos no longer asked after acceptance', { ...done, doneConfirmedAt: at, pay: null, photoItems: [{ id: 1, name: '水管', photoIds: [] }] }, 'wait'],
    ['claim returned', { ...done, claims: [claim] }, 'returned'],
    ['accepted with pay left', { ...done, doneConfirmedAt: at }, 'claim'],
    ['waiting for the designer to accept', done, 'wait'],
  ]
  it.each(cases)('%s', (_name, value, focus) => {
    expect(crewFocus(value, today)).toBe(focus)
  })

  it('says what a finished crew is waiting for', () => {
    expect(doneWaitText(done)).toBe('等設計師確認，現在可以先請款')
    expect(doneWaitText({ ...done, pay: null })).toBe('等設計師確認，現在不用做什麼')
    expect(doneWaitText({ ...done, doneConfirmedAt: at, claims: [{ ...claim, status: 'recorded' }] })).toBe('請款已送出，等設計師付款')
    expect(doneWaitText({ ...done, doneConfirmedAt: at, claims: [{ ...claim, status: 'paid' }] })).toBe('')
  })
})

describe('crewLayout', () => {
  const options = { started: false, tomorrow: false, payPending: false, nameKnown: true }
  const focuses: CrewFocus[] = ['confirm', 'drawing', 'pay', 'go', 'arrive', 'labor', 'finish', 'rework', 'leftover', 'punch', 'photos', 'returned', 'claim', 'wait']

  it.each(focuses)('puts holds first and lists every shared block once for %s', (focus) => {
    const layout = crewLayout(focus, options)
    expect(layout.slice(0, 2)).toEqual(['holds', 'rescheduleNotice'])
    expect(new Set(layout).size).toBe(layout.length)
    expect(layout).toEqual(expect.arrayContaining(['signer', 'handoffs', 'rules', 'standards', 'photos', 'pay', 'claims', 'issues', 'requests', 'neighbors', 'calendar', 'reschedule', 'finish']))
  })

  it('brings a changed outlet list up after the main action, and leaves it with the drawings otherwise', () => {
    expect(crewLayout('finish', { ...options, started: true, contentChanged: true }).slice(2, 7)).toEqual(['laborToday', 'finish', 'issueEntry', 'issues', 'contentUpdate'])
    const usual = crewLayout('go', options)
    expect(usual[usual.indexOf('drawings') + 1]).toBe('outlets')
    expect(usual.slice(usual.indexOf('drawings') + 2, usual.indexOf('drawings') + 6)).toEqual(['lights', 'doors', 'aircons', 'cabinets'])
  })

  it('offers more days right after reporting done once the last day is past', () => {
    expect(crewLayout('finish', { ...options, late: true }).slice(2, 7)).toEqual(['laborToday', 'finish', 'issueEntry', 'issues', 'reschedule'])
  })

  it('puts what changed after completion before everything else a finished crew reads', () => {
    expect(crewLayout('wait', { ...options, contentChanged: true, changedAfterDone: true, claim: 'claimNow' }).slice(2, 5)).toEqual(['contentUpdate', 'done', 'claimNow'])
    expect(doneWaitText({ ...done, contentUpdate: { seen: '', afterDone: true } })).toBe('')
  })

  it('asks for the name before the action only when it is unknown', () => {
    expect(crewLayout('confirm', { ...options, nameKnown: false }).slice(2, 4)).toEqual(['signer', 'confirm'])
    expect(crewLayout('confirm', options).slice(2, 5)).toEqual(['confirm', 'reschedule', 'signer'])
    expect(crewLayout('go', options).at(-1)).toBe('signer')
  })

  it('asks for the name before the defects only when it is unknown', () => {
    expect(crewDefectsFirst(true)).toEqual(['punch'])
    expect(crewDefectsFirst(false)).toEqual(['signer', 'punch'])
  })

  it('keeps the claim right after the most important task once done', () => {
    const doneStages: CrewFocus[] = ['rework', 'leftover', 'punch', 'photos', 'claim', 'wait']
    for (const focus of doneStages) {
      expect(crewLayout(focus, { ...options, claim: 'claimNow' })[3]).toBe('claimNow')
      expect(crewLayout(focus, { ...options, claim: 'returned' })[3]).toBe('returned')
    }
    expect(crewLayout('returned', { ...options, claim: 'returned' }).slice(2, 4)).toEqual(['returned', 'claims'])
  })

  it('offers a claim after completion only while something is left, and a returned one first', () => {
    expect(afterDoneClaim(crew)).toBeNull()
    expect(afterDoneClaim(done)).toBe('claimNow')
    expect(afterDoneClaim({ ...done, pay: { agreed: 60000, claimed: 60000, ack } })).toBeNull()
    expect(afterDoneClaim({ ...done, claims: [claim] })).toBe('returned')
  })

  it('keeps pay that still needs a yes right after the action', () => {
    expect(crewLayout('finish', { ...options, started: true, payPending: true }).slice(2, 7)).toEqual(['laborToday', 'finish', 'issueEntry', 'issues', 'pay'])
  })
})
