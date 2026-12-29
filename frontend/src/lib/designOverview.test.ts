import { describe, expect, it } from 'vitest'
import type { Case, DesignOverview, DesignStage, OpenFinalItem } from '../api/types.ts'
import { designRows } from './designOverview.ts'

const today = '2026-12-24'
const signed = { at: '2026-12-01T00:00:00Z', by: '林小姐' }

const blank: DesignOverview = {
  firstMeeting: { asked: 17, settled: 0, answered: 0 },
  final: { open: [], unsigned: [], settled: [], absent: ['needs', 'proposal', 'drawings', 'selections', 'outlets', 'cabinets', 'sizes'] },
  nextVisit: null,
  meetings: 0,
  meetingsWaiting: 0,
  agreement: null,
  steps: { total: 0, finished: 0 },
  measuredSpaces: 0,
  surfaceSpaces: 0,
  surfaceSpacesUnchosen: 0,
  furnishings: { total: 0, ready: 0, needsStyle: 0 },
  spaces: 0,
}

const caseOf = (summary: Partial<Case['summary']> = {}, extra: Partial<Case> = {}) => ({ id: 7, archivedAt: null, acceptedAt: null, summary: { confirmedQuoteTotal: 0, ...summary }, ...extra }) as Case

const open = (gap: Partial<OpenFinalItem> & Pick<OpenFinalItem, 'kind'>): OpenFinalItem => ({ crew: null, ...gap })

function states(overview: Partial<DesignOverview>, summary: Partial<Case['summary']> = {}, unsaved = false) {
  const rows = designRows(caseOf(summary), { ...blank, ...overview }, today, unsaved).flatMap((group) => group.rows)
  return Object.fromEntries(rows.map(({ key, text, mark }) => [key, `${mark}:${text}`]))
}

function nextRows(designStage: DesignStage | null) {
  const rows = designRows(caseOf({}, { designStage }), blank, today, false).flatMap((group) => group.rows)
  return rows.flatMap(({ key, next }) => (next ? [[key, next.text]] : []))
}

const final = (change: Partial<DesignOverview['final']>) => ({ final: { ...blank.final, absent: [], ...change } })

