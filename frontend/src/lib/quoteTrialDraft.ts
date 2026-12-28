import { clear } from './localDrafts.ts'
import type { QuoteTrial, TrialEdit } from './quoteTrial.ts'
import { isFields, load, store } from './deviceStore.ts'

export const maxTradeCut = 50

export function trialTouched({ edits, cuts, discount }: QuoteTrial): boolean {
  return Object.keys(edits).length > 0 || Object.keys(cuts).length > 0 || discount !== null
}

const trialKey = (quoteId: number) => `quoteTrial:${quoteId}`

const costAnswers: unknown[] = [undefined, 'same-rate', 'unknown', 'typed']

const changeFields = ['quantity', 'unitPrice', 'unitCost', 'brandModel'] as const

function isEdit(value: unknown): value is TrialEdit {
  return isFields(value) && (value.how === 'drop' || value.how === 'later' || (value.how === 'change' && changeFields.every((field) => typeof value[field] === 'string') && costAnswers.includes(value.cost)))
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
      Object.values(v.cuts).every(isCut) &&
      (v.cutCosts === undefined || (isFields(v.cutCosts) && Object.values(v.cutCosts).every((answer) => answer === 'same-rate' || answer === 'unknown'))),
  )
}

export function saveLocalTrial(quoteId: number, trial: QuoteTrial): void {
  store(trialKey(quoteId), trial)
}

const withClientKey = 'quoteTrialWithClient'

export function wasWithClient(): boolean {
  return load<{ on: true }>(withClientKey, ({ on }) => on === true) !== null
}

export function saveWithClient(together: boolean): void {
  if (together) {
    store(withClientKey, { on: true })
  } else {
    clear(withClientKey)
  }
}

export function clearLocalTrial(quoteId: number): void {
  clear(trialKey(quoteId))
}
