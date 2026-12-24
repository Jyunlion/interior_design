import { describe, expect, it } from 'vitest'
import { sampleContract } from '../test/contract.ts'
import { contractStatusLabel, isOpenContract } from './contractStatus.ts'
import { contractProblem, delayPenalty, installmentGap, installmentMoment, maxClauses, newClause, perMilleText, toContractDraft, toContractInput, workDaysText } from './contracts.ts'

const draft = toContractDraft(sampleContract)

describe('contract numbers', () => {
  it('come back unchanged after editing nothing', () => {
    const { reviewDays, payDays, delayBasisPoints, delayCapPercent, clientAddress, clauses } = sampleContract
    expect(toContractInput(draft)).toEqual({ reviewDays, payDays, delayBasisPoints, delayCapPercent, clientAddress, clauses })
  })

  it.each([['1', 10], ['0.5', 5], ['１．５', 15], ['', 0], ['1.25', 0]])('read %s per thousand as %s basis points', (delayPerMille, delayBasisPoints) => {
    expect(toContractInput({ ...draft, delayPerMille })).toMatchObject({ delayBasisPoints })
  })

  it.each([
    [{ reviewDays: '61' }, 'reviewDays'],
    [{ payDays: '' }, 'payDays'],
    [{ payDays: '0' }, 'payDays'],
    [{ delayPerMille: '1.25' }, 'delayPerMille'],
    [{ delayCapPercent: '101' }, 'delayCapPercent'],
    [{ clauses: [] }, 'clauses'],
  ])('point at the field that stops the contract from going out: %j', (change, field) => {
    expect(contractProblem({ ...draft, ...change })?.field).toBe(field)
  })

  it('allow no review period and no penalty', () => {
    expect(contractProblem({ ...draft, reviewDays: '0', delayPerMille: '', delayCapPercent: '' })).toBeNull()
  })

  it('point at the clause left without a title or a text', () => {
    const blank = newClause('保固', ' ')
    expect(contractProblem({ ...draft, clauses: [...draft.clauses, blank] })).toEqual({ field: `clause-${blank.key}`, message: '第 3 條要有標題和內容，用不到就刪除' })
    expect(maxClauses).toBe(20)
  })

  it('turn the penalty into money', () => {
    expect(delayPenalty({ delayBasisPoints: 10, delayCapPercent: 10 }, 1234567)).toEqual({ perDay: 1235, cap: 123457 })
    expect(delayPenalty({ delayBasisPoints: 0, delayCapPercent: 10 }, 1234567)).toBeNull()
    expect(perMilleText(5)).toBe('千分之 0.5')
  })
})

describe('contract facts', () => {
  it('name the billing moment of an installment', () => {
    const [signing, start, done, last] = sampleContract.facts.installments
    expect([signing, start, done, last, { ...last, after: '' as const, retentionMonths: 3 }, { ...last, after: '' as const }].map(installmentMoment)).toEqual([
      '業主確認報價後', '木作進場後', '油漆完工後', '驗收完成後', '驗收後 3 個月', '',
    ])
  })

  it('forgive rounding but not a missing installment', () => {
    const { installments } = sampleContract.facts
    expect(installmentGap({ total: 1000004, installments })).toBe(0)
    expect(installmentGap({ total: 1000005, installments })).toBe(5)
    expect(installmentGap({ total: 900000, installments })).toBe(-100000)
  })

  it.each([
    [[0], false, '09:00-17:00', '週一到週六，國定假日不施工，09:00-17:00'],
    [[], true, '', '每天'],
    [[0, 6], false, '', '週一到週五，國定假日不施工'],
    [[0, 3], true, '', '週一、二、四、五、六'],
  ])('describe the working days without %j', (offWeekdays, workOnHolidays, workHours, text) => {
    expect(workDaysText({ offWeekdays, workOnHolidays, workHours })).toBe(text)
  })
})

describe('contract status', () => {
  const sent = { ...sampleContract, status: 'sent' as const, shareToken: 'tok' }

  it.each([
    [sampleContract, '草稿', false],
    [sent, '等業主簽名', true],
    [{ ...sent, quoteOutdated: true }, '報價已更新', true],
    [{ ...sent, superseded: true }, '已換新版', false],
    [{ ...sent, shareToken: undefined }, '已停用', false],
    [{ ...sent, status: 'confirmed' as const }, '業主已簽名', false],
  ])('%#: %s', (contract, label, open) => {
    expect(contractStatusLabel(contract)).toBe(label)
    expect(isOpenContract(contract)).toBe(open)
  })
})
