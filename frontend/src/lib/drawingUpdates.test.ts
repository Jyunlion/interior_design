import { describe, expect, it } from 'vitest'
import type { Case, CaseSummary, CrewDrawingStatus, UnseenDrawing } from '../api/types.ts'
import { caseFlags, caseCardPath } from './attention.ts'
import { caseSummaryAlerts } from './caseSummaryAlerts.ts'
import { homeReadiness } from './crewReadiness.ts'
import { crewDrawingStatusText, crewsNotSeen, drawingUpdateMessage, previousApprovalText, revisionNote } from './drawingUpdates.ts'
import { snoozeOptions } from './taskSnooze.ts'
import { todayTasks } from './todayTasks.ts'

function status(fields: Partial<CrewDrawingStatus> = {}): CrewDrawingStatus {
  return {
    documentId: 12, version: 3, updatedAt: '2026-12-22T02:00:00Z', contentType: 'application/pdf', groupId: 10, title: '配電圖', assignmentId: 5, trade: '水電', crewName: '阿明',
    startsOn: '2026-12-24', state: 'waiting', changes: [{ version: 3, updatedAt: '2026-12-22T02:00:00Z', note: '位置：廚房插座右移' }], ...fields,
  }
}

function unseen(fields: Partial<UnseenDrawing> = {}): UnseenDrawing {
  return { groupId: 10, title: '配電圖', version: 3, assignmentId: 5, trade: '水電', crewName: '阿明', startsOn: '2026-12-24', ...fields }
}

function caseWith(id: number, name: string, summary: Partial<CaseSummary>): Case {
  return { id, name, summary: { pendingChangeTotal: 0, quoteWaitingDays: null, changeWaitingDays: null, confirmedQuoteTotal: 1, openPunchItems: 0, pendingSelections: 0, overduePaymentsCount: 0, ...summary } } as Case
}

describe('revisionNote', () => {
  it('joins the quick choices and the text, and may stay empty', () => {
    expect(revisionNote(['位置', '尺寸'], ' 廚房插座右移 ')).toBe('尺寸、位置：廚房插座右移')
    expect(revisionNote(['取消'], '')).toBe('取消')
    expect(revisionNote([], '改門寬')).toBe('改門寬')
    expect(revisionNote([], ' ')).toBe('')
  })
})

describe('drawingUpdateMessage', () => {
  it('names the drawing, version, date and change, and asks a crew with the old link to confirm', () => {
    expect(drawingUpdateMessage({ name: '林宅' }, status())).toBe(
      ['阿明師傅您好，「林宅」的圖面更新了：配電圖 第 3 版（12/22）', '這版改了：位置：廚房插座右移', '之前存在手機裡的舊圖請不要再照著做。', '麻煩打開連結看新圖，看完按「我看過新版」：'].join('\n'),
    )
  })

  it('lists every skipped change and never asks for a button the crew will not see', () => {
    const changes = [
      { version: 3, updatedAt: '2026-12-22T02:00:00Z', note: '插座右移' },
      { version: 2, updatedAt: '2026-12-20T02:00:00Z', note: '' },
    ]
    const message = drawingUpdateMessage({ name: '林宅' }, status({ state: 'unopened', crewName: '', changes }))
    expect(message).toContain('第 3 版改了：插座右移')
    expect(message).not.toContain('第 2 版改了')
    expect(message).not.toContain('我看過新版')
  })
})

describe('who has not seen the new version', () => {
  it('puts crews working from the old drawing first and leaves other drawings out', () => {
    const crews = [status({ assignmentId: 1, state: 'unlinked' }), status({ assignmentId: 2, state: 'seen' }), status({ assignmentId: 3, startsOn: '2026-12-26' }), status({ assignmentId: 4, groupId: 99 }), status({ assignmentId: 5 })]
    expect(crewsNotSeen(crews, 10).map((crew) => crew.assignmentId)).toEqual([5, 3, 1])
  })

  it('says whether the crew is working or coming', () => {
    expect(crewDrawingStatusText(status(), '2026-12-22')).toBe('12/24（四）進場・還沒按「我看過新版」')
    expect(crewDrawingStatusText(status({ startsOn: '2026-12-20', state: 'unopened' }), '2026-12-22')).toBe('施工中・還沒打開連結')
  })
})

