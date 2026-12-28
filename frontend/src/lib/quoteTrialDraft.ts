import { clear } from './localDrafts.ts'
import { maxTradeCut, type QuoteTrial, type TrialEdit } from './quoteTrial.ts'
import { isFields, load, store } from './deviceStore.ts'

const trialKey = (quoteId: number) => `quoteTrial:${quoteId}`

const changeFields = ['quantity', 'unitPrice', 'unitCost', 'brandModel'] as const

function isEdit(value: unknown): value is TrialEdit {
  return isFields(value) && (value.how === 'drop' || value.how === 'later' || (value.how === 'change' && changeFields.every((field) => typeof value[field] === 'string')))
}

function isCut(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= maxTradeCut
}

export function loadLocalTrial(quoteId: number): QuoteTrial | null {
  return load<QuoteTrial>(
    trialKey(quoteId),
    (v) =>
      typeof v.id === 'string' &&
      typeof v.target === 'number' &&
      (v.discount === null || typeof v.discount === 'string') &&
      isFields(v.edits) &&
      Object.values(v.edits).every(isEdit) &&
      isFields(v.cuts) &&
      Object.values(v.cuts).every(isCut),
  )
}

export function saveLocalTrial(quoteId: number, trial: QuoteTrial): void {
  store(trialKey(quoteId), trial)
}

export function clearLocalTrial(quoteId: number): void {
  clear(trialKey(quoteId))
}
