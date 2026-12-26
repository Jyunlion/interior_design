import type { DesignAgreement, DesignAgreementInput, DesignCreditMode, DesignFeeMode, DesignInstallment } from '../api/types.ts'
import { designCreditOf } from './designCredit.ts'
import { formatMoney, formatQuantity, lineAmount, moneyExample, parseMoney, parseQuantity, parseWholeNumber } from './format.ts'
import { amountOfPercent, splitByPercents } from './milestoneSplit.ts'
import { maxQuoteValidDaysAway } from './quoteValidity.ts'
import { quoteAmounts } from './tax.ts'
import { formatDay, addDays } from './dateText.ts'
import type { MessageCase } from './myWords.ts'
import { toCaseClient } from './myWords.ts'

export const maxDeliverables = 15
export const maxInstallments = 8

const maxAreaMilli = 10_000_000
const maxUnitPrice = 1_000_000
const maxLumpSum = 1_000_000_000
const maxCount = 999

const deliverablePresets = [
  { name: '平面配置圖', unit: '張' },
  { name: '3D 透視圖', unit: '張' },
  { name: '施工圖', unit: '套' },
  { name: '水電燈具圖', unit: '張' },
  { name: '材料板', unit: '份' },
  { name: '工地訪視', unit: '次' },
] as const

export type DraftDeliverable = { key: number; name: string; count: string; unit: string }

export type DraftInstallment = { key: number; name: string; percent: string }

export type DesignAgreementDraft = {
  feeMode: DesignFeeMode
  area: string
  unitPrice: string
  lumpSum: string
  taxRate: number
  deliverables: DraftDeliverable[]
  includedRevisions: string
  extraRevisionFee: string
  expectedDays: string
  terms: string
  validUntil: string
  creditMode: DesignCreditMode
  creditPercent: string
  creditAmount: string
  installments: DraftInstallment[]
  kept: Record<AgreementMoneyField, number>
}

export type AgreementMoneyField = 'unitPrice' | 'lumpSum' | 'extraRevisionFee' | 'creditAmount'

export type AgreementField = 'area' | 'unitPrice' | 'lumpSum' | 'deliverables' | 'includedRevisions' | 'extraRevisionFee' | 'expectedDays' | 'validUntil' | 'installments' | 'terms' | 'creditPercent' | 'creditAmount'

export type AgreementProblem = { field: AgreementField; message: string }

let lastKey = 0

function nextKey(): number {
  lastKey += 1
  return lastKey
}

export function newDeliverable(name = '', unit = ''): DraftDeliverable {
  return { key: nextKey(), name, count: '1', unit }
}

export function unusedDeliverables(lines: Pick<DraftDeliverable, 'name'>[]): { label: string; name: string; unit: string }[] {
  const unused = deliverablePresets.filter((preset) => !lines.some((line) => line.name.trim() === preset.name))
  return [...unused.map((preset) => ({ ...preset, label: preset.name })), { label: '其他', name: '', unit: '' }]
}

export function newInstallment(percent: number): DraftInstallment {
  return { key: nextKey(), name: '', percent: percent > 0 ? String(percent) : '' }
}

function numberText(value: number): string {
  return value > 0 ? String(value) : ''
}

export function toAgreementDraft(agreement: DesignAgreement): DesignAgreementDraft {
  return {
    feeMode: agreement.feeMode,
    area: agreement.areaMilli > 0 ? formatQuantity(agreement.areaMilli) : '',
    unitPrice: numberText(agreement.unitPrice),
    lumpSum: numberText(agreement.lumpSum),
    taxRate: agreement.taxRate,
    deliverables: agreement.deliverables.map((line) => ({ key: nextKey(), name: line.name, count: numberText(line.count), unit: line.unit })),
    includedRevisions: String(agreement.includedRevisions),
    extraRevisionFee: numberText(agreement.extraRevisionFee),
    expectedDays: numberText(agreement.expectedDays),
    terms: agreement.terms,
    validUntil: agreement.validUntil,
    creditMode: agreement.creditMode ?? 'none',
    creditPercent: numberText(agreement.creditPercent),
    creditAmount: numberText(agreement.creditAmount),
    installments: agreement.installments.map((line) => ({ key: nextKey(), name: line.name, percent: numberText(line.percent) })),
    kept: { unitPrice: agreement.unitPrice, lumpSum: agreement.lumpSum, extraRevisionFee: agreement.extraRevisionFee, creditAmount: agreement.creditAmount ?? 0 },
  }
}

function within(value: number | null, highest: number): number | null {
  return value !== null && value >= 0 && value <= highest ? value : null
}

function optionalNumber(text: string, highest: number): number | null {
  return text.trim() === '' ? 0 : within(parseWholeNumber(text), highest)
}

const moneyLimits: Record<AgreementMoneyField, number> = { unitPrice: maxUnitPrice, lumpSum: maxLumpSum, extraRevisionFee: maxUnitPrice, creditAmount: maxLumpSum }

export function isAgreementMoney(field: AgreementField): field is AgreementMoneyField {
  return field in moneyLimits
}