describe('reminders', () => {
  it('is one home row that opens the drawing and counts each crew once', () => {
    const lin = caseWith(7, '林宅', { unseenDrawings: [unseen(), unseen({ groupId: 11, title: '弱電圖' })] })
    const [task, ...others] = todayTasks([lin], [], '2026-12-22')
    expect(others).toEqual([])
    expect(task).toMatchObject({ key: 'drawingUpdates', label: '圖面更新，師傅還沒看過 1 組', detail: '林宅・水電 阿明：配電圖 第 3 版，另有 1 筆', to: '/cases/7?tab=documents#document-10' })
    expect(snoozeOptions(task, '2026-12-22').map((option) => option.label)).toEqual(['明天'])
    const both = todayTasks([lin, caseWith(8, '陳宅', { unseenDrawings: [unseen()] })], [], '2026-12-22')
    expect(both[0]).toMatchObject({ label: '圖面更新，師傅還沒看過 2 組', detail: '林宅、陳宅', focus: 'drawingUpdates' })
  })

  it('is not told a second time as something missing before the crew comes', () => {
    const summary = { crewReadiness: [{ assignmentId: 5, trade: '水電', startsOn: '2026-12-24', gaps: [{ kind: 'drawing_update', id: 12, names: ['配電圖 第 3 版'] }] }] } as CaseSummary
    expect(homeReadiness(summary, '2026-12-22')).toEqual([])
  })

  it('shows once on the case page and on the case card', () => {
    const lin = caseWith(7, '林宅', { unseenDrawings: [unseen({ startsOn: '2026-01-05' })] })
    const alerts = caseSummaryAlerts(lin)
    expect(alerts).toHaveLength(1)
    expect(alerts[0]).toMatchObject({ key: 'drawingUpdates', timing: '施工中', opens: { to: '/cases/7?tab=documents#document-10' } })
    expect(caseFlags(lin).map((flag) => flag.label)).toEqual(['圖面更新，師傅還沒看過 1 組'])
    expect(caseCardPath(lin)).toBe('/cases/7?tab=documents')
  })
})

describe('crew content changes share the reminder', () => {
  const change = { assignmentId: 5, trade: '水電', crewName: '阿明', startsOn: '2026-12-24', sections: ['standards' as const, 'outlets' as const] }

  it('opens the schedule row and names what changed', () => {
    const lin = caseWith(7, '林宅', { unseenCrewChanges: [change] })
    const [task, ...others] = todayTasks([lin], [], '2026-12-22')
    expect(others).toEqual([])
    expect(task).toMatchObject({ key: 'drawingUpdates', label: '施工內容改了，師傅還沒看過 1 組', detail: '林宅・水電 阿明：改了施工要求、開關插座', to: '/cases/7?tab=schedule#schedule-5' })
    expect(caseCardPath(lin)).toBe('/cases/7?tab=schedule')
    expect(caseSummaryAlerts(lin)[0]).toMatchObject({ key: 'drawingUpdates', opens: { to: '/cases/7?tab=schedule#schedule-5' } })
  })

  it('counts a crew once when a drawing changed too', () => {
    const [task, ...others] = todayTasks([caseWith(7, '林宅', { unseenCrewChanges: [change], unseenDrawings: [unseen()] })], [], '2026-12-22')
    expect(others).toEqual([])
    expect(task).toMatchObject({ label: '圖面或施工內容改了，師傅還沒看過 1 組', detail: '林宅・水電 阿明：改了施工要求、開關插座，另有 1 筆' })
  })
})

describe('previousApprovalText', () => {
  it('says which version was signed, by whom and when', () => {
    expect(previousApprovalText({ version: 1, confirmedAt: '2026-12-01T17:00:00Z', confirmedBy: '王先生' })).toBe('上次確認的是第 1 版（王先生，2026/12/2）')
  })
})
