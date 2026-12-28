import type { CabinetAdditionInput, CabinetForm, CabinetInput, CabinetKind } from '../api/types.ts'
import { foldText, listChanges, wholeHome } from './clientList.ts'
import type { Spec } from './sharedSpecs.ts'
import type { SizeRule } from './sizeCheck.ts'
import { sameTrade } from './tradeKey.ts'
import type { MessageCase } from './myWords.ts'
import { type OpenRow, openRowsOf, wholeSpec } from './openRows.ts'
import { toCaseClient } from './myWords.ts'

export const maxCabinetName = 30
export const maxCabinetText = 60
export const maxCabinetNote = 100
export const cabinetSizeRules = {
  width: { label: '寬', usual: [15, 500], allowed: [1, 2000], whole: true },
  depth: { label: '深', usual: [4, 120], allowed: [1, 300], whole: true },
  height: { label: '高', usual: [10, 320], allowed: [1, 400], whole: true },
} satisfies Record<string, SizeRule>
export const requestedCabinet = '業主想加'

export const cabinetKinds: CabinetKind[] = ['系統櫃', '木作', '廚具']
export const cabinetForms: CabinetForm[] = ['高櫃', '半高櫃', '矮櫃', '吊櫃']
export const commonHardware = ['緩衝鉸鏈', '抽屜', '拉籃', '把手', '按壓開門', '燈條']

const tallFrom = 180
const midFrom = 100

export const blankCabinetRequest: CabinetAdditionInput = { space: wholeHome, name: '' }

export function blankCabinet(space: string): CabinetInput {
  return { space, name: '', kind: '系統櫃', form: '高櫃', widthCm: null, depthCm: null, heightCm: null, toCeiling: true, door: '', board: '', hardware: '', interior: '', note: '' }
}

export function formByHeight({ form, heightCm, toCeiling }: Pick<CabinetInput, 'form' | 'heightCm' | 'toCeiling'>): CabinetForm {
  if (form === '吊櫃' || (!toCeiling && heightCm === null)) {
    return form
  }
  if (toCeiling || (heightCm ?? 0) >= tallFrom) {
    return '高櫃'
  }
  return (heightCm ?? 0) >= midFrom ? '半高櫃' : '矮櫃'
}

export function cabinetInputOf({ space, name, kind, form, widthCm, depthCm, heightCm, toCeiling, door, board, hardware, interior, note, holds }: CabinetInput): CabinetInput {
  return { space, name, kind, form, widthCm, depthCm, heightCm, toCeiling, door, board, hardware, interior, note, ...(holds && { holds }) }
}

export function cabinetTitle({ space, name }: Pick<CabinetInput, 'space' | 'name'>): string {
  return `${space}：${name}`
}

export function sizeText({ widthCm, depthCm, heightCm, toCeiling }: Pick<CabinetInput, 'widthCm' | 'depthCm' | 'heightCm' | 'toCeiling'>): string {
  const sizes = [
    { name: '寬', cm: widthCm },
    { name: '深', cm: depthCm },
    ...(toCeiling ? [] : [{ name: '高', cm: heightCm }]),
  ]
  const lastMeasured = sizes.findLastIndex(({ cm }) => cm !== null)
  const parts = sizes.map(({ name, cm }, index) => (cm === null ? `${name}未定` : `${name} ${cm}${index === lastMeasured ? ' cm' : ''}`))
  return [...parts, ...(toCeiling ? ['高到頂'] : [])].join(' × ')
}

export function makingText({ kind, form }: Pick<CabinetInput, 'kind' | 'form'>): string {
  return [kind, form].filter(Boolean).join('・')
}

export function cabinetDetails({ door, board, hardware, interior }: Pick<CabinetInput, 'door' | 'board' | 'hardware' | 'interior'>): Spec[] {
  return [
    { label: '門板', text: door },
    { label: '板材', text: board },
    { label: '五金', text: hardware },
    { label: '內部', text: interior },
  ].filter(({ text }) => text)
}

export function sizeMissing({ widthCm, depthCm, heightCm, toCeiling }: Pick<CabinetInput, 'widthCm' | 'depthCm' | 'heightCm' | 'toCeiling'>): boolean {
  return widthCm === null || depthCm === null || (heightCm === null && !toCeiling)
}

export function isRequested({ kind }: Pick<CabinetInput, 'kind'>): boolean {
  return kind === requestedCabinet
}

export function cabinetMissing(cabinet: Pick<CabinetInput, 'kind' | 'widthCm' | 'depthCm' | 'heightCm' | 'toCeiling'>): string[] {
  if (isRequested(cabinet)) {
    return [wholeSpec]
  }
  return sizeMissing(cabinet) ? ['尺寸'] : []
}