describe('design overview', () => {
  it.each([
    [{ asked: 17, settled: 0, answered: 0 }, 'none:還沒問'],
    [{ asked: 18, settled: 13, answered: 12 }, 'started:答了 12 題'],
    [{ asked: 18, settled: 18, answered: 15 }, 'done:都問過了'],
    [{ asked: 18, settled: 13, answered: 12, done: true }, 'done:已整理成需求'],
  ])('says how far the first meeting questions are (%j)', (firstMeeting, state) => {
    expect(states({ firstMeeting })['first-meeting']).toBe(state)
  })

  it('lists the design work in the order it happens, each row leading to its screen', () => {
    const groups = designRows(caseOf(), null, today, false)
    expect(groups.map(({ title, rows }) => [title, ...rows.map((row) => row.title)])).toEqual([
      ['見面與約定', '第一次見面要問的', '見面與會議紀錄', '設計委託', '設計時程'],
      ['需求與提案', '需求清單', '丈量尺寸', '設計提案'],
      ['圖面與定案', '空間總覽', '圖面', '選材', '面材表', '軟裝採購', '開關插座表', '燈具表', '室內門表', '冷氣配置表', '櫃體表', '定案總覽'],
    ])
    expect(groups.flatMap(({ rows }) => rows.map(({ opens }) => Object.values(opens)[0]))).toEqual([
      '/cases/7/first-meeting', 'meetings', 'design-agreement', 'design-steps', '/cases/7/needs', '/cases/7/measurements', 'proposals',
      '/cases/7/spaces', 'documents', 'selections', '/cases/7/surfaces', '/cases/7/furnishings', '/cases/7/outlets', '/cases/7/lights', '/cases/7/doors', '/cases/7/aircons', '/cases/7/cabinets', '/cases/7/final',
    ])
  })

  it('drops the first meeting questions once the quote is signed or the case is archived', () => {
    const first = (caseData: Case) => designRows(caseData, blank, today, false)[0].rows[0].key
    expect([first(caseOf({ confirmedQuoteTotal: 5 })), first(caseOf({}, { archivedAt: '2026-12-01T00:00:00Z' }))]).toEqual(['meetings', 'meetings'])
  })

  it('leaves every row unmarked for a new case', () => {
    expect(Object.values(states({})).every((state) => state.startsWith('none:'))).toBe(true)
  })

  it.each([
    [{ kind: 'needs' }, 'started:還沒傳給業主'],
    [{ kind: 'needs', sent: true }, 'waiting:等業主確認'],
    [{ kind: 'needs', edited: true }, 'act:改過還沒傳'],
    [{ kind: 'needs', asked: true }, 'act:業主請你修改'],
  ] as const)('tells how far a list is: %j', (gap, state) => {
    expect(states(final({ open: [open(gap)] })).needs).toBe(state)
  })

  it('tells what waits for the client apart from what waits for the designer', () => {
    const chosen = (sent: boolean) => states(final({ open: [open({ kind: 'selections', names: ['主浴 壁磚'], sent })] })).selections
    expect([chosen(true), chosen(false)]).toEqual(['waiting:1 項沒定', 'started:1 項沒定'])
    expect(states({ meetings: 1, meetingsWaiting: 1 }).meetings).toBe('waiting:1 份等業主確認')
    expect(states(final({ open: [open({ kind: 'proposal', sent: true })] })).proposals).toBe('waiting:等業主選')
  })

  it.each([
    [{ key: 'meet' }, 'meetings', '約見面'],
    [{ key: 'meet', on: '2026-12-28', unsent: true }, 'meetings', '把見面時間傳給業主'],
    [{ key: 'meet', on: '2026-12-28' }, 'first-meeting', '12/28 見面，看要問的問題'],
    [{ key: 'estimate' }, 'estimate', '抓概算'],
    [{ key: 'agreement' }, 'agreement', '準備設計委託單'],
    [{ key: 'measure' }, 'measurements', '丈量現場'],
    [{ key: 'needs' }, 'needs', '整理需求清單'],
    [{ key: 'proposal', state: 'asked' }, 'proposals', '照業主的意見改設計提案'],
    [{ key: 'choices' }, 'final', '定插座、櫃體和選材'],
  ] as const)('puts the next step of the design stage on its own row (%j)', (step, row, text) => {
    expect(nextRows({ steps: [{ state: 'todo', ...step }], next: step.key })).toEqual([[row, text]])
  })

  it('has no next row while quoting, after the design stage, or when nothing is left for the designer', () => {
    const quote: DesignStage = { steps: [{ key: 'quote', state: 'todo' }], next: 'quote' }
    expect([quote, null, { steps: [{ key: 'needs', state: 'waiting' }] } as DesignStage, { ...quote, dismissed: true }].map(nextRows)).toEqual([[], [], [], []])
  })

  it('puts what the client added above the state of the list', () => {
    expect(states(final({ open: [open({ kind: 'outlets', sent: true })] }), { outletsToReview: 2 }).outlets).toBe('act:2 項等你看過')
    expect(states(final({ settled: [{ kind: 'cabinets', records: [{ id: 0, title: '', ...signed }] }] })).cabinets).toBe('done:業主已確認')
  })

  it('tells about proposals, drawings and selections by what is still open', () => {
    const shown = states(final({ open: [open({ kind: 'proposal', id: 6, asked: true }), open({ kind: 'drawing', id: 3, sent: true }), open({ kind: 'selections', names: ['主浴 壁磚', '主浴 地磚'] })] }))
    expect([shown.proposals, shown.drawings, shown.selections, shown.final]).toEqual(['act:業主請你修改', 'waiting:1 份等業主簽名', 'started:2 項沒定', 'started:還有 3 件沒定'])
    const settled = states(final({ settled: [{ kind: 'proposal', records: [{ id: 6, title: '', ...signed }] }, { kind: 'drawings', records: [{ id: 3, title: '', ...signed }] }, { kind: 'selections', records: [{ id: 8, title: '', ...signed }] }] }))
    expect([settled.proposals, settled.drawings, settled.selections, settled.final]).toEqual(['done:業主已選定', 'done:1 份已簽名', 'done:1 項都定了', 'done:都定案了'])
    expect(states(final({ unsigned: [{ id: 1, title: '平面圖' }] })).drawings).toBe('started:1 份')
  })

  it('puts what must be ordered or chased above the open selections', () => {
    const due = { name: '門檻', trade: '泥作', crewStartsOn: '2026-12-28', orderBy: '' }
    expect(states({}, { selectionsToOrder: [due] as never }).selections).toBe('act:1 項該下訂')
    expect(states({}, { materialOrdersLate: 1, clientItemsDue: 2 }).selections).toBe('act:1 項到貨要追')
    expect(states({}, { selectionsToRedo: 1 }).selections).toBe('act:1 項要再找')
  })

  it('tells about the agreement, meetings, steps and measured spaces', () => {
    expect(states({ agreement: { status: 'sent' } }).agreement).toBe('waiting:等業主簽名')
    expect(states({ agreement: { status: 'sent', expired: true } }).agreement).toBe('act:已過期')
    expect(states({ agreement: { status: 'sent' } }, { openAgreementQuestions: 1 }).agreement).toBe('act:業主有 1 則提問')
    expect(states({ nextVisit: { startsOn: '2026-12-27', startsAt: '14:00', title: '看提案' } }, { openMeetingQuestions: 2 }).meetings).toBe('act:業主有 2 則提問')
    expect(states(final({ open: [open({ kind: 'drawing', id: 3, sent: true })] }), { openDrawingQuestions: 1 }).drawings).toBe('act:業主有 1 則提問')
    expect(states({ nextVisit: { startsOn: '2026-12-27', startsAt: '14:00', title: '看提案' }, meetings: 2 }).meetings).toBe('started:12/27 看提案')
    expect(states({ meetings: 2 }).meetings).toBe('done:2 份紀錄')
    expect(states({ steps: { total: 5, finished: 2, nextName: '平面配置', nextOn: '2026-12-23' } }).steps).toBe('act:12/23 平面配置，過了')
    expect(states({ steps: { total: 5, finished: 5 } }).steps).toBe('done:5 步都完成')
    expect(states({ measuredSpaces: 7, spaces: 16 })).toMatchObject({ measurements: 'done:7 個空間', spaces: 'started:16 個空間' })
    expect(states({ measuredSpaces: 7 }, {}, true).measurements).toBe('act:這台裝置有沒儲存的')
  })

  it.each([
    [{ surfaceSpaces: 0, surfaceSpacesUnchosen: 0 }, 'none:還沒開始'],
    [{ surfaceSpaces: 0, surfaceSpacesUnchosen: 7 }, 'none:7 間還沒選'],
    [{ surfaceSpaces: 7, surfaceSpacesUnchosen: 7 }, 'started:7 間還沒選完'],
    [{ surfaceSpaces: 7, surfaceSpacesUnchosen: 4 }, 'started:4 間還沒選完'],
    [{ surfaceSpaces: 7, surfaceSpacesUnchosen: 0 }, 'done:7 個空間都選了'],
  ])('ticks the surface schedule only once every room is chosen (%j)', (rooms, state) => {
    expect(states({ measuredSpaces: 7, ...rooms }).surfaces).toBe(state)
  })

  it.each([
    [{ total: 0, ready: 0, needsStyle: 0 }, 'none:還沒列'],
    [{ total: 6, ready: 0, needsStyle: 4 }, 'started:6 項，4 項沒定'],
    [{ total: 6, ready: 2, needsStyle: 0 }, 'started:2/6 項到了'],
    [{ total: 6, ready: 6, needsStyle: 0 }, 'done:6 項都到了'],
  ])('ticks the furnishings only once everything is there (%j)', (furnishings, state) => {
    expect(states({ furnishings }).furnishings).toBe(state)
  })
})
