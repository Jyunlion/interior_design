import type { CrewPriceLine, CrewPriceMode, CrewPriceReplyInput, CrewPriceSheet } from '../api/types.ts'
import { moneyExample, parseMoney } from './format.ts'

export type CrewPriceForm = {
  mode: CrewPriceMode
  prices: Record<number, string>
  declined: number[]
  lumpSum: string
  withMaterials: boolean | null
  validUntil: string
  remark: string
}

export function crewPriceForm(sheet: Pick<CrewPriceSheet, 'lines' | 'answer'>): CrewPriceForm {
  const { answer, lines } = sheet
  const prices: Record<number, string> = {}
  for (const priced of answer?.lines ?? []) {
    const line = lines.find((candidate) => candidate.id === priced.lineId)
    if (priced.unitPrice > 0 && line?.unit === priced.pricedUnit) {
      prices[priced.lineId] = String(priced.unitPrice)
    }
  }
  return {
    mode: answer?.mode ?? 'unit',
    prices,
    declined: (answer?.lines ?? []).filter((line) => line.declined).map((line) => line.lineId),
    lumpSum: answer?.lumpSum ? String(answer.lumpSum) : '',
    withMaterials: answer?.withMaterials ?? null,
    validUntil: answer?.validUntil ?? '',
    remark: answer?.remark ?? '',
  }
}

export function blankPrices(form: CrewPriceForm, lines: CrewPriceLine[]): CrewPriceLine[] {
  return form.mode === 'lump' ? [] : lines.filter((line) => !form.declined.includes(line.id) && !parseMoney(form.prices[line.id] ?? ''))
}

export type CrewPriceProblem = { message: string; lineId?: number }

function badAmount(text: string | undefined): boolean {
  const amount = parseMoney(text ?? '')
  return Boolean(text?.trim()) && (amount === null || amount < 0)
}

export function crewPriceProblem(form: CrewPriceForm, lines: CrewPriceLine[], submit: boolean): CrewPriceProblem | null {
  const bad = form.mode === 'unit' ? lines.find((line) => !form.declined.includes(line.id) && badAmount(form.prices[line.id])) : undefined
  if (bad) {
    return { message: `「${bad.name}」的單價${moneyExample}`, lineId: bad.id }
  }
  if (form.mode === 'lump' && badAmount(form.lumpSum)) {
    return { message: `總價${moneyExample}` }
  }
  if (!submit || lines.every((line) => form.declined.includes(line.id))) {
    return submit && form.withMaterials === null ? { message: '請選「含料」或「不含料」' } : null
  }
  if (form.mode === 'lump' ? !parseMoney(form.lumpSum) : blankPrices(form, lines).length === lines.length - form.declined.length) {
    return { message: form.mode === 'lump' ? '請填總價' : '請至少填一項單價，或改報一個總價' }
  }
  return form.withMaterials === null ? { message: '請選「含料」或「不含料」' } : null
}

export function crewPriceReply(form: CrewPriceForm, lines: CrewPriceLine[], submit: boolean, seen: string[]): CrewPriceReplyInput {
  return {
    mode: form.mode,
    lines: lines.map((line) => ({ lineId: line.id, unitPrice: form.mode === 'unit' ? (parseMoney(form.prices[line.id] ?? '') ?? 0) : 0, declined: form.declined.includes(line.id) })),
    lumpSum: form.mode === 'lump' ? (parseMoney(form.lumpSum) ?? 0) : 0,
    withMaterials: form.withMaterials,
    validUntil: form.validUntil,
    remark: form.remark,
    submit,
    seen,
  }
}
