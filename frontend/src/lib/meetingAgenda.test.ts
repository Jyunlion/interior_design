import { describe, expect, it } from 'vitest'
import type { AgendaLine } from '../api/types.ts'
import { caseTabBack, keepAgenda, meetsSoon } from './agendaPath.ts'
import { listBackPath } from './listEntry.ts'
import { agendaBackPath, agendaGroups, choosable, firstAgendaView, lineDetail, lineInShort, lineResult, lineScreen, talkGroups, withOutcome, withTyped } from './meetingAgenda.ts'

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
    expect(lineDetail(line({ kind: 'need', title: '客廳 不要電視牆，放大餐桌' }), today)).toBe('「一定要」，還沒安排')
    expect(lineDetail(line({}), today)).toBe('')
  })

  it('takes what the questionnaire left open to the screen that holds the answer', () => {
    const caseData = '/cases/7/edit?return=%2Fcases%2F7%2Fagenda%3Fview%3Drecord'
    const asked = (key: string) => line({ key: `intake:${key}`, kind: 'intake' })
    expect(lineDetail(asked('budget'), today)).toBe('問卷要追問')
    expect(['budget', 'finish', 'house', 'spaces'].map((key) => lineScreen(7, asked(key))?.to)).toEqual([caseData, `${caseData}#case-dates`, undefined, '/cases/7/needs?via=agenda'])
  })

  it('opens the screen where the decision is recorded', () => {
    expect(lineScreen(7, line({ kind: 'need', id: 3 }))?.to).toBe('/cases/7/needs?via=agenda')
    expect(lineScreen(7, line({ kind: 'quote', id: 3 }))?.to).toBe('/quotes/3?via=agenda')
    expect(lineScreen(7, line({ kind: 'change_orders', id: 4 }))?.to).toBe('/change-orders/4?via=agenda')
    expect(lineScreen(7, line({ kind: 'proposal', id: 5 }))?.to).toBe('/proposals/5?via=agenda')
    expect(lineScreen(7, line({ kind: 'design_agreement', id: 6 }))?.to).toBe('/design-agreements/6?via=agenda')
    expect(lineScreen(7, line({ kind: 'request', id: 3 }))?.to).toBe('/cases/7?tab=changes&via=agenda')
    expect(lineScreen(7, line({ kind: 'own', closed: true }))).toBeNull()
    expect(listBackPath(new URLSearchParams('via=agenda'), 7)).toBe('/cases/7/agenda?view=record')
    expect(agendaBackPath(new URLSearchParams('from=home'), 7)).toBe('/')
  })

  it('goes back to the agenda from a document opened there, also after moving to its next version', () => {
    const [fromAgenda, fromCase] = [new URLSearchParams('case=7&via=agenda'), new URLSearchParams('case=7')]
    expect(caseTabBack(fromAgenda, 7, 'quotes')).toBe('/cases/7/agenda?view=record')
    expect(caseTabBack(fromCase, 7, 'quotes')).toBe('/cases/7?tab=quotes')
    expect(keepAgenda('/quotes/9?case=7', fromAgenda)).toBe('/quotes/9?case=7&via=agenda')
    expect(keepAgenda('/proposals/9', fromAgenda)).toBe('/proposals/9?via=agenda')
    expect(keepAgenda('/proposals/9', fromCase)).toBe('/proposals/9')
  })

  it('counts a typed line as talked, and keeps one that was put off', () => {
    expect(withTyped(line({}), '換').outcome).toBe('talked')
    expect(withTyped(line({}), ' ').outcome).toBe('')
    expect(withTyped(line({ outcome: 'later' }), '再量').outcome).toBe('later')
  })

  it('never drops typed text when a state is tapped again', () => {
    expect(withOutcome(line({ outcome: 'talked' }), 'talked').outcome).toBe('')
    expect(withOutcome(line({ outcome: 'talked', decision: '換布沙發' }), 'talked')).toMatchObject({ outcome: 'talked', decision: '換布沙發' })
    expect(withOutcome(line({ outcome: 'talked', inPersonAt: '2026-12-23T06:00:00Z' }), 'talked').outcome).toBe('talked')
    expect(withOutcome(line({ outcome: 'talked', decision: '換' }), 'later')).toMatchObject({ outcome: 'later', decision: '換' })
    expect(firstAgendaView([line({ picked: true, decision: '換' })])).toBe('record')
  })

  it('says in one line what a material is about and what came out of it', () => {
    const options = [{ id: 1, spec: '亮面白', priceDelta: null, photoIds: [] }, { id: 2, spec: '霧面灰', priceDelta: 0, photoIds: [], chosen: true }]
    const open = line({ kind: 'selections', gap: { kind: 'selections', sent: true }, dueOn: '2026-12-30', options: options.map((option) => ({ ...option, chosen: false })) })
    const chosen = line({ kind: 'selections', closed: true, inPersonAt: '2026-12-23T06:00:00Z', inPersonUndo: true, outcome: 'talked', options })
    expect(lineInShort(open, today)).toBe('2 款・12/30（三）前要決定')
    expect([open, chosen, { ...chosen, inPersonUndo: false }, line({ options: [options[1]] })].map(choosable)).toEqual([true, true, false, false])
    expect(lineResult(chosen)).toBe('霧面灰')
    expect(lineResult({ ...chosen, decision: '貼到頂' })).toBe('霧面灰，貼到頂')
    expect(lineResult(line({ outcome: 'talked' }))).toBe('談過了，還沒有決定')
    expect(lineResult(line({ outcome: 'later', decision: '量尺寸' }))).toBe('下次再談：量尺寸')
    expect(lineScreen(7, chosen)?.to).toBe('/cases/7?tab=selections&via=agenda')
    expect(lineDetail(chosen, today)).toBe('當面選定')
  })

  it('keeps one kind together while talking, in the order she set', () => {
    const lines = [
      line({ key: 'outlets', kind: 'outlets' }),
      line({ key: 'tile', kind: 'selections', gap: { kind: 'selections' }, deferred: true }),
      line({ key: 'need', kind: 'need' }),
      line({ key: 'floor', kind: 'selections', closed: true }),
      line({ key: 'needs', kind: 'needs', talked: true }),
      line({ key: 'promise', kind: 'promise' }),
    ]
    expect(talkGroups(lines).map(({ label, lines: grouped }) => [label, grouped.map(({ key }) => key).join(' ')])).toEqual([
      ['清單與尺寸', 'outlets needs'],
      ['建材', 'tile floor'],
      ['需求', 'need'],
      ['上次沒談完的', 'promise'],
    ])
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
