import type { OutletAdditionInput, OutletInput } from '../api/types.ts'
import { foldText, listChanges, wholeHome } from './clientList.ts'
import { clientGreeting, type MessageCase } from './clientMessages.ts'
import type { ListCount } from './listQuote.ts'
import type { SizeRule } from './sizeCheck.ts'

export const maxOutletKind = 20
export const maxOutletPurpose = 40
export const maxOutletNote = 100
export const maxOutletQuantity = 99
export const outletHeightRule: SizeRule = { label: '離地高度', usual: [0, 280], allowed: [0, 400], whole: true }
export const requestedKind = '業主想加'
export const commonHeights = [30, 60, 110, 120]

export const outletKinds: { kind: string; heightCm: number | null }[] = [
  { kind: '雙插', heightCm: 30 },
  { kind: '單插', heightCm: 30 },
  { kind: '專用迴路', heightCm: 110 },
  { kind: 'USB 插座', heightCm: 60 },
  { kind: '網路', heightCm: 30 },
  { kind: '電視', heightCm: 30 },
  { kind: '單切開關', heightCm: 120 },
  { kind: '雙切開關', heightCm: 120 },
  { kind: '燈具出線', heightCm: null },
]

export const blankOutletRequest: OutletAdditionInput = { space: wholeHome, purpose: '' }

export function blankOutlet(space: string): OutletInput {
  return { space, ...outletKinds[0], quantity: 1, purpose: '', note: '' }
}

export function usualHeight(kind: string): number | null {
  return outletKinds.find((known) => known.kind === kind)?.heightCm ?? null
}

export function heightUndecided({ kind, heightCm }: Pick<OutletInput, 'kind' | 'heightCm'>): boolean {
  return heightCm === null && outletKinds.find((known) => known.kind === kind)?.heightCm !== null
}

export function heightText(heightCm: number | null): string {
  return heightCm === null ? '高度未定' : `離地 ${heightCm} cm`
}

export function outletTitle({ space, kind, purpose }: Pick<OutletInput, 'space' | 'kind' | 'purpose'>): string {
  return `${space}：${kind}${purpose ? `（${purpose}）` : ''}`
}

export function requestTitle({ space, purpose }: OutletAdditionInput): string {
  return `${space}：${purpose}`
}

export function outletSpecText({ kind, quantity, heightCm, purpose }: OutletInput): string {
  return [`${kind} ×${quantity}`, purpose, heightText(heightCm)].filter(Boolean).join('・')
}

function outletKey({ space, kind, heightCm, purpose }: OutletInput): string {
  return [space.trim() || wholeHome, kind, String(heightCm), purpose].map(foldText).join('\n')
}

export function outletListed(listed: OutletInput[], input: OutletInput): boolean {
  return listed.some((outlet) => outletKey(outlet) === outletKey(input))
}

function decided(listed: OutletInput, input: OutletInput): boolean {
  const heightCm = input.purpose ? listed.heightCm : input.heightCm
  return outletKey(listed) === outletKey({ ...input, heightCm })
}

export function notListed(listed: OutletInput[], inputs: OutletInput[]): OutletInput[] {
  return inputs.filter((input) => !listed.some((outlet) => decided(outlet, input)))
}

export function requestListed(listed: Pick<OutletInput, 'space' | 'purpose'>[], { space, purpose }: OutletAdditionInput): boolean {
  return listed.some((line) => foldText(line.space) === foldText(space.trim() || wholeHome) && foldText(line.purpose) === foldText(purpose))
}

export function outletPending({ kind, checking }: { kind: string; checking?: boolean }): boolean {
  return Boolean(checking) || kind === requestedKind
}

type CountedOutlet = Pick<OutletInput, 'space' | 'kind' | 'quantity'>

export function outletUnit(kind: string): string {
  return kind.includes('迴路') ? '迴' : '處'
}

function kindOrder(kind: string): number {
  const index = outletKinds.findIndex((known) => foldText(known.kind) === foldText(kind))
  return index < 0 ? outletKinds.length : index
}

export function countOutlets(outlets: CountedOutlet[]): ListCount[] {
  const counts = new Map<string, ListCount>()
  for (const { space, kind, quantity } of outlets) {
    if (kind === requestedKind) {
      continue
    }
    const counted = counts.get(foldText(kind)) ?? { kind, unit: outletUnit(kind), count: 0, spaces: [] }
    const known = counted.spaces.find((entry) => entry.space === space)
    const spaces = known ? counted.spaces.map((entry) => (entry === known ? { space, count: entry.count + quantity } : entry)) : [...counted.spaces, { space, count: quantity }]
    counts.set(foldText(kind), { ...counted, count: counted.count + quantity, spaces })
  }
  return [...counts.values()].sort((a, b) => kindOrder(a.kind) - kindOrder(b.kind))
}

export function outletCount(lines: CountedOutlet[]): number {
  return countOutlets(lines).reduce((sum, { count }) => sum + count, 0)
}

export function outletsTotalText(lines: CountedOutlet[]): string {
  const total = outletCount(lines)
  return total > 0 ? `共 ${total} 個：${countOutlets(lines).map(({ kind, count }) => `${kind} ${count}`).join('、')}` : ''
}

export function outletsSummary(lines: CountedOutlet[]): string {
  const total = outletsTotalText(lines)
  const requested = lines.filter(({ kind }) => kind === requestedKind).length
  return [total, requested > 0 && `${total && '另有 '}${requested} 項業主想加的還沒填規格`].filter(Boolean).join('，')
}

function centimeters(heightCm: number | null): string {
  return heightCm === null ? '未定' : ` ${heightCm} cm `
}

function lineChanges(before: OutletInput, after: OutletInput): string[] {
  const changes = [
    before.space !== after.space && `移到${after.space}`,
    before.kind !== after.kind && `改成${after.kind}`,
    before.quantity !== after.quantity && `數量 ${before.quantity} 改成 ${after.quantity}`,
    before.heightCm !== after.heightCm && `高度${centimeters(before.heightCm)}改成${centimeters(after.heightCm)}`,
    before.purpose !== after.purpose && (after.purpose ? `用途改成${after.purpose}` : '用途拿掉了'),
    before.note !== after.note && (after.note ? `備註改成「${after.note}」` : '備註拿掉了'),
  ].flatMap((change) => change || [])
  return changes.length > 0 ? [`「${outletTitle(before)}」${changes.map((change) => change.trim()).join('，')}`] : []
}

export function outletChanges<L extends OutletInput & { id: number }>(before: L[], after: L[]): string[] {
  return listChanges(before, after, (line) => (line.kind === requestedKind ? outletTitle(line) : `${outletTitle(line)} ×${line.quantity}`), lineChanges)
}

export function outletsMessage(caseData: MessageCase, again: boolean): string {
  const greeting = `${clientGreeting(caseData)}，「${caseData.name}」`
  return again
    ? `${greeting}的開關插座表有更新，改了哪裡都標在最上面，麻煩點連結再看一次並按確認：`
    : `${greeting}每個空間的開關、插座位置和高度整理好了。麻煩點連結對照平常的使用習慣，想多裝或換位置可以直接寫，沒問題請按確認，水電會照這張表施工：`
}

export function outletsReminderMessage(caseData: MessageCase, link: string): string {
  return `${clientGreeting(caseData)}，之前傳給您的開關插座表，不知道您看過了嗎？水電會照這張表配線，封牆後要再加或移位就要敲牆；沒問題的話麻煩按確認，謝謝！\n${link}`
}
