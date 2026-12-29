import { describe, expect, it } from 'vitest'
import type { CaseSummary, CrewReadiness, ReadinessGap } from '../api/types.ts'
import { homeReadiness, readinessCaseList, readinessDetail, readinessPath } from './crewReadiness.ts'
import { nothingMissingText, readinessGapText } from './readinessGaps.ts'

const today = '2026-12-21'

function crew(startsOn: string, gaps: ReadinessGap[], assignmentId = 5): CrewReadiness {
  return { assignmentId, trade: '泥作', startsOn, gaps }
}

function summary(crewReadiness: CrewReadiness[], extra: Partial<CaseSummary> = {}): CaseSummary {
  return { crewReadiness, ...extra } as CaseSummary
}

describe('homeReadiness', () => {
  it('leaves out what other home rows already say: waiting issues and crews that have not reported done', () => {
    const gaps: ReadinessGap[] = [{ kind: 'issue', id: 1 }, { kind: 'unreported', id: 3, trade: '水電', dueOn: '2026-12-18' }]
    expect(homeReadiness(summary([crew('2026-12-24', gaps)], { delayRisks: [{ kind: 'unreported', assignmentId: 3 }] }), today)).toEqual([])
    expect(homeReadiness(summary([crew('2026-12-24', gaps)]), today)).toEqual([crew('2026-12-24', [gaps[1]])])
  })

  it('asks for the crew confirmation only two to three days ahead, once the link was sent', () => {
    const waiting: ReadinessGap[] = [{ kind: 'crew', sent: true }]
    const counted = (startsOn: string, gaps = waiting, elsewhere?: Set<number>) => homeReadiness(summary([crew(startsOn, gaps)]), today, elsewhere).length
    expect(['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25'].map((day) => counted(day))).toEqual([0, 0, 1, 1, 0])
    expect(counted('2026-12-23', [{ kind: 'crew' }])).toBe(0)
    expect(counted('2026-12-23', waiting, new Set([5]))).toBe(0)
  })
})

describe('nothingMissingText', () => {
  const ready = (id: number, startsOn: string, confirmedAt: string | null = '2026-12-20T02:00:00Z') => ({ id, startsOn, confirmedAt, doneAt: null })
  const say = (assignments: ReturnType<typeof ready>[], readiness: CrewReadiness[] = [], dates = {}) =>
    nothingMissingText({ archivedAt: null, acceptedAt: null, ...dates, summary: summary(readiness) }, assignments, today)
  const checked = '師傅都確認了，沒有查到還缺的選材、材料、圖面、開關插座表或照片。'

  it('speaks for every crew not started, or only for the coming week when a later one lacks something', () => {
    const crews = [ready(5, '2026-12-24'), ready(6, '2026-12-29')]
    expect(say(crews)).toBe(`還沒進場的 2 組：${checked}`)
    expect(say(crews, [crew('2026-12-29', [{ kind: 'drawing' }], 6)])).toBe(`7 天內進場的 1 組：${checked}`)
  })

  it('stays silent when something is missing, nobody is coming or the case is over', () => {
    expect(say([ready(5, '2026-12-24')], [crew('2026-12-24', [{ kind: 'drawing' }])])).toBe('')
    expect(say([ready(5, '2026-12-24', null)])).toBe('')
    expect(say([ready(5, '2026-12-20')])).toBe('')
    expect(say([])).toBe('')
    expect(say([ready(5, '2026-12-24')], [], { acceptedAt: '2026-12-21T02:00:00Z' })).toBe('')
  })
})

