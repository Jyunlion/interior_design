import { describe, expect, it } from 'vitest'
import type { DesignAgreement } from '../api/types.ts'
import {
  agreementAmounts,
  agreementMessage,
  agreementProblem,
  percentLeft,
  previewAgreement,
  revisionText,
  settleAgreementMoney,
  toAgreementDraft,
  toAgreementInput,
  unusedDeliverables,
  type DesignAgreementDraft,
} from './designAgreements.ts'
import table from './designFee.cases.json'

const agreement: DesignAgreement = {
  id: 1, caseId: 1, version: 1, status: 'draft', feeMode: 'area', areaMilli: 28500, unitPrice: 3500, lumpSum: 0, taxRate: 5,
  deliverables: [{ name: '平面配置圖', count: 1, unit: '張' }], includedRevisions: 2, extraRevisionFee: 0, expectedDays: 30, terms: '', validUntil: '', expired: false, creditMode: 'none', creditPercent: 0, creditAmount: 0, credit: 0,
  installments: [{ name: '設計簽約', percent: 30, amount: 0 }, { name: '施工圖交付', percent: 70, amount: 0 }],
  fee: 0, tax: 0, total: 0, billedBefore: 0, createdAt: '', updatedAt: '', sentAt: null, confirmedAt: null, confirmedBy: '', superseded: false,
}

const draft = toAgreementDraft(agreement)

function problemOf(change: Partial<DesignAgreementDraft>) {
  return agreementProblem({ ...draft, ...change }, '2026-12-22')
}

