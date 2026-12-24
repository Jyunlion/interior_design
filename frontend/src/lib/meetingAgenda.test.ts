import { describe, expect, it } from 'vitest'
import type { AgendaLine } from '../api/types.ts'
import { listBackPath } from './listEntry.ts'
import { agendaBackPath, agendaGroups, agendaMessage, firstAgendaView, lineDetail, lineScreen, meetsSoon, withTyped } from './meetingAgenda.ts'

const today = '2026-12-23'
const line = (change: Partial<AgendaLine>): AgendaLine => ({ key: 'k', kind: 'own', title: '沙發', crew: null, forClient: false, outcome: '', decision: '', picked: false, ...change })

describe('meeting agenda', () => {
  it('says why a line is open and which crew needs it', () => {
    const crew = { assignmentId: 1, trade: '水電', startsOn: '2026-12-28' }
    expect(lineDetail(line({ kind: 'cabinets', gap: { kind: 'cabinets', asked: true }, crew }), today)).toBe('業主請你修改・水電 12/28（一）進場')
    expect(lineDetail(line({ kind: 'selections', gap: { kind: 'selections', sent: true }, dueOn: '2026-12-30' }), today)).toBe('業主還沒選・12/30（三）前要決定')
    expect(lineDetail(line({ kind: 'drawings', gap: { kind: 'drawing', sent: true }, deferred: true, lastNote: '再量一次' }), today)).toBe('上次說下次再談：再量一次・業主還沒簽')
    expect(lineDetail(line({ kind: 'request', source: 'quote' }), today)).toBe('業主問報價單')
    expect(lineDetail(line({ kind: 'need', title: '廚房 洗碗機' }), today)).toBe('「一定要」，還沒安排')
    expect(lineDetail(line({ kind: 'need', title: '廚房 不要開放式' }), today)).toBe('業主不要，還沒避開')
    expect(lineDetail(line({}), today)).toBe('')
  })

  it('takes what the questionnaire left open to the screen that holds the answer', () => {
    const asked = (key: string) => line({ key: `intake:${key}`, kind: 'intake' })
    expect(lineDetail(asked('budget'), today)).toBe('問卷')
    expect(['budget', 'finish', 'house', 'spaces'].map((key) => lineScreen(7, asked(key))?.to)).toEqual(['/cases/7/edit', '/cases/7/edit', undefined, '/cases/7/needs?via=agenda'])
  })

  it('opens the screen where the decision is recorded', () => {
    expect(lineScreen(7, line({ kind: 'need', id: 3 }))?.to).toBe('/cases/7/needs?via=agenda')
    expect(lineScreen(7, line({ kind: 'quote', id: 3 }))?.to).toBe('/quotes/3')
    expect(lineScreen(7, line({ kind: 'request', id: 3 }))?.to).toBe('/cases/7?tab=changes')
    expect(lineScreen(7, line({ kind: 'own', closed: true }))).toBeNull()
    expect(listBackPath(new URLSearchParams('via=agenda'), 7)).toBe('/cases/7/agenda')
    expect(agendaBackPath(new URLSearchParams('from=home'), 7)).toBe('/')
  })

  it('writes the LINE text with the meeting time and only the given titles', () => {
    const text = agendaMessage({ name: '王宅', clientName: '林太太' }, { title: '選材', startsOn: '2026-12-24', startsAt: '14:00' }, ['開關插座表', '主浴 壁磚'], today)
    expect(text).toBe('林太太您好，「王宅」明天 12/24（四） 14:00見面想跟您談這幾件事：\n1. 開關插座表\n2. 主浴 壁磚\n您有別的想談，直接回我就好。')
    expect(agendaMessage({ name: '王宅', clientName: '' }, null, ['沙發'], today)).toContain('「王宅」這次見面想跟您談')
  })

  it('counts a typed line as talked, and keeps one that was put off', () => {
    expect(withTyped(line({}), '換').outcome).toBe('talked')
    expect(withTyped(line({}), ' ').outcome).toBe('')
    expect(withTyped(line({ outcome: 'later' }), '再量').outcome).toBe('later')
  })

  it('puts like with like, the client’s own questions first and her own lines last', () => {
    const lines = [
      line({ key: 'own' }),
      line({ key: 'tile', kind: 'selections', gap: { kind: 'selections' } }),
      line({ key: 'price', kind: 'selections', gap: { kind: 'selection_price' } }),
      line({ key: 'quote', kind: 'quote' }),
      line({ key: 'price2', kind: 'selections', gap: { kind: 'selection_price' } }),
      line({ key: 'later', kind: 'selections', gap: { kind: 'selections' }, deferred: true }),
      line({ key: 'talked', kind: 'outlets', talked: true }),
      line({ key: 'asked', kind: 'request' }),
      line({ key: 'intake:budget', kind: 'intake' }),
    ]
    expect(agendaGroups(lines).map(({ key, lines: grouped }) => [key, grouped.map((each) => each.key).join(' ')])).toEqual([
      ['asked', 'asked'],
      ['unfinished', 'later'],
      ['intake', 'intake:budget'],
      ['selections', 'tile'],
      ['prices', 'price price2'],
      ['documents', 'quote'],
      ['talked', 'talked'],
      ['own', 'own'],
    ])
  })

  it('opens on the notes once something was discussed', () => {
    expect(firstAgendaView([line({ picked: true })])).toBe('pick')
    expect(firstAgendaView([line({ picked: false, outcome: 'talked' })])).toBe('pick')
    expect(firstAgendaView([line({ picked: true, outcome: 'later' })])).toBe('record')
  })

  it('offers to prepare only for today and tomorrow', () => {
    expect(['2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', undefined].map((day) => meetsSoon(day, today))).toEqual([false, true, true, false, false])
  })
})