describe('readiness texts', () => {
  it('counts the drawings nobody uploaded apart from the ones waiting for a signature', () => {
    const gaps: ReadinessGap[] = [{ kind: 'drawing_missing', names: ['水電開關插座圖', '天花燈具圖'] }, { kind: 'drawing', id: 2, names: ['平面圖 第 1 版'] }]
    expect(readinessDetail([crew('2026-12-24', gaps)])).toBe('泥作 12/24（四）進場，還缺 水電開關插座圖、天花燈具圖、1 份圖面簽名')
    expect(readinessGapText(gaps[0], '2026-12-24', today)).toBe('還沒有圖：水電開關插座圖、天花燈具圖')
  })

  it('names the late material of a later crew beside the drawings, so one gap never hides another', () => {
    const wiring = crew('2026-12-21', [{ kind: 'drawing_missing', names: ['水電開關插座圖'] }])
    const tiling = crew('2026-12-23', [{ kind: 'drawing_missing', names: ['地坪磁磚計畫圖'] }, { kind: 'material', id: 1, names: ['30×60 霧面灰壁磚'], dueOn: '2026-12-20' }], 6)
    expect(readinessDetail([{ ...wiring, trade: '水電' }, tiling])).toBe('水電 12/21（一）進場，還缺 水電開關插座圖（泥作缺地坪磁磚計畫圖、30×60 霧面灰壁磚）')
    expect(readinessDetail([crew('2026-12-23', [{ kind: 'material', id: 1, names: ['壁磚'] }, { kind: 'material', id: 2, names: ['地磚'] }])])).toContain('還缺 壁磚等 2 項材料')
  })

  it('names the drawings every other crew misses in the same line', () => {
    const missing = (...names: string[]): ReadinessGap[] => [{ kind: 'drawing_missing', names }]
    expect(readinessDetail([crew('2026-12-24', missing('A', 'B', 'C', 'D')), { ...crew('2026-12-25', missing('木作立面圖'), 6), trade: '木作' }, crew('2026-12-26', [{ kind: 'drawing', id: 1 }], 7)])).toBe('泥作 12/24（四）進場，還缺 A、B、C等 4 張圖（木作缺木作立面圖；另有 1 組）')
  })

  it('sums up the first crew and counts the others', () => {
    const gaps: ReadinessGap[] = [
      { kind: 'selections', names: ['浴室 壁磚', '門檻'], sent: true }, { kind: 'material', id: 1, names: ['地磚'] }, { kind: 'drawing', id: 2 },
      { kind: 'rework', id: 3, trade: '水電' }, { kind: 'crew', sent: true },
    ]
    expect(readinessDetail([crew('2026-12-24', gaps)])).toBe('泥作 12/24（四）進場，還缺 地磚、2 項選材、1 份圖面簽名、水電補做、師傅確認')
    expect(readinessDetail([crew('2026-12-24', [gaps[1]]), crew('2026-12-28', gaps, 6)])).toBe('泥作 12/24（四）進場，還缺 地磚（泥作缺地磚）')
  })

  it('lists the cases whose crews start first', () => {
    const at = (id: number, name: string, startsOn: string) => ({ c: { id, name }, crews: [crew(startsOn, [{ kind: 'drawing', id: 1 }])] })
    expect(readinessCaseList([at(1, '林宅', '2026-12-26'), at(2, '陳宅', '2026-12-23')])).toBe('陳宅 泥作 12/23（三）、林宅 泥作 12/26（六）')
    expect(readinessCaseList([at(1, '林宅', '2026-12-26'), at(2, '陳宅', '2026-12-23'), at(3, '張宅', '2026-12-28')])).toMatch(/ 等 3 案$/)
  })

  it('links to the crew that starts first', () => {
    expect(readinessPath(7, [crew('2026-12-24', [])])).toBe('/cases/7?tab=schedule#schedule-5')
    expect(readinessPath(7, [])).toBe('/cases/7?tab=schedule')
  })

  it('asks the designer, not the client, when every option was disliked', () => {
    const gap: ReadinessGap = { kind: 'selection_options', names: ['客廳 地板'] }
    expect(readinessGapText(gap, '2026-12-24', today)).toBe('業主都不喜歡 1 項選材，要補新選項：客廳 地板')
    expect(readinessDetail([crew('2026-12-24', [gap])])).toContain('還缺 1 項選材')
  })

  it('says whether the outlet list was sent before asking the client about it', () => {
    expect(readinessGapText({ kind: 'outlets' }, '2026-12-24', today)).toBe('開關插座表還沒傳給業主確認')
    expect(readinessGapText({ kind: 'outlets', edited: true }, '2026-12-24', today)).toBe('開關插座表有修改還沒傳給業主確認')
    expect(readinessGapText({ kind: 'outlets', sent: true }, '2026-12-24', today)).toBe('業主還沒確認開關插座表')
    expect(readinessGapText({ kind: 'cabinets', sent: true, asked: true }, '2026-12-24', today)).toBe('業主請你修改櫃體表')
    const proposal = { kind: 'proposal' as const, id: 4, names: ['設計提案 第 2 版'] }
    expect([{}, { sent: true }, { sent: true, asked: true }].map((state) => readinessGapText({ ...proposal, ...state }, '', today))).toEqual(['設計提案 第 2 版還沒傳給業主', '業主還沒回覆設計提案 第 2 版', '業主請你修改設計提案 第 2 版'])
    expect(readinessGapText({ kind: 'cabinets', edited: true, asked: true }, '2026-12-24', today)).toBe('櫃體表有修改還沒傳給業主確認')
    expect(readinessDetail([crew('2026-12-24', [{ kind: 'outlets' }])])).toContain('還缺 開關插座表確認')
    expect(readinessGapText({ kind: 'cabinets', sent: true }, '2026-12-24', today)).toBe('業主還沒確認櫃體表')
    expect(readinessDetail([crew('2026-12-24', [{ kind: 'cabinets' }])])).toContain('還缺 櫃體表確認')
  })

  it('names the thing that is missing', () => {
    const text = (gap: ReadinessGap) => readinessGapText(gap, '2026-12-24', today)
    expect(text({ kind: 'selections', names: ['壁磚', '地磚', '門檻', '填縫'], sent: true })).toBe('業主還沒確認 4 項選材：壁磚、地磚、門檻等')
    expect(text({ kind: 'selections', names: ['壁磚'] })).toBe('1 項選材還沒傳給業主確認：壁磚')
    expect(text({ kind: 'material', id: 1, names: ['地磚'], dueOn: '2026-12-26' })).toBe('地磚 12/26（六）才到')
    expect(text({ kind: 'material', id: 1, names: ['地磚'], dueOn: '2026-12-19' })).toBe('地磚原訂 12/19（六）到，還沒到')
    expect(text({ kind: 'material', id: 1, names: ['地磚'], dueOn: '2026-12-22' })).toBe('地磚預計 12/22（二）到，還沒到')
    expect(text({ kind: 'material', id: 1, names: ['地磚'] })).toBe('地磚還沒有到貨日')
    expect(text({ kind: 'drawing', id: 2, names: ['平面圖 第 2 版'], sent: true })).toBe('業主還沒簽圖面：平面圖 第 2 版')
    expect(text({ kind: 'drawing', id: 2, names: ['平面圖 第 2 版'] })).toBe('圖面還沒傳給業主簽：平面圖 第 2 版')
    expect(text({ kind: 'rework', id: 3, trade: '水電' })).toBe('前面的水電補做還沒完成')
    expect(text({ kind: 'unreported', id: 3, trade: '水電', dueOn: '2026-12-18' })).toBe('前面的水電 12/18（五）該完工，還沒回報')
    expect(text({ kind: 'issue', id: 4, trade: '水電', names: ['管線衝突'] })).toBe('水電師傅停下來等你回覆：管線衝突')
    expect(text({ kind: 'crew', sent: true })).toBe('師傅還沒確認進場')
    expect(text({ kind: 'crew' })).toBe('還沒請師傅確認進場')
  })
})
