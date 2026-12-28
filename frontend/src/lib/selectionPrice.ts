import type { Selection } from '../api/types.ts'
import { parseMoney, unbrokenMoney } from './format.ts'

export const priceChoices = [
  { key: 'unstated', label: '不寫' },
  { key: 'included', label: '已含在報價' },
  { key: 'extra', label: '加價' },
  { key: 'deduct', label: '減價' },
] as const

export const ownPriceChoices = [
  { key: 'unstated', label: '不寫' },
  { key: 'extra', label: '大約多少' },
] as const

export type PriceChoice = (typeof priceChoices)[number]['key']

export type PriceForm = { choice: PriceChoice; amount: string }

type PriceDelta = Selection['priceDelta']

export type Priced = Pick<Selection, 'priceDelta'>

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

export function ownPriceForm(form: PriceForm): PriceForm {
  return form.choice === 'extra' ? form : { choice: 'unstated', amount: '' }
}

export function readOwnPriceForm(form: PriceForm): ReturnType<typeof readPriceForm> {
  const read = readPriceForm(ownPriceForm(form))
  return 'error' in read ? { ...read, error: '請填大約多少錢，只填大於 0 的整數' } : read
}

export function readPriceForm(form: PriceForm): { delta: number | null } | { field: 'amount'; error: string } {
  if (!needsAmount(form.choice)) {
    return { delta: form.choice === 'included' ? 0 : null }
  }
  const amount = parseMoney(form.amount)
  if (amount === null || amount <= 0) {
    return { field: 'amount', error: '請填差多少錢，只填大於 0 的整數' }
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

export function offeredPriceText(delta: PriceDelta): string {
  return delta && delta > 0 ? `報價外另加 ${unbrokenMoney(delta)}` : priceDeltaText(delta)
}

export function ownPurchaseText({ priceDelta, clientBuys }: Pick<Selection, 'priceDelta' | 'clientBuys'>, buyer: '您' | '業主'): string {
  if (!clientBuys) {
    return ''
  }
  return priceDelta && priceDelta > 0 ? `約 ${unbrokenMoney(priceDelta)}，${buyer}自己買` : `${buyer}自己買`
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

export function pickedTotalText(picks: Pick<Selection, 'priceDelta'>[], taxRate: number, swapping = false): string {
  const total = sumPrices(picks)
  const compared = swapping ? '原本' : '報價'
  if (total !== 0) {
    return `您選的和${compared}相比，合計${signedMoney(total)}${untaxedNote(taxRate)}`
  }
  return picks.some((pick) => pick.priceDelta) ? `您選的加減相抵，和${compared}金額相同` : swapping ? '您選的和原本同價，不加價' : '您選的都已含在報價，不加價'
}

export function swapDelta(original: Priced, option: Priced): number | null {
  return typeof option.priceDelta === 'number' ? option.priceDelta - (original.priceDelta ?? 0) : null
}

export function swapPriceText(original: Priced, option: Priced): string {
  const delta = swapDelta(original, option)
  if (delta === null) {
    return ''
  }
  return delta === 0 ? '和原本同價' : `比原本${signedMoney(delta)}`
}