describe('design agreements', () => {
  it.each(table.fees)('matches the server for $name', ({ feeMode, areaMilli, unitPrice, lumpSum, taxRate, percents, fee, tax, total, amounts }) => {
    const installments = percents.map((percent, index) => ({ name: `第 ${index + 1} 期`, percent }))
    const result = agreementAmounts({ feeMode: feeMode === 'area' ? 'area' : 'lump', areaMilli, unitPrice, lumpSum, taxRate, installments })
    expect(result).toMatchObject({ fee, tax, total })
    expect(result.installments.map((line) => line.amount)).toEqual(amounts)
    expect(result.installments.reduce((sum, line) => sum + line.amount, 0)).toBe(total)
  })

  it('keeps every field through the form', () => {
    const input = toAgreementInput(draft)
    expect(input).toMatchObject({ areaMilli: 28500, unitPrice: 3500, taxRate: 5, deliverables: agreement.deliverables, includedRevisions: 2, expectedDays: 30 })
    expect(input.installments).toEqual([{ name: '設計簽約', percent: 30 }, { name: '施工圖交付', percent: 70 }])
  })

  it('keeps the earlier price when the new one is unreadable, so the autosave never writes 0 over it', () => {
    expect(toAgreementInput({ ...draft, area: '28.5坪', unitPrice: '9999999', includedRevisions: '二' })).toMatchObject({ areaMilli: 0, unitPrice: 3500, includedRevisions: 0 })
    const settled = settleAgreementMoney({ ...draft, feeMode: 'lump', lumpSum: '12萬' }, 'lumpSum')
    expect(toAgreementInput(settled).lumpSum).toBe(120000)
    expect(toAgreementInput({ ...settled, lumpSum: '12k' }).lumpSum).toBe(120000)
    expect(toAgreementInput({ ...settled, lumpSum: '' }).lumpSum).toBe(0)
  })

  it('asks for what is missing in reading order', () => {
    expect(problemOf({})).toBeNull()
    expect(problemOf({ area: '', unitPrice: '' })?.field).toBe('area')
    expect(problemOf({ unitPrice: '3500.5' })?.field).toBe('unitPrice')
    expect(problemOf({ feeMode: 'lump' })?.field).toBe('lumpSum')
    expect(problemOf({ deliverables: [] })?.message).toBe('至少列一項交付項目')
    expect(problemOf({ deliverables: [...draft.deliverables, { key: 99, name: '施工圖', count: '', unit: '套' }] })?.message).toContain('第 2 項')
    expect(problemOf({ includedRevisions: '兩次' })?.field).toBe('includedRevisions')
    expect(problemOf({ installments: draft.installments.slice(1) })?.message).toBe('各期加起來要 100%，現在是 70%')
    expect(problemOf({ installments: [...draft.installments, { key: 98, name: '尾款', percent: '0' }] })?.message).toContain('第 3 期金額是 0')
  })

  it('takes a valid-until date from today to one year away, or none', () => {
    expect(problemOf({ validUntil: '' })).toBeNull()
    expect(problemOf({ validUntil: '2026-12-22' })).toBeNull()
    expect(problemOf({ validUntil: '2027-12-22' })).toBeNull()
    expect(problemOf({ validUntil: '2026-12-21' })).toEqual({ field: 'validUntil', message: '這個日期已經過了，請改日期或清除' })
    expect(problemOf({ validUntil: '2027-12-23' })?.field).toBe('validUntil')
    expect(toAgreementInput({ ...draft, validUntil: '2027-01-05' }).validUntil).toBe('2027-01-05')
  })

  it('counts the percent still to split', () => {
    expect(percentLeft([{ percent: '30' }, { percent: '' }, { percent: 'x' }])).toBe(70)
  })

  it('gives the rest to the last installment only once the percents add up', () => {
    const amounts = (installments: typeof draft.installments) => previewAgreement(agreement, { ...draft, installments }).installments.map((line) => line.amount)
    expect(amounts(draft.installments)).toEqual([31421, 73317])
    expect(amounts(draft.installments.map((line) => ({ ...line, percent: '30' })))).toEqual([31421, 31421])
  })

  it('offers only deliverables that are not listed yet', () => {
    const labels = unusedDeliverables(draft.deliverables).map((chip) => chip.label)
    expect(labels).not.toContain('平面配置圖')
    expect(labels.at(-1)).toBe('其他')
  })

  it('describes revisions with the price of extra ones', () => {
    expect(revisionText({ includedRevisions: 2, extraRevisionFee: 3000, taxRate: 5 })).toBe('包含 2 次；每多一次 NT$ 3,000，另加 5% 營業稅')
    expect(revisionText({ includedRevisions: 0, extraRevisionFee: 0, taxRate: 0 })).toBe('不含修改；再多的次數另行討論')
  })

  it('writes the total with tax into the LINE message', () => {
    const shown = previewAgreement(agreement, draft)
    expect(agreementMessage({ name: '王宅', clientName: '林小姐' }, shown)).toContain('林小姐您好，「王宅」的設計委託單整理好了，設計費共 NT$ 104,738（含 5% 營業稅 NT$ 4,988）')
    expect(agreementMessage({ name: '王宅', clientName: '' }, { ...shown, validUntil: '2027-01-05' })).toContain('NT$ 4,988），有效至 1/5（二）。')
    expect(agreementMessage({ name: '王宅', clientName: '' }, { ...shown, version: 2, tax: 0 })).toContain('設計委託單更新成第 2 版了，設計費共 NT$ 104,738。')
  })

  it('checks the credit terms against the untaxed fee', () => {
    expect(problemOf({ creditMode: 'percent', creditPercent: '' })?.field).toBe('creditPercent')
    expect(problemOf({ creditMode: 'percent', creditPercent: '50' })).toBeNull()
    expect(problemOf({ creditMode: 'amount', creditAmount: '' })?.field).toBe('creditAmount')
    expect(problemOf({ creditMode: 'amount', creditAmount: '99751' })?.message).toBe('折抵不能超過未稅設計費 NT$ 99,750')
    const preview = previewAgreement(agreement, { ...draft, creditMode: 'percent', creditPercent: '50' })
    expect(preview.credit).toBe(49875)
    expect(agreementMessage({ name: '王宅', clientName: '林小姐' }, preview)).toContain('之後工程也交給我們可折抵 NT$ 49,875')
  })
})