export function openCabinets(cabinets: CabinetInput[]): OpenRow[] {
  return openRowsOf(cabinets, cabinetTitle, cabinetMissing)
}

export function cabinetPending(cabinet: CabinetInput & { checking?: boolean }): boolean {
  return Boolean(cabinet.checking) || isRequested(cabinet) || sizeMissing(cabinet)
}

function samePlace(a: Pick<CabinetInput, 'space' | 'name'>, b: Pick<CabinetInput, 'space' | 'name'>): boolean {
  return foldText(a.space.trim() || wholeHome) === foldText(b.space.trim() || wholeHome) && foldText(a.name) === foldText(b.name)
}

export function cabinetListed(listed: Pick<CabinetInput, 'space' | 'name'>[], cabinet: Pick<CabinetInput, 'space' | 'name'>): boolean {
  return listed.some((other) => samePlace(other, cabinet))
}

export function cabinetsNotListed<T extends Pick<CabinetInput, 'space' | 'name'>>(listed: Pick<CabinetInput, 'space' | 'name'>[], cabinets: T[]): T[] {
  return cabinets.filter((cabinet) => !cabinetListed(listed, cabinet))
}

const oneMakerForBoth: string[] = ['系統櫃', '廚具']

export type CabinetShares<L> = { mine: L[]; unclear: L[]; others: L[] }

export function cabinetsForTrade<L extends Pick<CabinetInput, 'kind'>>(cabinets: L[], trade: string): CabinetShares<L> {
  const mine = cabinets.filter(({ kind }) => sameTrade(kind, trade))
  if (mine.length === 0) {
    return { mine: cabinets, unclear: [], others: [] }
  }
  const mayMakeAll = oneMakerForBoth.some((kind) => sameTrade(kind, trade))
  const unclear = cabinets.filter((cabinet) => !mine.includes(cabinet) && (isRequested(cabinet) || (mayMakeAll && oneMakerForBoth.includes(cabinet.kind))))
  return { mine, unclear, others: cabinets.filter((cabinet) => !mine.includes(cabinet) && !unclear.includes(cabinet)) }
}

export function cabinetMakeup(cabinets: Pick<CabinetInput, 'kind'>[]): string {
  const kinds = [...cabinetKinds, requestedCabinet].map((kind) => ({ kind, count: cabinets.filter((cabinet) => cabinet.kind === kind).length })).filter(({ count }) => count > 0)
  return kinds.length > 1 ? kinds.map(({ kind, count }) => `${kind} ${count}`).join('、') : ''
}

export function cabinetTotals(cabinets: Pick<CabinetInput, 'kind'>[]): string {
  return cabinetKinds
    .map((kind) => ({ kind, count: cabinets.filter((cabinet) => cabinet.kind === kind).length }))
    .filter(({ count }) => count > 0)
    .map(({ kind, count }) => `${kind} ${count}`)
    .join('、')
}

export function cabinetsSummary(cabinets: CabinetInput[]): string {
  const totals = cabinetTotals(cabinets)
  return `共 ${cabinets.length} 座${totals && `：${totals}`}`
}

function textChange(label: string, before: string, after: string): string {
  if (before === after) {
    return ''
  }
  return after ? `${label}改成${after}` : `${label}拿掉了`
}

function lineChanges(before: CabinetInput, after: CabinetInput): string[] {
  const changes = [
    before.space !== after.space && `移到${after.space}`,
    before.name !== after.name && `改名為${after.name}`,
    makingText(before) !== makingText(after) && `做法改成${makingText(after)}`,
    sizeText(before) !== sizeText(after) && `尺寸「${sizeText(before)}」改成「${sizeText(after)}」`,
    textChange('門板', before.door, after.door),
    textChange('板材', before.board, after.board),
    textChange('五金', before.hardware, after.hardware),
    textChange('內部', before.interior, after.interior),
    textChange('備註', before.note, after.note),
  ].filter(Boolean)
  return changes.length > 0 ? [`「${cabinetTitle(before)}」${changes.join('，')}`] : []
}

export function cabinetChanges<L extends CabinetInput & { id: number }>(before: L[], after: L[]): string[] {
  return listChanges(before, after, (line) => (isRequested(line) ? cabinetTitle(line) : `${cabinetTitle(line)}（${sizeText(line)}）`), lineChanges)
}

export function cabinetsMessage(caseData: MessageCase, again: boolean): string {
  const what = again
    ? '的櫃體表有更新，改了哪裡都標在最上面，麻煩點連結再看一次並按確認：'
    : '每個櫃子的尺寸、板材和五金整理好了。麻煩點連結對照要收的東西，想改或想多做一個可以直接寫，沒問題請按確認，師傅會照這張表製作：'
  return toCaseClient(caseData, `「${caseData.name}」${what}`)
}
