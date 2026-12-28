import { describe, expect, it } from 'vitest'
import { answersToDrop, endsLogin, isAppPage, isKeptAnswer, isKeptPhoto, limits, photosToDrop, taipeiMinute, withoutCosts } from './rules.ts'
import { needsNetwork } from './pages.ts'

const now = Date.parse('2026-12-24T06:05:00Z')
const minutesAgo = (minutes: number) => taipeiMinute(now - minutes * 60_000)

describe('what may be kept on the phone', () => {
  it.each(['/api/cases', '/api/cases/12', '/api/cases/12/schedule', '/api/cases/12/outlets', '/api/cases/12/site-visit', '/api/cases/12/showroom-trip', '/api/crew-contacts', '/api/away-periods', '/api/appointments?from=2026-12-24&to=2026-12-24'])('keeps %s', (path) => {
    expect(isKeptAnswer(path)).toBe(true)
  })

  it.each([
    '/api/cases?archived=true',
    '/api/cases/12/quotes',
    '/api/cases/12/payments',
    '/api/cases/12/expenses',
    '/api/cases/12/profit',
    '/api/cases/12/crew-claims',
    '/api/cases/12/estimates',
    '/api/cases/12/export',
    '/api/payables/due',
    '/api/receivables',
    '/api/studio',
    '/api/leads',
    '/api/auth/me',
    '/api/share/abc',
    '/api/share/cases/12',
    '/api/backup',
  ])('never keeps %s', (path) => {
    expect(isKeptAnswer(path)).toBe(false)
  })

  it('keeps small photos only', () => {
    expect(isKeptPhoto('/api/photos/7?size=thumb')).toBe(true)
    for (const path of ['/api/photos/7', '/api/photos/7?size=screen', '/api/share/abc/photos/7?size=thumb', '/api/documents/7/file?size=thumb']) {
      expect(isKeptPhoto(path)).toBe(false)
    }
  })

  it('drops costs and the client’s invoice details, and leaves what a site visit needs', () => {
    const kept = { id: 1, clientPhone: '0912', summary: { contractTotal: 9 } }
    const answer = [{ ...kept, invoiceInfo: { taxId: '1' }, summary: { ...kept.summary, expenseTotal: 5, profitDrop: { from: 1 }, unpaidLabor: 1, unpaidLaborAmount: 3, unpaidLaborScheduleId: 4, payablesDue: 1, payablesDueAmount: 2, payablesDueOn: 'x' }, orderedFrom: '大地', seenAtShop: { vendor: '大地' } }]
    expect(JSON.parse(withoutCosts(JSON.stringify(answer)))).toEqual([kept])
  })
})

describe('which pages the worker opens', () => {
  it('leaves client links, the API and files alone', () => {
    expect(['/', '/cases/3', '/studio'].every(isAppPage)).toBe(true)
    expect(['/s/token', '/s', '/api/export', '/assets/x.js', '/favicon.svg'].some(isAppPage)).toBe(false)
  })

  it('asks for a connection on pages whose data is not kept', () => {
    expect(['/', '/cases/3', '/cases/3/', '/cases/new', '/cases/3/outlets', '/cases/3/site-logs/new', '/cases/3/spots/2/shoot', '/cases/3/site-visit', '/cases/3/showroom', '/site-visit', '/crews'].some(needsNetwork)).toBe(false)
    expect(['/money', '/quotes/3', '/cases/3/edit', '/cases/3/site-logs/9/edit', '/crews/4', '/catalog', '/cases/3/outletsx'].every(needsNetwork)).toBe(true)
  })

  it('recognises every call that starts or ends a login', () => {
    expect(['/api/auth/login', '/api/auth/logout', '/api/auth/logout-all'].every(endsLogin)).toBe(true)
    expect(endsLogin('/api/auth/me')).toBe(false)
  })
})

describe('how much is kept', () => {
  it('writes the time in Taipei', () => {
    expect(taipeiMinute(now)).toBe('2026-12-24T14:05')
  })

  it('drops answers after seven days and cases beyond the eight read last', () => {
    const cases = Array.from({ length: limits.cases + 2 }, (_, index) => ({ path: `/api/cases/${index + 1}`, at: minutesAgo(index) }))
    const old = { path: '/api/crew-contacts', at: minutesAgo(limits.days * 24 * 60 + 1) }
    const reread = { path: '/api/cases/9/todos', at: minutesAgo(0) }
    expect(answersToDrop([...cases, old, reread, { path: '/api/cases', at: minutesAgo(9) }], now)).toEqual(['/api/cases/8', '/api/cases/10', '/api/crew-contacts'])
  })

  it('drops the oldest photos beyond the limit', () => {
    const photos = Array.from({ length: limits.photos + 1 }, (_, index) => ({ path: `/api/photos/${index}?size=thumb`, at: minutesAgo(index) }))
    expect(photosToDrop(photos, now)).toEqual([`/api/photos/${limits.photos}?size=thumb`])
  })
})
