import type { MaterialOrder, Selection, SelectionInput, SelectionSwap, SurfaceSchedule, SwapCrew } from '../api/types.ts'
import { formatDay } from './schedule.ts'
import { formatQuantity, lineAmount, parseMoney, parseQuantity } from './format.ts'
import { crewGreeting } from './greeting.ts'
import { needsAmount, swapDelta, toPriceForm, type PriceForm, type Priced } from './selectionPrice.ts'
import { selectionTitle } from './selections.ts'
import { quoteTenths, quoteUnit, scheduleRooms } from './surfaces.ts'

export type SwapQuantity = Pick<SelectionSwap, 'quantityMilli' | 'unit'>

export type SwapPriceForm = PriceForm & { quantity: string; unit: string }

export type SwapPriceError = { field: 'amount' | 'quantity' | 'unit'; error: string }

export const maxUnit = 10

export function exactUnitPrice(total: number, quantityMilli: number): number | null {
  const each = quantityMilli > 0 ? Math.round((total * 1000) / quantityMilli) : 0
  return each > 0 && lineAmount(quantityMilli, each) === total ? each : null
}

export function toSwapPriceForm(input: Pick<SelectionInput, 'priceDelta' | 'quantityMilli' | 'unit'>, original: Priced, known: SwapQuantity): SwapPriceForm {
  const form = toPriceForm(swapDelta(original, input))
  const { quantityMilli, unit } = input.quantityMilli ? { quantityMilli: input.quantityMilli, unit: input.unit ?? '' } : known
  const counted = { quantity: quantityMilli > 0 ? formatQuantity(quantityMilli) : '', unit }
  if (!needsAmount(form.choice)) {
    return { ...form, ...counted }
  }
  const each = exactUnitPrice(Number(form.amount), quantityMilli)
  return each === null ? { ...form, quantity: '', unit: '' } : { ...form, amount: String(each), ...counted }
}

function readQuantity({ quantity, unit }: SwapPriceForm): SwapQuantity | SwapPriceError {
  if (quantity.trim() === '') {
    return { quantityMilli: 0, unit: '' }
  }
  const quantityMilli = parseQuantity(quantity)
  if (quantityMilli === null || quantityMilli <= 0) {
    return { field: 'quantity', error: '數量請填大於 0 的數字，最多 3 位小數' }
  }
  return unit.trim() ? { quantityMilli, unit: unit.trim() } : { field: 'unit', error: '有填數量就要填單位' }
}

export function swapTotal(form: SwapPriceForm): number | null {
  const quantity = readQuantity(form)
  const amount = parseMoney(form.amount)
  return needsAmount(form.choice) && 'unit' in quantity && quantity.quantityMilli > 0 && amount !== null && amount > 0
    ? (form.choice === 'extra' ? 1 : -1) * lineAmount(quantity.quantityMilli, amount)
    : null
}

export function readSwapPrice(form: SwapPriceForm, original: Priced): (SwapQuantity & { delta: number | null }) | SwapPriceError {
  const quantity = readQuantity(form)
  if ('error' in quantity) {
    return quantity
  }
  if (form.choice === 'unstated') {
    return { ...quantity, delta: null }
  }
  const before = original.priceDelta ?? 0
  if (form.choice === 'included') {
    return { ...quantity, delta: before }
  }
  const amount = parseMoney(form.amount)
  if (amount === null || amount <= 0) {
    return { field: 'amount', error: '請填差多少錢，只填大於 0 的整數' }
  }
  return { ...quantity, delta: before + (swapTotal(form) ?? (form.choice === 'extra' ? amount : -amount)) }
}

export function measuredQuantity(schedule: SurfaceSchedule, selectionId: number): SwapQuantity {
  const covered = scheduleRooms(schedule).flatMap(({ surfaces }) =>
    surfaces.flatMap(({ surface, main, parts }) => [main, ...parts].flatMap(({ choice, amount }) => (choice?.id === selectionId && amount ? [{ surface, amount }] : []))),
  )
  const units = [...new Set(covered.map(({ surface }) => quoteUnit(surface)))]
  if (units.length !== 1) {
    return { quantityMilli: 0, unit: '' }
  }
  return { quantityMilli: quoteTenths(covered.reduce((sum, { amount }) => sum + amount, 0), covered[0].surface) * 100, unit: units[0] }
}

export function swapOrderLine({ vendor, arrivedOn, expectedOn }: Pick<MaterialOrder, 'vendor' | 'arrivedOn' | 'expectedOn'>): string {
  const from = vendor ? `向${vendor}` : ''
  if (arrivedOn) {
    return `原本的${from ? `（${vendor}）` : ''}已經到貨，先問能不能退換`
  }
  return `原本的已經${from}下訂${expectedOn ? `，${formatDay(expectedOn)}會到` : ''}，先跟廠商說暫緩`
}

const crewStates: Record<SwapCrew['state'], string> = {
  seen: '看過原本這一款',
  confirmed: '確認過進場，照原本這一款準備',
  started: '已經進場，可能已經在做',
  done: '已經完工，要換就得拆掉重做',
}

export function swapCrewLine({ trade, crewName, state }: Pick<SwapCrew, 'trade' | 'crewName' | 'state'>): string {
  return `${crewName ? `${trade}（${crewName}）` : `${trade}師傅`}${crewStates[state]}`
}

export function pauseMessage({ crewName }: Pick<SwapCrew, 'crewName'>, caseName: string, original: Pick<Selection, 'location' | 'item' | 'spec'>, link: string): string {
  return [
    `${crewGreeting(crewName, '師傅您好')}，「${caseName}」的${selectionTitle(original)}，業主想換款。`,
    `原本的「${original.spec}」請先暫停，還沒做的先不要做。`,
    '業主決定後我再跟您說，謝謝！',
    ...(link ? [`現在的內容請看連結：${link}`] : []),
  ].join('\n')
}
