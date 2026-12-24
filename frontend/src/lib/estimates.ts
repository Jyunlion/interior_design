import type { ClientEstimate, Estimate, EstimateInput, EstimateLevel, EstimateLineBasis, EstimateLineInput, EstimateRange, EstimateSource, EstimateSuggestion, IntakeHouseType } from '../api/types.ts'
import { clientGreeting, type MessageCase } from './clientMessages.ts'
import { formatQuantity, moneyExample, parseMoney, parseQuantity, unbrokenMoney } from './format.ts'
import { businessTax } from './tax.ts'
import { tradeKey } from './tradeKey.ts'

export const estimateLevels: { key: EstimateLevel; label: string }[] = [
  { key: 'basic', label: '基本' },
  { key: 'standard', label: '中等' },
  { key: 'premium', label: '講究' },
]

export const maxEstimateLines = 40
export const maxEstimateNameLength = 40
export const maxEstimateTextLength = 500

const maxAreaMilli = 10_000_000
const maxAmount = 1_000_000_000

const excludedPresets = ['冷氣', '家電', '活動家具', '窗簾', '設計費']

export function estimatePath(caseId: number): string {
  return `/cases/${caseId}/estimate`
}

export function levelLabel(level: EstimateLevel): string {
  return estimateLevels.find((option) => option.key === level)?.label ?? ''
}

export type DraftEstimateLine = { key: number; name: string; included: boolean; low: string; high: string; kept: EstimateRange; basis: EstimateLineBasis; cases: number }

export type EstimateDraft = {
  area: string
  houseType: IntakeHouseType
  level: EstimateLevel
  taxRate: number
  lines: DraftEstimateLine[]
  raises: string
  lowers: string
}

export type EstimateField = 'area' | 'houseType' | 'lines' | 'newLine' | `line-${number}`

export type EstimateProblem = { field: EstimateField; message: string }

let lastKey = 0

export function newEstimateLine(name: string, included: boolean): DraftEstimateLine {
  lastKey += 1
  return { key: lastKey, name: name.trim(), included, low: '', high: '', kept: { low: 0, high: 0 }, basis: '', cases: 0 }
}

function amountText(amount: number): string {
  return amount > 0 ? amount.toLocaleString('en-US') : ''
}

function toDraftLine(line: EstimateLineInput): DraftEstimateLine {
  return { ...newEstimateLine(line.name, line.included), low: amountText(line.low), high: amountText(line.high), kept: { low: line.low, high: line.high }, basis: line.basis, cases: line.cases }
}

export function toEstimateDraft(estimate: EstimateInput): EstimateDraft {
  return {
    area: estimate.areaMilli > 0 ? formatQuantity(estimate.areaMilli) : '',
    houseType: estimate.houseType,
    level: estimate.level,
    taxRate: estimate.taxRate,
    lines: estimate.lines.map(toDraftLine),
    raises: estimate.raises,
    lowers: estimate.lowers,
  }
}

export function areaMilliOf(text: string): number | null {
  const area = text.trim() === '' ? 0 : parseQuantity(text)
  return area !== null && area >= 0 && area <= maxAreaMilli ? area : null
}

function amountOf(text: string): number | null {
  const amount = text.trim() === '' ? 0 : parseMoney(text)
  return amount !== null && amount >= 0 && amount <= maxAmount ? amount : null
}

export function toEstimateInput(draft: EstimateDraft): EstimateInput {
  return {
    areaMilli: areaMilliOf(draft.area) ?? 0,
    houseType: draft.houseType,
    level: draft.level,
    taxRate: draft.taxRate,
    lines: draft.lines.map(({ name, included, low, high, kept, basis, cases }) => ({ name, included, low: amountOf(low) ?? kept.low, high: amountOf(high) ?? kept.high, basis, cases })),
    raises: draft.raises,
    lowers: draft.lowers,
  }
}

export function withoutUnreadable(draft: EstimateDraft): EstimateDraft {
  return { ...draft, lines: draft.lines.map((line) => ({ ...line, kept: { low: 0, high: 0 } })) }
}

function isPriced({ low, high }: EstimateRange): boolean {
  return low > 0 && high >= low
}

function sum(ranges: EstimateRange[]): EstimateRange {
  return ranges.reduce((total, range) => ({ low: total.low + range.low, high: total.high + range.high }), { low: 0, high: 0 })
}

