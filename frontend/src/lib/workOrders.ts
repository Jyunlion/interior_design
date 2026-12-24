import type { CrewAssignment, CrewPriceMode, CrewWorkOrder, CrewWorkOrderDraft, CrewWorkOrderInput, ShareWorkOrder, ShareWorkOrderTerms, CrewPayMoment, WorkOrderLine, WorkOrderPayment, WorkOrderStage } from '../api/types.ts'
import { lineTitle, quantityText } from './crewPrices.ts'
import { formatMoney, formatQuantity, formatShortDateTime, lineAmount, parseMoney, parseQuantity } from './format.ts'
import { crewGreeting } from './greeting.ts'
import { payMoments, stagesText } from './payStages.ts'

type Series = Pick<CrewWorkOrder, 'series'>

export function currentWorkOrders<T extends Series>(orders: T[] | undefined): T[] {
  const latest = new Map<number, T>()
  for (const order of orders ?? []) {
    latest.set(order.series, order)
  }
  return [...latest.values()]
}

type Confirmable = Series & Pick<CrewWorkOrder, 'confirmedAt'>

export function pendingWorkOrders<T extends Confirmable>(orders: T[] | undefined): T[] {
  return currentWorkOrders(orders).filter((order) => !order.confirmedAt)
}

export function baseOrderConfirmed(orders: Confirmable[] | undefined): boolean {
  return (orders ?? []).some((order) => order.series === 0 && order.confirmedAt)
}

export function workOrderTitle(order: { extra: boolean; total: number }): string {
  if (!order.extra) {
    return '發包單'
  }
  return order.total < 0 ? '減作發包單' : '追加發包單'
}

export function designerOrderTitle(order: Pick<CrewWorkOrder, 'series' | 'total'>): string {
  return workOrderTitle({ extra: order.series > 0, total: order.total })
}

export function materialsText(withMaterials: boolean): string {
  return withMaterials ? '含料' : '不含料'
}

function monthDay(isoDate: string): string {
  const [, month, day] = isoDate.split('-').map(Number)
  return `${month}/${day}`
}

export function orderDatesText({ startsOn, endsOn }: { startsOn: string; endsOn: string }): string {
  if (!startsOn) {
    return ''
  }
  return startsOn === endsOn ? monthDay(startsOn) : `${monthDay(startsOn)}–${monthDay(endsOn)}`
}

type PaymentTerms = { payment: WorkOrderPayment; paymentNote: string; payStages?: WorkOrderStage[] }

export function paymentText({ payment, paymentNote, payStages = [] }: PaymentTerms): string {
  if (payment === 'installments') {
    const stages = stagesText(payStages)
    return `分次付：${stages && paymentNote ? `${stages}（${paymentNote}）` : stages || paymentNote}`
  }
  return payment === 'on_finish' ? '完工一次付' : ''
}

export type OrderStatus = { text: string; tone: 'confirmed' | 'overdue' | 'muted' }

export function orderStatus(order: Pick<CrewWorkOrder, 'confirmedAt' | 'confirmedBy' | 'objectedAt' | 'version' | 'asked'>): OrderStatus {
  if (order.confirmedAt) {
    return { text: `✓ ${order.confirmedBy} ${shortDay(order.confirmedAt)} 確認`, tone: 'confirmed' }
  }
  if (order.objectedAt) {
    return { text: '師傅說內容不對', tone: 'overdue' }
  }
  if (order.asked) {
    return { text: '照師傅說的改了，等他確認', tone: 'muted' }
  }
  return { text: order.version > 1 ? '改過，等師傅再確認' : '師傅還沒確認', tone: 'muted' }
}

function shortDay(iso: string): string {
  return formatShortDateTime(iso).split(' ')[0]
}

export type LineForm = { key: string; name: string; space: string; unit: string; quantity: string; price: string; deduction: boolean; sourceKey: string; changeOrderNumber: number }

export type WorkOrderForm = {
  extra: boolean
  basedOn: number
  mode: CrewPriceMode
  lines: LineForm[]
  lumpSum: string
  withMaterials: boolean | null
  startsOn: string
  endsOn: string
  payment: WorkOrderPayment
  percents: StagePercents
  paymentNote: string
  note: string
}

export type StagePercents = Record<CrewPayMoment, string>

export function stagePercents(stages: WorkOrderStage[] = []): StagePercents {
  const percents: StagePercents = { entry: '', finish: '', acceptance: '' }
  for (const { at, percent } of stages) {
    percents[at] = String(percent)
  }
  return percents
}

function filledPercents(percents: StagePercents): { at: CrewPayMoment; text: string }[] {
  return payMoments.map(({ at }) => ({ at, text: percents[at].trim() })).filter(({ text }) => text !== '' && text !== '0')
}

export function percentTotal(percents: StagePercents): number {
  return filledPercents(percents).reduce((sum, { text }) => sum + (parseMoney(text) ?? 0), 0)
}