function moneyOf(draft: DesignAgreementDraft, field: AgreementMoneyField): number | null {
  return draft[field].trim() === '' ? 0 : within(parseMoney(draft[field]), moneyLimits[field])
}

export function settleAgreementMoney(draft: DesignAgreementDraft, field: AgreementMoneyField): DesignAgreementDraft {
  const amount = moneyOf(draft, field)
  return amount === null || amount === draft.kept[field] ? draft : { ...draft, kept: { ...draft.kept, [field]: amount } }
}

function areaOf(text: string): number | null {
  return text.trim() === '' ? 0 : within(parseQuantity(text), maxAreaMilli)
}

export function toAgreementInput(draft: DesignAgreementDraft): DesignAgreementInput {
  return {
    feeMode: draft.feeMode,
    areaMilli: areaOf(draft.area) ?? 0,
    unitPrice: moneyOf(draft, 'unitPrice') ?? draft.kept.unitPrice,
    lumpSum: moneyOf(draft, 'lumpSum') ?? draft.kept.lumpSum,
    taxRate: draft.taxRate,
    deliverables: draft.deliverables.map(({ name, count, unit }) => ({ name, count: optionalNumber(count, maxCount) ?? 0, unit })),
    includedRevisions: optionalNumber(draft.includedRevisions, maxCount) ?? 0,
    extraRevisionFee: moneyOf(draft, 'extraRevisionFee') ?? draft.kept.extraRevisionFee,
    expectedDays: optionalNumber(draft.expectedDays, maxCount) ?? 0,
    terms: draft.terms,
    validUntil: draft.validUntil,
    creditMode: draft.creditMode,
    creditPercent: optionalNumber(draft.creditPercent, 100) ?? 0,
    creditAmount: moneyOf(draft, 'creditAmount') ?? draft.kept.creditAmount,
    installments: draft.installments.map(({ name, percent }) => ({ name, percent: optionalNumber(percent, 100) ?? 0 })),
  }
}

type FeeInput = Pick<DesignAgreementInput, 'feeMode' | 'areaMilli' | 'unitPrice' | 'lumpSum' | 'taxRate' | 'installments'>

export function agreementAmounts(input: FeeInput): { fee: number; tax: number; total: number; installments: DesignInstallment[] } {
  const fee = input.feeMode === 'area' ? lineAmount(input.areaMilli, input.unitPrice) : input.lumpSum
  const { tax, total } = quoteAmounts(fee, 0, input.taxRate)
  const amounts = splitByPercents(total, input.installments)
  return { fee, tax, total, installments: input.installments.map((line, index) => ({ ...line, amount: amounts[index].amount })) }
}

export function percentLeft(installments: Pick<DraftInstallment, 'percent'>[]): number {
  return 100 - installments.reduce((sum, line) => sum + (optionalNumber(line.percent, 100) ?? 0), 0)
}

export function previewAgreement(agreement: DesignAgreement, draft: DesignAgreementDraft): DesignAgreement {
  const input = toAgreementInput(draft)
  const amounts = agreementAmounts(input)
  const installments =
    percentLeft(draft.installments) === 0 ? amounts.installments : amounts.installments.map((line) => ({ ...line, amount: amountOfPercent(amounts.total, line.percent) }))
  return { ...agreement, ...input, ...amounts, credit: designCreditOf(input, amounts.fee), installments }
}

function feeProblem(draft: DesignAgreementDraft): AgreementProblem | null {
  if (draft.feeMode === 'lump') {
    return moneyOf(draft, 'lumpSum') ? null : { field: 'lumpSum', message: '請填設計費總價（整數）' }
  }
  if (!areaOf(draft.area)) {
    return { field: 'area', message: '請填坪數，例如 28.5' }
  }
  return moneyOf(draft, 'unitPrice') ? null : { field: 'unitPrice', message: '請填每坪單價（整數）' }
}

function creditProblem(draft: DesignAgreementDraft): AgreementProblem | null {
  if (draft.creditMode === 'percent') {
    return optionalNumber(draft.creditPercent, 100) ? null : { field: 'creditPercent', message: '請填 1 到 100 的整數，不折抵就選「不折抵」' }
  }
  if (draft.creditMode === 'none') {
    return null
  }
  const amount = moneyOf(draft, 'creditAmount')
  if (!amount) {
    return { field: 'creditAmount', message: '請填折抵金額（整數），不折抵就選「不折抵」' }
  }
  const { fee } = agreementAmounts(toAgreementInput(draft))
  return amount > fee ? { field: 'creditAmount', message: `折抵不能超過未稅設計費 ${formatMoney(fee)}` } : null
}

function deliverablesProblem(lines: DraftDeliverable[]): AgreementProblem | null {
  if (lines.length === 0) {
    return { field: 'deliverables', message: '至少列一項交付項目' }
  }
  const index = lines.findIndex((line) => !line.name.trim() || !optionalNumber(line.count, maxCount))
  return index < 0 ? null : { field: 'deliverables', message: `第 ${index + 1} 項要填名稱和數量，不需要就刪除` }
}

