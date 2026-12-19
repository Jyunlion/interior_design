import { describe, expect, it } from 'vitest'
import type { ScheduledCrew } from '../api/types.ts'
import { assignmentInsuranceWarning, crewRosterText, expiredCrewCount, hasRoster, insuranceSourceLine, insuranceStatus, insuranceStatusLabel, uninsuredCrewNames, uninsuredOnDay } from './crewInsurance.ts'

const today = '2026-12-19'

function crew(overrides: Partial<ScheduledCrew>): ScheduledCrew {
  return {
    id: 1,
    caseId: 1,
    caseName: '林宅',
    caseAddress: '',
    siteRules: '',
    trade: '水電',
    crewName: '阿明',
    crewPhone: '',
    startsOn: '2026-12-21',
    endsOn: '2026-12-23',
    note: '',
    agreedPay: null,
    dayRate: null,
    sundayWork: false,
    confirmedAt: null,
    confirmedBy: '',
    doneAt: null,
    doneBy: '',
    doneNote: '',
    unfinished: [],
    photoIds: [],
    reschedule: null,
    claimedPay: 0,
    ...overrides,
  }
}

const insured = (expiresOn: string, extra: Partial<NonNullable<ScheduledCrew['insurance']>> = {}) => ({ contactId: 7, expiresOn, note: '', phone: '', ...extra })

describe('insuranceStatus', () => {
  it('classifies expiry against today', () => {
    expect(insuranceStatus('', today)).toEqual({ kind: 'none' })
    expect(insuranceStatus('2026-12-18', today)).toEqual({ kind: 'expired' })
    expect(insuranceStatus('2026-12-19', today)).toEqual({ kind: 'soon', days: 0 })
    expect(insuranceStatus('2027-01-02', today)).toEqual({ kind: 'soon', days: 14 })
    expect(insuranceStatus('2027-01-03', today)).toEqual({ kind: 'valid' })
    expect(insuranceStatusLabel({ kind: 'soon', days: 3 })?.text).toBe('3 天內到期')
    expect(insuranceStatusLabel({ kind: 'none' })).toBeNull()
  })

  it('says who filled the insurance in', () => {
    expect(insuranceSourceLine({ expiresOn: '2027-01-01', note: '', updatedAt: '2026-12-19T02:00:00Z', updatedBy: 'crew' })).toMatch(/^師傅自己填的・/)
    expect(insuranceSourceLine({ expiresOn: '', note: '', updatedAt: '2026-12-19T02:00:00Z', updatedBy: 'designer' })).toBe('')
  })
})

describe('assignmentInsuranceWarning', () => {
  it('warns when the schedule runs past the expiry day', () => {
    expect(assignmentInsuranceWarning(crew({ insurance: insured('2026-12-22') }), today)).toEqual({ level: 'danger', text: '意外險 12/22（二）到期，排程到 12/23（三）', contactId: 7 })
    expect(assignmentInsuranceWarning(crew({ insurance: insured('2026-12-10') }), today)?.text).toBe('意外險已於 12/10（四）到期')
    expect(assignmentInsuranceWarning(crew({ insurance: insured('2026-12-23') }), today)).toBeNull()
  })

  it('gives a softer hint when no expiry is recorded', () => {
    expect(assignmentInsuranceWarning(crew({}), today)).toEqual({ level: 'hint', text: '還沒記意外險到期日', contactId: undefined })
    expect(assignmentInsuranceWarning(crew({ insurance: insured('') }), today)?.level).toBe('hint')
  })

  it('skips finished, past and unnamed schedules', () => {
    expect(assignmentInsuranceWarning(crew({ doneAt: '2026-12-18T00:00:00Z' }), today)).toBeNull()
    expect(assignmentInsuranceWarning(crew({ startsOn: '2026-12-01', endsOn: '2026-12-18', insurance: insured('2026-12-02') }), today)).toBeNull()
    expect(assignmentInsuranceWarning(crew({ crewName: '' }), today)).toBeNull()
  })

  it('marks the days worked after expiry', () => {
    const late = crew({ insurance: insured('2026-12-22') })
    expect(uninsuredOnDay(late, '2026-12-22')).toBe(false)
    expect(uninsuredOnDay(late, '2026-12-23')).toBe(true)
    expect(uninsuredOnDay(crew({}), '2026-12-23')).toBe(false)
  })

  it('counts each expired crew once', () => {
    const list = [crew({ id: 1, insurance: insured('2026-12-01') }), crew({ id: 2, trade: '泥作', insurance: insured('2026-12-01') }), crew({ id: 3, crewName: '阿華' })]
    expect(expiredCrewCount(list, today)).toBe(1)
  })
})

describe('crewRosterText', () => {
  it('lists upcoming crews for the management office without ID numbers', () => {
    const list = [
      crew({ id: 1, crewPhone: '0912-345-678', insurance: insured('2027-03-31', { note: '富邦產險' }) }),
      crew({ id: 2, trade: '泥作', startsOn: '2026-12-28', endsOn: '2026-12-28', insurance: insured('2027-03-31', { note: '富邦產險' }) }),
      crew({ id: 3, trade: '木作', crewName: '', crewPhone: '', startsOn: '2026-12-24', endsOn: '2026-12-24' }),
      crew({ id: 4, crewName: '阿華', insurance: insured('2027-01-31', { contactId: 9, phone: '0922-000-111' }) }),
      crew({ id: 5, crewName: '已完工', doneAt: '2026-12-10T00:00:00Z' }),
    ]
    expect(crewRosterText({ name: '林宅', address: '台北市信義路 99 號' }, list, today)).toBe(
      [
        '施工人員名冊',
        '案名：林宅',
        '案場：台北市信義路 99 號',
        '施工期間：12/21（一）～12/28（一）',
        '製表日期：2026/12/19',
        '1. 阿明（水電、泥作）',
        '   電話：0912-345-678',
        '   施工日期：12/21（一）～12/23（三）、12/28（一）',
        '   意外險到期：2027/3/31（富邦產險）',
        '2. 木作師傅（木作）',
        '   電話：未提供',
        '   施工日期：12/24（四）',
        '   意外險：未提供',
        '3. 阿華（水電）',
        '   電話：0922-000-111',
        '   施工日期：12/21（一）～12/23（三）',
        '   意外險到期：2027/1/31',
      ].join('\n'),
    )
    expect(crewRosterText({ name: '林宅', address: '' }, [], today)).toBe('施工人員名冊\n案名：林宅\n案場：林宅\n製表日期：2026/12/19')
    expect(hasRoster(list.slice(4), today)).toBe(false)
  })

  it('prefers the case start and finish dates for the construction period', () => {
    const text = crewRosterText({ name: '林宅', address: '', startOn: '2026-12-20', finishOn: '2027-02-10' }, [crew({ id: 1 })], today)
    expect(text).toContain('施工期間：12/20（日）～2/10（三）')
  })

  it('lists crews without insurance once each', () => {
    const list = [crew({ id: 1 }), crew({ id: 2, trade: '泥作' }), crew({ id: 3, crewName: '阿華', insurance: insured('2027-01-31') })]
    expect(uninsuredCrewNames(list, today)).toEqual(['阿明'])
  })
})