function percentsProblem(percents: StagePercents): string {
  const filled = filledPercents(percents)
  if (filled.some(({ text }) => !((parseMoney(text) ?? 0) > 0))) {
    return '每期請填 1 到 100 的整數'
  }
  const total = percentTotal(percents)
  return filled.length > 0 && total !== 100 ? `各期加起來要 100%，現在是 ${total}%` : ''
}

let nextKey = 0

function newKey(): string {
  nextKey += 1
  return `line-${nextKey}`
}

export function lineForm(line: WorkOrderLine): LineForm {
  return {
    key: newKey(),
    name: line.name,
    space: line.space,
    unit: line.unit,
    quantity: formatQuantity(Math.abs(line.quantityMilli)),
    price: line.unitPrice ? String(line.unitPrice) : '',
    deduction: line.quantityMilli < 0,
    sourceKey: line.sourceKey,
    changeOrderNumber: line.changeOrderNumber,
  }
}

export function blankLine(): LineForm {
  return { key: newKey(), name: '', space: '', unit: '式', quantity: '1', price: '', deduction: false, sourceKey: '', changeOrderNumber: 0 }
}

function moneyText(amount: number): string {
  return amount ? String(amount) : ''
}

export function draftForm(draft: CrewWorkOrderDraft): WorkOrderForm {
  const { mode, startsOn, endsOn, payment, payStages, paymentNote, note } = draft
  return {
    extra: false,
    basedOn: 0,
    mode,
    lines: draft.lines.length > 0 ? draft.lines.map(lineForm) : [blankLine()],
    lumpSum: moneyText(draft.lumpSum),
    withMaterials: draft.materialsKnown ? draft.withMaterials : null,
    startsOn,
    endsOn,
    payment,
    percents: stagePercents(payStages),
    paymentNote,
    note,
  }
}

export function editForm(order: CrewWorkOrder, added: WorkOrderLine[] = []): WorkOrderForm {
  const { mode, withMaterials, startsOn, endsOn, payment, payStages, paymentNote, note } = order
  return {
    extra: order.series > 0,
    basedOn: order.id,
    mode,
    lines: [...order.lines, ...added].map(lineForm),
    lumpSum: moneyText(order.lumpSum),
    withMaterials,
    startsOn,
    endsOn,
    payment,
    percents: stagePercents(payStages),
    paymentNote,
    note,
  }
}

export function extraForm(base: Pick<CrewWorkOrder, 'withMaterials' | 'startsOn' | 'endsOn'>, lines: WorkOrderLine[]): WorkOrderForm {
  return {
    extra: true,
    basedOn: 0,
    mode: 'unit',
    lines: lines.length > 0 ? lines.map(lineForm) : [blankLine()],
    lumpSum: '',
    withMaterials: base.withMaterials,
    startsOn: base.startsOn,
    endsOn: base.endsOn,
    payment: '',
    percents: stagePercents(),
    paymentNote: '',
    note: '',
  }
}

function lineQuantity(line: LineForm): number {
  const quantity = parseQuantity(line.quantity) ?? 0
  return line.deduction ? 0 - quantity : quantity
}

export function lineFormAmount(line: LineForm): number {
  return lineAmount(lineQuantity(line), parseMoney(line.price) ?? 0)
}

export function formTotal(form: WorkOrderForm): number {
  return form.mode === 'lump' ? (parseMoney(form.lumpSum) ?? 0) : form.lines.reduce((sum, line) => sum + lineFormAmount(line), 0)
}

export type FormProblem = { message: string; line?: string }

const maxAmount = 99_999_999

function lineProblem(line: LineForm, mode: CrewPriceMode): string {
  if (!line.name.trim()) {
    return '有一項還沒填名稱，不要的話請移除'
  }
  const named = `「${line.name.trim()}」`
  if ((parseQuantity(line.quantity) ?? 0) <= 0 || !line.unit.trim()) {
    return `${named}請填大於 0 的數量和單位`
  }
  const price = parseMoney(line.price)
  return mode === 'unit' && (price === null || price <= 0 || price > maxAmount) ? `${named}請填單價，或改成「一個總價」` : ''
}

export function formProblem(form: WorkOrderForm): FormProblem | null {
  if (form.lines.length === 0) {
    return { message: '至少要有一個項目' }
  }
  for (const line of form.lines) {
    const message = lineProblem(line, form.mode)
    if (message) {
      return { message, line: line.key }
    }
  }
  const total = formTotal(form)
  if (total > maxAmount || total === 0 || (total < 0 && !form.extra)) {
    return { message: form.mode === 'lump' ? '總價請填大於 0 的整數' : '合計要大於 0' }
  }
  if (form.withMaterials === null) {
    return { message: '請選含料或不含料' }
  }
  if (!form.startsOn !== !form.endsOn || form.endsOn < form.startsOn) {
    return { message: '完成日不能早於進場日，或兩個都留空' }
  }
  if (form.payment !== 'installments') {
    return null
  }
  const message = percentsProblem(form.percents)
  if (message) {
    return { message }
  }
  return filledPercents(form.percents).length === 0 && !form.paymentNote.trim() ? { message: '請填各期幾 %，或寫怎麼付' } : null
}