function installmentsProblem(input: DesignAgreementInput, draft: DesignAgreementDraft): AgreementProblem | null {
  if (draft.installments.length === 0) {
    return { field: 'installments', message: '至少列一期付款' }
  }
  const nameless = draft.installments.findIndex((line) => !line.name.trim())
  if (nameless >= 0) {
    return { field: 'installments', message: `第 ${nameless + 1} 期要填名稱` }
  }
  const left = percentLeft(draft.installments)
  if (left !== 0) {
    return { field: 'installments', message: `各期加起來要 100%，現在是 ${100 - left}%` }
  }
  const empty = agreementAmounts(input).installments.findIndex((line) => line.amount <= 0)
  return empty < 0 ? null : { field: 'installments', message: `第 ${empty + 1} 期金額是 0，請調整比例或刪除` }
}

function validUntilProblem(validUntil: string, today: string): AgreementProblem | null {
  if (!validUntil || (validUntil >= today && validUntil <= addDays(today, maxQuoteValidDaysAway))) {
    return null
  }
  return { field: 'validUntil', message: validUntil < today ? '這個日期已經過了，請改日期或清除' : '有效期限最多一年' }
}

export const termsBlank = '＿＿＿＿'

function termsProblem(terms: string): AgreementProblem | null {
  return terms.includes(termsBlank) ? { field: 'terms', message: `還有「${termsBlank}」沒填，請寫上您的做法，或刪掉那一點` } : null
}

export function agreementProblem(draft: DesignAgreementDraft, today: string): AgreementProblem | null {
  const counts: [AgreementField, number | null, string][] = [
    ['includedRevisions', optionalNumber(draft.includedRevisions, maxCount), '請填 0 到 999 的整數'],
    ['extraRevisionFee', moneyOf(draft, 'extraRevisionFee'), moneyExample],
    ['expectedDays', optionalNumber(draft.expectedDays, maxCount), '請填 0 到 999 的整數'],
  ]
  const wrong = counts.find(([, value]) => value === null)
  return (
    feeProblem(draft) ??
    creditProblem(draft) ??
    deliverablesProblem(draft.deliverables) ??
    (wrong ? { field: wrong[0], message: wrong[2] } : null) ??
    installmentsProblem(toAgreementInput(draft), draft) ??
    validUntilProblem(draft.validUntil, today) ??
    termsProblem(draft.terms)
  )
}

export function revisionText(agreement: Pick<DesignAgreementInput, 'includedRevisions' | 'extraRevisionFee' | 'taxRate'>): string {
  const included = agreement.includedRevisions > 0 ? `包含 ${agreement.includedRevisions} 次` : '不含修改'
  const extra =
    agreement.extraRevisionFee > 0 ? `每多一次 ${formatMoney(agreement.extraRevisionFee)}${agreement.taxRate > 0 ? `，另加 ${agreement.taxRate}% 營業稅` : ''}` : '再多的次數另行討論'
  return `${included}；${extra}`
}

export function agreementMessage(caseData: MessageCase, agreement: Pick<DesignAgreement, 'version' | 'total' | 'tax' | 'taxRate' | 'validUntil'> & Partial<Pick<DesignAgreement, 'credit'>>): string {
  const ready = agreement.version > 1 ? `設計委託單更新成第 ${agreement.version} 版了` : '設計委託單整理好了'
  const tax = agreement.tax > 0 ? `（含 ${agreement.taxRate}% 營業稅 ${formatMoney(agreement.tax)}）` : ''
  const credit = agreement.credit ? `，之後工程也交給我們可折抵 ${formatMoney(agreement.credit)}` : ''
  const validity = agreement.validUntil ? `，有效至 ${formatDay(agreement.validUntil)}` : ''
  return toCaseClient(caseData, `「${caseData.name}」的${ready}，設計費共 ${formatMoney(agreement.total)}${tax}${credit}${validity}。請點連結看交付內容和付款方式，沒問題的話請在連結上簽名，簽好就開始設計：`)
}

export function isOpenAgreement(agreement: Pick<DesignAgreement, 'status' | 'superseded' | 'shareToken'>): boolean {
  return agreement.status === 'sent' && !agreement.superseded && Boolean(agreement.shareToken)
}

export function sentAgreementLabel(agreement: Pick<DesignAgreement, 'status' | 'superseded' | 'shareToken'>): string {
  if (agreement.status === 'confirmed') {
    return '業主已簽名'
  }
  return agreement.superseded ? '已換新版' : '已停用'
}

export function olderAfterDelete(older: Pick<DesignAgreement, 'version' | 'status' | 'sentAt'>[]): string {
  const [latest] = [...older].filter((agreement) => agreement.sentAt).sort((a, b) => b.version - a.version)
  if (!latest) {
    return ''
  }
  const name = `第 ${latest.version} 版`
  return latest.status === 'confirmed'
    ? `業主簽過的${name}不變，繼續有效。`
    : `${name}不會自動重新開放簽名；要請業主改簽${name}，刪除後打開它按「重新傳給業主」。`
}
