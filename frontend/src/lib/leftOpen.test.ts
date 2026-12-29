import { describe, expect, it } from 'vitest'
import type { CaseSummary, DesignOverview, OpenFinalItem } from '../api/types.ts'
import { confirmLabel, listStatus, sendLabel } from './clientList.ts'
import { readinessDetail } from './crewReadiness.ts'
import { listState } from './designOverview.ts'
import { designerRow, openByOwner } from './openFinal.ts'
import { readinessGapText } from './readinessGaps.ts'

const leftOpen: OpenFinalItem = { kind: 'aircons', undecided: 1, leftOpen: true, crew: null }
const sent = { awaiting: true, sentAt: '2026-12-22T03:00:00Z' }
const confirmed = { awaiting: false, sentAt: '2026-12-22T03:00:00Z' }

describe('a confirmed list with open rows', () => {
  it('is never shown as confirmed and done', () => {
    expect(listStatus(confirmed)).toEqual({ status: 'confirmed', label: '業主已確認' })
    expect(listStatus(confirmed, { open: 1, total: 3 })).toEqual({ status: 'partial', label: '業主已確認，還有 1 項沒定' })
    expect(designerRow(leftOpen, undefined, {})).toEqual({ title: '冷氣配置表', note: '還有 1 項沒定' })
    expect(readinessGapText(leftOpen, '2026-12-30', '2026-12-28')).toBe('冷氣配置表還有 1 項沒定')
    expect(readinessDetail([{ assignmentId: 1, trade: '空調', startsOn: '2026-12-30', gaps: [leftOpen, { kind: 'lights' }] }])).toContain('還缺 燈具表確認、冷氣配置表定完')
  })

  it('is the designer’s turn in the design overview and the final design', () => {
    const overview = { final: { open: [leftOpen], settled: [] } } as unknown as DesignOverview
    expect(listState(overview, 'aircons', {} as CaseSummary)).toEqual({ text: '還有 1 項沒定', mark: 'act' })
    expect(openByOwner([leftOpen], [], {})).toMatchObject({ client: [], designer: [leftOpen] })
  })
})

describe('what a list with open rows asks for', () => {
  it('lets the client confirm only the decided rows', () => {
    expect(confirmLabel('室內門表', true, 0, 0)).toBe('確認這份室內門表')
    expect(confirmLabel('室內門表', true, 0, 0, 2)).toBe('確認定好的 2 項')
    expect(confirmLabel('室內門表', true, 1, 0, 2)).toBe('確認定好的 2 項，並送出補充 1 項')
    expect(confirmLabel('室內門表', true, 0, 1, 2)).toBe('照定好的 2 項做，備註供參考')
  })

  it('does not say it waits for a confirmation when nothing is decided', () => {
    expect(listStatus(sent, { open: 1, total: 3 }).label).toBe('等業主確認')
    expect(listStatus(sent, { open: 3, total: 3 }).label).toBe('已傳給業主看，3 項都還沒定')
    expect(sendLabel({ awaiting: true, sentAt: null }, { open: 3, total: 3 })).toBe('先傳給業主看')
    expect(sendLabel({ awaiting: true, sentAt: null }, { open: 1, total: 3 })).toBe('先請業主確認 2 項')
  })
})