export function estimateAmounts(lines: Pick<EstimateLineInput, 'included' | 'low' | 'high'>[], taxRate: number): { subtotal: EstimateRange; tax: EstimateRange; total: EstimateRange } {
  const subtotal = sum(lines.filter((line) => line.included && isPriced(line)))
  const tax = { low: businessTax(subtotal.low, taxRate), high: businessTax(subtotal.high, taxRate) }
  return { subtotal, tax, total: sum([subtotal, tax]) }
}

export function clientEstimate(input: EstimateInput): ClientEstimate {
  const { areaMilli, houseType, level, taxRate, raises, lowers, lines } = input
  return {
    areaMilli,
    houseType,
    level,
    taxRate,
    raises,
    lowers,
    ...estimateAmounts(lines, taxRate),
    included: lines.filter((line) => line.included).map(({ name, low, high }) => ({ name, low, high })),
    excluded: lines.filter((line) => !line.included).map((line) => line.name),
  }
}

function isBlank(line: DraftEstimateLine): boolean {
  return line.included && line.low.trim() === '' && line.high.trim() === ''
}

export function blankLines(lines: DraftEstimateLine[]): DraftEstimateLine[] {
  return lines.filter(isBlank)
}

export function withoutBlankLines(lines: DraftEstimateLine[]): DraftEstimateLine[] {
  return lines.filter((line) => !isBlank(line))
}

function lineProblem(line: DraftEstimateLine): string {
  const low = amountOf(line.low)
  const high = amountOf(line.high)
  if (low === null || high === null) {
    return `「${line.name}」的金額看不懂，${moneyExample}`
  }
  if (low === 0 || high === 0) {
    return `「${line.name}」要填最低和最高金額`
  }
  return high < low ? `「${line.name}」的最高金額不能比最低少` : ''
}

export function unusableLines(lines: DraftEstimateLine[]): DraftEstimateLine[] {
  return lines.filter((line) => line.included && !isBlank(line) && lineProblem(line) !== '')
}

export type EditedAmount = { key: number; typing: boolean }

export function lineWarning(line: DraftEstimateLine, edited: EditedAmount | null): string {
  if (isBlank(line)) {
    return ''
  }
  if (edited?.key !== line.key) {
    return lineProblem(line)
  }
  const halfFilled = line.low.trim() === '' || line.high.trim() === ''
  return edited.typing || halfFilled ? '' : lineProblem(line)
}

export function leftOutText(lines: DraftEstimateLine[], edited: EditedAmount | null): string {
  const names = lines.filter((line) => line.included && lineWarning(line, edited) !== '').map((line) => `「${line.name}」`)
  return names.length > 0 ? `${names.join('')}金額還沒填對，沒有算進去` : ''
}

export function estimateProblem(draft: EstimateDraft): EstimateProblem | null {
  if (!areaMilliOf(draft.area)) {
    return { field: 'area', message: '請填坪數，例如 28.5' }
  }
  if (!draft.houseType) {
    return { field: 'houseType', message: '請選屋況' }
  }
  const included = draft.lines.filter((line) => line.included)
  if (included.length === 0) {
    return { field: 'lines', message: '至少要有一個包含的項目' }
  }
  return firstLineProblem(included)
}

export function firstLineProblem(lines: DraftEstimateLine[]): EstimateProblem | null {
  const wrong = lines.find((line) => lineProblem(line) !== '')
  return wrong ? { field: `line-${wrong.key}`, message: lineProblem(wrong) } : null
}

export function newLineProblem(lines: DraftEstimateLine[], name: string): string {
  if (tradeKey(name) === '') {
    return '請填項目名稱'
  }
  if (lines.length >= maxEstimateLines) {
    return `最多 ${maxEstimateLines} 個項目`
  }
  const same = lines.find((line) => tradeKey(line.name) === tradeKey(name))
  return same ? `已經有「${same.name}」了` : ''
}

export function unusedExclusions(lines: Pick<DraftEstimateLine, 'name'>[]): string[] {
  return excludedPresets.filter((preset) => !lines.some((line) => tradeKey(line.name) === tradeKey(preset)))
}

function suggested(line: EstimateLineInput | undefined): Pick<DraftEstimateLine, 'low' | 'high' | 'kept' | 'basis' | 'cases'> {
  const { low, high, kept, basis, cases } = line ? toDraftLine(line) : newEstimateLine('', true)
  return { low, high, kept, basis, cases }
}

export function suggestedLine(suggestion: EstimateSuggestion | null, name: string): EstimateLineInput | undefined {
  return suggestion?.lines.find((line) => tradeKey(line.name) === tradeKey(name))
}