export function orderInput(form: WorkOrderForm): CrewWorkOrderInput {
  const lump = form.mode === 'lump'
  return {
    extra: form.extra,
    basedOn: form.basedOn,
    mode: form.mode,
    lines: form.lines.map((line) => ({
      name: line.name.trim(),
      space: line.space.trim(),
      unit: line.unit.trim(),
      quantityMilli: lineQuantity(line),
      unitPrice: lump ? 0 : (parseMoney(line.price) ?? 0),
      sourceKey: line.sourceKey,
      changeOrderNumber: line.changeOrderNumber,
    })),
    lumpSum: lump ? (parseMoney(form.lumpSum) ?? 0) : 0,
    withMaterials: form.withMaterials ?? false,
    startsOn: form.startsOn,
    endsOn: form.endsOn,
    payment: form.payment,
    ...(form.payment === 'installments' && filledPercents(form.percents).length > 0 ? { payStages: filledPercents(form.percents).map(({ at, text }) => ({ at, percent: parseMoney(text) ?? 0 })) } : {}),
    paymentNote: form.payment === 'installments' ? form.paymentNote.trim() : '',
    note: form.note.trim(),
  }
}

type ShownLine = Pick<WorkOrderLine, 'name' | 'space' | 'unit' | 'quantityMilli' | 'unitPrice'>

function lineChanges(before: ShownLine[], after: ShownLine[]): string[] {
  const left = [...before]
  const changes: string[] = []
  for (const line of after) {
    const title = lineTitle(line)
    const same = left.findIndex((old) => lineTitle(old) === title)
    if (same < 0) {
      changes.push(`新增：${title} ${quantityText(line.quantityMilli, line.unit)}`)
      continue
    }
    const [old] = left.splice(same, 1)
    const [oldQuantity, quantity] = [old, line].map((shown) => quantityText(shown.quantityMilli, shown.unit))
    if (oldQuantity !== quantity) {
      changes.push(`${title}：${oldQuantity} 改成 ${quantity}`)
    }
    if (old.unitPrice && line.unitPrice && old.unitPrice !== line.unitPrice) {
      changes.push(`${title}單價：${formatMoney(old.unitPrice)} 改成 ${formatMoney(line.unitPrice)}`)
    }
  }
  return [...changes, ...left.map((line) => `拿掉：${lineTitle(line)} ${quantityText(line.quantityMilli, line.unit)}`)]
}

export function workOrderChanges(before: ShareWorkOrderTerms, after: ShareWorkOrderTerms): string[] {
  const reworded = (label: string, old: string, now: string) => (old === now ? [] : [`${label}：${old || '沒寫'} 改成 ${now || '沒寫'}`])
  return [
    ...reworded('合計', formatMoney(before.total), formatMoney(after.total)),
    ...lineChanges(before.lines, after.lines),
    ...reworded('材料', materialsText(before.withMaterials), materialsText(after.withMaterials)),
    ...reworded('日期', orderDatesText(before), orderDatesText(after)),
    ...reworded('付款', paymentText(before), paymentText(after)),
    ...(before.note === after.note ? [] : [after.note ? '備註有改' : '備註拿掉了']),
  ]
}

function orderAmountText(order: CrewWorkOrder): string {
  return `${order.asked ? '改過的' : ''}${designerOrderTitle(order)} ${formatMoney(order.total)}（${materialsText(order.withMaterials)}）`
}

const confirmLabel = '發包單我確認'

export function workOrderMessageLine(orders: CrewWorkOrder[], linked: boolean): string {
  return `${orders.map(orderAmountText).join('、')}${linked ? `，沒問題請在連結按「${confirmLabel}」` : ''}`
}

export function workOrderMessage(crew: Pick<CrewAssignment, 'caseName' | 'trade' | 'crewName'>, orders: CrewWorkOrder[], link: string): string {
  return `${crewGreeting(crew.crewName, '師傅您好')}，${crew.caseName} ${crew.trade.trim()}的${workOrderMessageLine(orders, true)}，哪裡不對也可以在連結裡說。\n${link}`
}

export function crewOrderWaiting(orders: Pick<ShareWorkOrder, 'confirmedAt' | 'objectedAt'>[]): boolean {
  return orders.some((order) => !order.confirmedAt && !order.objectedAt)
}

export type ExtrasHint = { title: string; lines: string[] }

export function extrasHint(extras: WorkOrderLine[]): ExtrasHint {
  const onlyLess = extras.every((line) => line.quantityMilli < 0)
  const which = extras.length > 1 ? `這 ${extras.length} 項` : '這項'
  return {
    title: onlyLess ? `${which}減作還沒從發包單扣掉` : `${which}追加還沒加進發包單`,
    lines: extras.map((line) => `${line.quantityMilli < 0 ? '減作 ' : ''}${lineTitle(line)} ${quantityText(Math.abs(line.quantityMilli), line.unit)}（變更單 #${line.changeOrderNumber}）`),
  }
}

export function newWorkOrderPath(caseId: number, trade: string, crewName: string): string {
  return `/cases/${caseId}?${new URLSearchParams({ tab: 'schedule', orderCrew: crewName, orderTrade: trade }).toString()}`
}
