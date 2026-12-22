import type { Selection } from '../api/types.ts'
import { parseMoney, unbrokenMoney } from './format.ts'

export const priceChoices = [
  { key: 'unstated', label: '不寫' },
  { key: 'included', label: '已含在報價' },
  { key: 'extra', label: '加價' },
  { key: 'deduct', label: '減價' },
] as const

export type PriceChoice = (typeof priceChoices)[number]['key']

export type PriceForm = { choice: PriceChoice; amount: string }

type PriceDelta = Selection['priceDelta']

export function toPriceForm(delta: PriceDelta): PriceForm {
  if (delta === null || delta === undefined) {
    return { choice: 'unstated', amount: '' }
  }
  if (delta === 0) {
    return { choice: 'included', amount: '' }
  }
  return { choice: delta > 0 ? 'extra' : 'deduct', amount: String(Math.abs(delta)) }
}

export function needsAmount(choice: PriceChoice): boolean {
  return choice === 'extra' || choice === 'deduct'
}

export function readPriceForm(form: PriceForm): { delta: number | null } | { error: string } {
  if (!needsAmount(form.choice)) {
    return { delta: form.choice === 'included' ? 0 : null }
  }
  const amount = parseMoney(form.amount)
  if (amount === null || amount <= 0) {
    return { error: '請填差多少錢，只填大於 0 的整數' }
  }
  return { delta: form.choice === 'extra' ? amount : -amount }
}

export function signedMoney(amount: number): string {
  return `${amount < 0 ? '減' : '加'} ${unbrokenMoney(Math.abs(amount))}`
}

export function priceDeltaText(delta: PriceDelta): string {
  if (delta === null || delta === undefined) {
    return ''
  }
  return delta === 0 ? '已含在報價' : signedMoney(delta)
}

export function hasPrice(selection: Pick<Selection, 'priceDelta'>): boolean {
  return priceDeltaText(selection.priceDelta) !== ''
}

export function sumPrices(selections: Pick<Selection, 'priceDelta'>[]): number {
  return selections.reduce((sum, selection) => sum + (selection.priceDelta ?? 0), 0)
}

export function untaxedNote(taxRate: number): string {
  return taxRate > 0 ? `（未含 ${taxRate}% 營業稅）` : ''
}

export function pickedTotalText(picks: Pick<Selection, 'priceDelta'>[], taxRate: number): string {
  const total = sumPrices(picks)
  if (total !== 0) {
    return `您選的和報價相比，合計${signedMoney(total)}${untaxedNote(taxRate)}`
  }
  return picks.some((pick) => pick.priceDelta) ? '您選的加減相抵，和報價金額相同' : '您選的都已含在報價，不加價'
}
