import { describe, expect, it } from 'vitest'
import type { ProgressStage } from '../api/types.ts'
import { designerStageLine, firstCrewStage, stageDates, stageHeadline, stageNextLine, stagePercentLine, stageSummaryLine } from './progressStage.ts'

const working: ProgressStage = {
  phase: 'working',
  current: [{ trade: '水電', startsOn: '2026-12-16', endsOn: '2026-12-18' }],
  next: [{ trade: '泥作', startsOn: '2026-12-19', endsOn: '2026-12-22' }],
  percent: 35,
}

describe('progress stage lines', () => {
  it('describes the trade in progress, the next trade and the percentage', () => {
    expect([stageHeadline(working), stageNextLine(working), stagePercentLine(working)]).toEqual([
      '目前：水電進行中（12/16–12/18）',
      '下一步：泥作 12/19 進場',
      '約完成 35%',
    ])
  })

  it('lists several trades in progress and starting on the same day', () => {
    const stage: ProgressStage = {
      ...working,
      current: [...working.current, { trade: '木作', startsOn: '2026-12-17', endsOn: '2026-12-17' }],
      next: [...working.next, { trade: '油漆', startsOn: '2026-12-19', endsOn: '2026-12-20' }],
    }
    expect(stageHeadline(stage)).toBe('目前：水電（12/16–12/18）、木作（12/17）進行中')
    expect(stageNextLine(stage)).toBe('下一步：泥作、油漆 12/19 進場')
  })

  it('says when no crew is on site between trades', () => {
    expect(stageHeadline({ ...working, current: [], next: [] })).toBe('目前：今天沒有工班進場')
    expect(stageNextLine({ ...working, next: [] })).toBe('')
  })

  it('covers before start, finished and accepted', () => {
    const base = { current: [], next: [] }
    expect(stageHeadline({ ...base, phase: 'not_started', startsOn: '2027-01-05' })).toBe('尚未開工，預計 1/5 開工')
    expect(stageHeadline({ ...base, phase: 'not_started', startsOn: '2027-01-05', firstEntryOn: '2027-01-05' })).toBe('尚未開工，預計 1/5 開工')
    expect(stageHeadline({ ...base, phase: 'not_started', startsOn: '2026-12-15', firstEntryOn: '2026-12-23' })).toBe('尚未開工，預計 12/15 開工・第一個工班 12/23 進場')
    expect(stageHeadline({ ...base, phase: 'not_started', firstEntryOn: '2026-12-23' })).toBe('尚未開工，第一個工班 12/23 進場')
    expect(stageHeadline({ ...base, phase: 'finished' })).toBe('已完工，等待驗收')
    expect(stageHeadline({ ...base, phase: 'accepted' })).toBe('已驗收')
    expect(stagePercentLine({ ...base, phase: 'finished' })).toBe('')
  })
})

describe('design stage before construction', () => {
  const base: ProgressStage = { phase: 'not_started', current: [], next: [] }

  it('names what is really going on, with the planned dates on their own line', () => {
    const stage: ProgressStage = { ...base, design: 'planning', startsOn: '2027-01-05' }
    expect([stageHeadline(stage), stageNextLine(stage), stageSummaryLine(stage)]).toEqual(['目前：規劃設計', '預計 1/5 開工', '目前：規劃設計・預計 1/5 開工'])
    expect(stageSummaryLine({ ...base, design: 'quote' })).toBe('目前：確認報價')
  })

  it('never names a design step once the contract is signed', () => {
    expect(stageSummaryLine({ ...base, design: 'signed' })).toBe('已簽約，準備開工')
    expect(stageSummaryLine({ ...base, design: 'signed', startsOn: '2027-01-05' })).toBe('尚未開工，預計 1/5 開工')
  })

  it('keeps only the dates where the design steps are already shown', () => {
    expect(stageDates({ ...base, design: 'planning' })).toBeNull()
    expect(stageSummaryLine(stageDates({ ...base, design: 'planning', startsOn: '2027-01-05' }) ?? base)).toBe('尚未開工，預計 1/5 開工')
    expect(stageDates(working)).toBe(working)
    expect(firstCrewStage(working)).toBe(working)
    expect(firstCrewStage({ ...base, design: 'planning', startsOn: '2027-01-05' })).toBeNull()
    expect(stageSummaryLine(firstCrewStage({ ...base, design: 'planning', firstEntryOn: '2027-01-08' }) ?? base)).toBe('尚未開工，第一個工班 1/8 進場')
  })
})

describe('stageSummaryLine', () => {
  it('fits the current trade, next trade and percentage on one line', () => {
    expect(stageSummaryLine(working)).toBe('目前：水電進行中・下一步：泥作 12/19・約 35%')
  })

  it('joins several trades and drops the next step when nothing is scheduled', () => {
    const stage: ProgressStage = {
      ...working,
      current: [...working.current, { trade: '木作', startsOn: '2026-12-17', endsOn: '2026-12-17' }],
      next: [],
    }
    expect(stageSummaryLine(stage)).toBe('目前：水電、木作進行中・約 35%')
    expect(stageSummaryLine({ ...working, current: [] })).toBe('目前：今天沒有工班進場・下一步：泥作 12/19・約 35%')
  })

  it('uses the headline outside the working phase', () => {
    expect(stageSummaryLine({ phase: 'not_started', startsOn: '2027-01-05', current: [], next: [] })).toBe('尚未開工，預計 1/5 開工')
    expect(stageSummaryLine({ phase: 'finished', current: [], next: [] })).toBe('已完工，等待驗收')
  })

  it('tells the designer what has no date yet, and the client only that more is coming', () => {
    const stage: ProgressStage = { phase: 'unscheduled', current: [], next: [] }
    expect(designerStageLine(stage, ['泥作', '水電', '廚具'])).toBe('目前排的工班都做完了，還有 3 個工種沒排')
    expect(stageSummaryLine(stage)).toBe('目前排定的工程做完了，後續工程安排好會更新在這裡')
    expect(stageHeadline(stage)).toBe(stageSummaryLine(stage))
    expect(designerStageLine(working)).toBe(stageSummaryLine(working))
  })

  it('names trades waiting for the designer and leaves out a missing or zero percentage', () => {
    expect(stageSummaryLine({ ...working, checking: ['拆除'], percent: undefined })).toBe('目前：水電進行中・下一步：泥作 12/19・拆除已回報完工、待確認')
    expect(stageSummaryLine({ ...working, percent: 0 })).toBe('目前：水電進行中・下一步：泥作 12/19')
    expect(stagePercentLine({ ...working, percent: 0 })).toBe('')
  })
})
