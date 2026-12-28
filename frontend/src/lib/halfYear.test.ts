import { describe, expect, it } from 'vitest'
import type { WorkloadRow } from '../api/types.ts'
import { barOf, inOrder, leadPath, loadRows, loadStory, monthsFrom, runningMonths, wishedMonth } from './halfYear.ts'
import type { NextCase } from './nextCase.ts'

const today = '2026-12-26'
const months = monthsFrom(today)
const row = (id: number, stage: WorkloadRow['stage'], overrides: Partial<WorkloadRow> = {}): WorkloadRow => ({ kind: 'case', id, name: `${id}宅`, stage, ...overrides })
const building = (id: number, buildFrom: string, buildTo: string) => row(id, 'build', { buildFrom, buildTo })
const placed = (rows: WorkloadRow[], options: { wishes?: Record<string, string>; trial?: NextCase | null } = {}) => loadRows(rows, { weeks: 10, today, ...options })
const storyOf = (rows: WorkloadRow[], options = {}) => loadStory(placed(rows, options), months, today)

const trial: NextCase = { name: '新案子', row: null, caseId: null, total: 1, startOn: '2027-02-01', weeks: 8, costPercent: 70, installments: [], paid: { materialPermille: 0, crewPaid: [], materialPaid: [] }, sources: { cost: 'typed', weeks: 'typed', split: 'usual' }, basis: [], notBefore: null, finishMonth: null, on: true }

describe('the coming half year', () => {
  it('spans this month and the six after it', () => {
    expect(months.map(({ label }) => label)).toEqual(['12 月', '1 月', '2 月', '3 月', '4 月', '5 月', '6 月'])
    expect(barOf({ from: '2026-11-01', to: '2027-08-01' }, months)).toEqual({ left: 0, width: 1, startsBefore: true, endsAfter: true })
    expect(barOf({ from: '2027-07-01', to: '2027-08-01' }, months)).toBeNull()
  })

  it('says which months are fullest and when it eases', () => {
    const { headline, quiet } = storyOf([building(1, '2026-12-01', '2027-02-14'), building(2, '2026-12-10', '2027-02-20')])
    expect(headline).toBe('12 月到 2 月最滿，同時 2 案。')
    expect(quiet).toBe('2 月中旬起比較空，剩 1 案。')
    expect(storyOf([building(1, '2026-12-01', '2027-06-30')]).quiet).toBe('這半年沒有比較空的月份。')
    expect(storyOf([row(1, 'lead')])).toEqual({ headline: '接下來半年還沒有排定的案子。', quiet: '', others: '' })
  })

  it('splits design from building, and guesses the building after the design', () => {
    const rows = placed([building(1, '2026-12-01', '2027-01-10'), row(2, 'design', { designFrom: '2026-12-01', designTo: '2027-01-20' })])
    expect(rows[1]).toMatchObject({ design: { sure: true }, build: { from: '2027-01-21', to: '2027-03-31', sure: false }, note: '設計到 1/20，施工先抓 10 週' })
    expect(loadStory(rows, months, today).headline).toBe('12 月到 1 月最滿，同時 2 案（施工 1、設計 1）。')
    expect(runningMonths(rows, months, today).map(({ design, build }) => design + build)).toEqual([2, 2, 1, 1, 0, 0, 0])
  })

  it('keeps a late case busy until today and asks for a missing start', () => {
    const [late, undated] = placed([building(1, '2026-10-01', '2026-12-20'), row(2, 'build')])
    expect(late).toMatchObject({ build: { to: today }, note: '過了預計完工日 12/20' })
    expect(undated).toMatchObject({ build: null, undated: true })
    expect(storyOf([row(2, 'build')]).others).toBe('另有 1 案還沒填開工日，沒算進去。')
  })

  it('places a lead by the month the client wants, tentatively', () => {
    const lead = row(3, 'lead', { kind: 'intake', finishMonth: '2027-04' })
    expect(placed([lead])[0]).toMatchObject({ kind: 'lead', build: { from: '2027-02-20', to: '2027-04-30', sure: false }, note: '希望 4 月完工，最晚 2/20 開工', to: '/intakes?open=3' })
    expect(wishedMonth(lead, {}, 10, today)).toBe('2027-02')
    const wished = placed([lead], { wishes: { 'intake-3': '2027-03' } })
    expect(wished[0].build?.from).toBe('2027-03-01')
    expect(runningMonths(wished, months, today)[3]).toMatchObject({ build: 0, withLeads: 1 })
    expect(placed([lead], { wishes: { 'intake-3': '' } })[0]).toMatchObject({ build: null, note: '' })
    expect(leadPath('case-9')).toBe('/intakes?open=case-9')
  })

  it('shows the tried case once, in place of the lead it stands for', () => {
    const rows = [building(1, '2026-12-01', '2027-02-14'), row(5, 'lead')]
    expect(inOrder(placed(rows, { trial })).map(({ kind }) => kind)).toEqual(['case', 'trial', 'lead'])
    expect(placed(rows, { trial: { ...trial, row: 'case-5' } }).map(({ kind, name }) => [kind, name])).toEqual([['case', '1宅'], ['trial', '5宅']])
    expect(placed(rows, { trial: { ...trial, on: false } })).toHaveLength(2)
    expect(storyOf(rows, { trial }).others).toBe('試算的「新案子」接了的話，2 月同時 2 案。')
    expect(storyOf([...rows, row(6, 'lead', { buildFrom: '2027-02-10' })], { trial }).others).toBe('試算的「新案子」和洽談中的都接的話，2 月同時 3 案。')
  })
})