export function applySuggestion(draft: EstimateDraft, next: EstimateSuggestion, previous: EstimateSuggestion | null, removed: string[]): EstimateDraft {
  const kept = draft.lines.map((line) => (line.basis === 'manual' ? line : { ...line, ...suggested(suggestedLine(next, line.name)) }))
  const known = new Set([...draft.lines.map((line) => tradeKey(line.name)), ...removed.map(tradeKey)])
  const added = next.lines.filter((line) => line.basis !== '' && !known.has(tradeKey(line.name))).map(toDraftLine)
  return {
    ...draft,
    lines: [...kept, ...added].slice(0, maxEstimateLines),
    raises: draft.raises === (previous?.raises ?? next.raises) ? next.raises : draft.raises,
    lowers: draft.lowers === (previous?.lowers ?? next.lowers) ? next.lowers : draft.lowers,
  }
}

export function withSuggestedAmounts(line: DraftEstimateLine, suggestion: EstimateSuggestion | null): DraftEstimateLine {
  return { ...line, ...suggested(suggestedLine(suggestion, line.name)) }
}

export function basisText(line: Pick<DraftEstimateLine, 'basis' | 'cases'>, hasArea = true): string {
  if (!hasArea && line.basis === '') {
    return '先填坪數'
  }
  switch (line.basis) {
    case 'cases':
      return `依 ${line.cases} 個舊案`
    case 'remembered':
      return '上次填的'
    case 'manual':
      return '自己填的'
    default:
      return line.cases > 0 ? `只有 ${line.cases} 個舊案，請自己填` : '請自己填'
  }
}

export function sourceText(source: EstimateSource, houseType: string): string {
  const missing = source.missingArea > 0 ? `另有 ${source.missingArea} 個簽過的案件沒填坪數，補上就會算進來。` : ''
  if (source.cases < source.needed) {
    const found = source.cases > 0 ? `簽過報價、有坪數的舊案只有 ${source.cases} 個` : '還沒有簽過報價、有坪數的舊案'
    return `${found}，不到 ${source.needed} 個就不建議金額，請照經驗填。傳給業主後會記住，下次直接帶入。${missing}`
  }
  const [from, to] = [source.from, source.to].map((day) => day.slice(0, 7).replace('-', '/'))
  const period = from === to ? from : `${from} 到 ${to}`
  const pool = source.sameHouseType || !houseType ? `${source.cases} 個${houseType}舊案` : `全部 ${source.cases} 個舊案（同屋況的不到 ${source.needed} 個）`
  return `建議金額來自你簽過的報價：${pool}，簽約時間 ${period}。${missing}`
}

export function estimateStatus({ status, givenAt }: Pick<Estimate, 'status' | 'givenAt'>): { status: string; label?: string } {
  if (status === 'draft') {
    return { status }
  }
  return givenAt ? { status: 'sent', label: '已傳給業主' } : { status: 'draft', label: '還沒傳給業主' }
}

export function rangeText({ low, high }: EstimateRange): string {
  return low === high ? unbrokenMoney(low) : `${unbrokenMoney(low)}～${high.toLocaleString('en-US')}`
}

export function budgetText(budget: number, total: EstimateRange): { text: string; over: boolean } | null {
  if (budget <= 0 || total.high <= 0) {
    return null
  }
  if (total.low > budget) {
    return { text: `最低也超出預算 ${unbrokenMoney(total.low - budget)}`, over: true }
  }
  if (total.high > budget) {
    return { text: `最高會超出預算 ${unbrokenMoney(total.high - budget)}`, over: true }
  }
  return { text: '最高也在預算內', over: false }
}

export function estimateMessage(caseData: MessageCase, estimate: Pick<Estimate, 'version' | 'total' | 'taxRate'>): string {
  const ready = estimate.version > 1 ? `裝修概算更新成第 ${estimate.version} 版了` : '裝修概算整理好了'
  const tax = estimate.taxRate > 0 ? '含稅' : '未稅'
  return `${clientGreeting(caseData)}，「${caseData.name}」的${ready}，大概 ${rangeText(estimate.total)}（${tax}）。這是概算，不是報價；點連結看包含哪些、哪些要另外算：`
}

export function settleAmount(line: DraftEstimateLine, side: 'low' | 'high'): DraftEstimateLine {
  const amount = amountOf(line[side])
  return amount === null ? line : { ...line, [side]: amountText(amount), kept: { ...line.kept, [side]: amount } }
}
