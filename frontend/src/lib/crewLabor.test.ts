import { describe, expect, it } from 'vitest'
import { claimOverLabor, crewLaborLine, designerLaborLine, laborDayLabel, laborPayDue, laborReportDates, laborTotals, parseDayRate, parseWorkers } from './crewLabor.ts'

const days = [
  { workOn: '2026-12-18', workers: 3, note: '' },
  { workOn: '2026-12-17', workers: 2, note: '' },
]

describe('crewLabor', () => {
  it('multiplies worker-days by the day rate', () => {
    expect(laborTotals(2500, days)).toEqual({ days: 2, workerDays: 5, payable: 12500 })
    expect(laborTotals(2500, [])).toEqual({ days: 0, workerDays: 0, payable: 0 })
  })

  it('tells the crew what is still claimable', () => {
    expect(crewLaborLine({ dayRate: 2500, claimed: 5000, days })).toBe('已出工 5 工、應計 NT$ 12,500、已請 NT$ 5,000、還可請 NT$ 7,500')
    expect(claimOverLabor({ dayRate: 2500, claimed: 5000, days }, 7500)).toBe('')
    expect(claimOverLabor({ dayRate: 2500, claimed: 5000, days }, 8000)).toContain('NT$ 7,500')
    expect(claimOverLabor(null, 8000)).toBe('')
  })

  it('warns the designer when claims exceed the payable', () => {
    expect(designerLaborLine(2500, days, 0)).toEqual({ text: '點工 每工 NT$ 2,500・出工 2 天・共 5 工・應付 NT$ 12,500・師傅已請 NT$ 0', over: false })
    expect(designerLaborLine(2500, days, 13000).over).toBe(true)
    expect(designerLaborLine(2500, days, 13000).text).toContain('超過 NT$ 500')
  })

  it('offers today and the past seven days', () => {
    const dates = laborReportDates('2026-12-01', '2026-11-01')
    expect(dates).toHaveLength(8)
    expect(dates[0]).toBe('2026-12-01')
    expect(dates[7]).toBe('2026-11-24')
    expect(laborDayLabel('2026-12-01', '2026-12-01')).toBe('今天')
    expect(laborDayLabel('2026-11-30', '2026-12-01')).toBe('昨天')
    expect(laborDayLabel('2026-11-28', '2026-12-01')).toBe('11/28')
  })

  it('starts the report window at the start date', () => {
    expect(laborReportDates('2026-12-01', '2026-11-29')).toEqual(['2026-12-01', '2026-11-30', '2026-11-29'])
    expect(laborReportDates('2026-12-01', '2026-12-01')).toEqual(['2026-12-01'])
    expect(laborReportDates('2026-12-01', '2026-12-03')).toEqual([])
  })

  it('pre-fills the unpaid day-labor pay for an expense', () => {
    const days = [{ workOn: '2026-12-01', workers: 3, note: '' }, { workOn: '2026-11-30', workers: 2, note: '' }]
    expect(laborPayDue(2500, days, 5000)).toEqual({ workerDays: 5, payable: 12500, due: 7500 })
    expect(laborPayDue(2500, days, 13000).due).toBe(0)
    expect(laborPayDue(2500, [], 0).due).toBe(0)
    expect(crewLaborLine({ dayRate: 2500, claimed: 5000, direct: 1000, days })).toBe('已出工 5 工、應計 NT$ 12,500、已請 NT$ 5,000、設計師另外記 NT$ 1,000、還可請 NT$ 6,500')
    expect(designerLaborLine(2500, days, 5000, 8000)).toMatchObject({ over: true, text: expect.stringContaining('另外記 NT$ 8,000・超過 NT$ 500') })
  })

  it('accepts whole workers from 1 to 20', () => {
    expect(parseWorkers('3')).toBe(3)
    expect(parseWorkers('３')).toBe(3)
    expect(parseWorkers('0')).toBeNull()
    expect(parseWorkers('21')).toBeNull()
    expect(parseWorkers('1.5')).toBeNull()
    expect(parseWorkers('')).toBeNull()
  })

  it('parses a day rate up to the limit', () => {
    expect(parseDayRate('2,800')).toBe(2800)
    expect(parseDayRate('100000')).toBe(100000)
    expect(parseDayRate('100001')).toBeNull()
    expect(parseDayRate('0')).toBeNull()
    expect(parseDayRate('12.5')).toBeNull()
  })
})
