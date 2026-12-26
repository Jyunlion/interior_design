import { describe, expect, it } from 'vitest'
import type { CaseEvent } from '../api/caseHistory.ts'
import { byDay, chosenFilter, documentPath, followUpText, inFilter, linesFirst, searchedEvents } from './caseHistory.ts'

const eventOf = (key: string, change: Partial<CaseEvent>): CaseEvent => ({ key, kind: 'sent', at: '2026-12-01T02:00:00Z', who: '設計師', what: '送出第 1 版報價', subject: '第 1 版報價', ...change })

const signed = eventOf('signed', { kind: 'confirmed', who: '王太太', what: '簽名同意第 1 版報價', at: '2026-12-02T16:30:00Z', amount: 500000, lines: [{ text: '木作 系統櫃，1 式', amount: 500000 }, { text: '油漆，30 坪', amount: 60000 }] })
const crew = eventOf('crew', { kind: 'date_confirmed', who: '水電師傅', crewName: '阿明', what: '確認進場日期', privateNote: '早上八點到' })
const events = [signed, crew, eventOf('sent', {})]

const keysOf = (found: CaseEvent[]) => found.map(({ key }) => key)

describe('case history', () => {
  it('starts on what the client agreed to, or on everything when nothing was agreed', () => {
    expect(chosenFilter(null, events)).toBe('confirm')
    expect(chosenFilter(null, [crew])).toBe('all')
    expect(chosenFilter('dates', events)).toBe('dates')
    expect(chosenFilter('nonsense', events)).toBe('confirm')
    expect(keysOf(inFilter(events, 'dates'))).toEqual(['crew'])
  })

  it('finds rows by item, person, amount and Taipei date, with every word needed', () => {
    expect(keysOf(searchedEvents(events, '系統櫃 王太太'))).toEqual(['signed'])
    expect(keysOf(searchedEvents(events, '500,000'))).toEqual(['signed'])
    expect(keysOf(searchedEvents(events, '500000'))).toEqual(['signed'])
    expect(keysOf(searchedEvents(events, '2026/12/3'))).toEqual(['signed'])
    expect(keysOf(searchedEvents(events, '阿明'))).toEqual(['crew'])
    expect(searchedEvents(events, '系統櫃 阿明')).toEqual([])
    expect(searchedEvents(events, '  ')).toEqual(events)
  })

  it('puts the lines that match first', () => {
    expect(linesFirst(signed, '油漆').found.map(({ text }) => text)).toEqual(['油漆，30 坪'])
    expect(linesFirst(signed, '').found).toEqual([])
  })

  it('groups by the day in Taiwan', () => {
    expect(byDay(events).map(({ day, events: rows }) => [day, rows.length])).toEqual([['2026-12-03', 1], ['2026-12-01', 2]])
  })

  it('tells how often a link was opened only when it was opened again', () => {
    expect(followUpText(eventOf('once', { kind: 'opened', times: 1, lastAt: '2026-12-01T02:00:00Z' }))).toBe('')
    expect(followUpText(eventOf('twice', { kind: 'opened', times: 2, lastAt: '2026-12-01T04:00:00Z' }))).toMatch(/^共打開 2 次，最近 /)
  })

  it('links to the document, or nowhere when it is gone', () => {
    expect(documentPath(eventOf('gone', {}), 5)).toBe('')
    expect(documentPath(eventOf('order', { document: { kind: 'change_order', id: 7 } }), 5)).toBe('/change-orders/7')
    expect(documentPath(eventOf('needs', { document: { kind: 'needs', id: 0 } }), 5)).toBe('/cases/5/needs')
  })
})
