import type { ClientItem, ClientItemSizeGap, ClientItemSpec, ClientItemPlan, ClientItemVoltage, ShareClientItem } from '../api/types.ts'
import { toCaseClient, type MessageCase } from './clientMessages.ts'
import { type Range, readSize, type SizeReading } from './sizeCheck.ts'

export const itemSizesAnchor = 'item-sizes'
export const itemSizesPath = (caseId: number) => `/cases/${caseId}?tab=selections#${itemSizesAnchor}`
export const maxBrandModel = 60
export const widestCm = 500
const mmPerCm = 10

export type SizeSide = 'width' | 'depth' | 'height'
export const sizeSides: SizeSide[] = ['width', 'depth', 'height']
const sideKeys = { width: 'widthMm', depth: 'depthMm', height: 'heightMm' } as const
export const sideLabels: Record<SizeSide, string> = { width: '寬', depth: '深', height: '高' }

type Preset = { name: string; plain?: boolean; measure?: string; width: Range; depth: Range; height: Range }

export const sizePresets: Preset[] = [
  { name: '冰箱', measure: '深要含門把。機身的寬深高就好，散熱空間設計師會另外留。', width: [40, 130], depth: [40, 95], height: [45, 220] },
  { name: '洗衣機', measure: '深要含機門和後面的水管接頭。', width: [35, 90], depth: [35, 95], height: [50, 200] },
  { name: '烘衣機', measure: '深要含機門和後面的排氣口。', width: [35, 90], depth: [35, 95], height: [50, 200] },
  { name: '洗碗機', measure: '嵌入式的量機身，說明書上寫的開孔尺寸也可以。', width: [40, 95], depth: [40, 80], height: [40, 100] },
  { name: '烤箱', measure: '嵌入式的量機身，說明書上寫的開孔尺寸也可以。', width: [30, 95], depth: [25, 75], height: [20, 95] },
  { name: '電視', measure: '量整台電視的外框，不是螢幕吋數；高不含腳架。', width: [50, 270], depth: [1, 45], height: [30, 170] },
  { name: '床', measure: '寬是左右，深是床頭到床尾，高是床架加床墊（地板到床墊最上面），床頭的插座和燈會照這個高度避開。', plain: true, width: [70, 260], depth: [150, 260], height: [10, 170] },
  { name: '沙發', measure: '寬是左右最寬的地方，深是椅背到坐墊最前面，高是地板到椅背最上面。', plain: true, width: [55, 450], depth: [55, 320], height: [40, 140] },
  { name: '餐桌', measure: '寬和深量桌面，高是地板到桌面；能拉長的填拉開後的長度。', plain: true, width: [50, 350], depth: [45, 220], height: [35, 120] },
]

const anything: Range = [2, 400]

function presetFor(name: string): Preset | undefined {
  const plainName = name.normalize('NFKC').replace(/\([^)]*\)/g, '').trim()
  return sizePresets.find((preset) => plainName.endsWith(preset.name))
}

export function asksVoltage(name: string): boolean {
  return !presetFor(name)?.plain
}

export function measureHint(name: string): string {
  return presetFor(name)?.measure ?? ''
}

export const planLabels: Record<Exclude<ClientItemPlan, ''>, string> = { keep: '沿用舊的', buy: '要新買', undecided: '還沒決定' }
export const voltageLabels: Record<Exclude<ClientItemVoltage, ''>, string> = { 110: '110V', 220: '220V', unknown: '不知道' }

export type SizeDraft = { plan: ClientItemPlan; brandModel: string; voltage: ClientItemVoltage } & Record<SizeSide, string>

export function cmText(mm: number): string {
  return String(mm / mmPerCm)
}

export function sizeDraft(spec: ClientItemSpec): SizeDraft {
  const side = (mm: number) => (mm > 0 ? cmText(mm) : '')
  return { plan: spec.plan, brandModel: spec.brandModel, voltage: spec.voltage, width: side(spec.widthMm), depth: side(spec.depthMm), height: side(spec.heightMm) }
}

export type SideReading = Omit<SizeReading, 'cm'> & { mm: number }

export function readSide(name: string, side: SizeSide, text: string): SideReading {
  const { cm, ...reading } = readSize(text, { label: sideLabels[side], usual: presetFor(name)?.[side] ?? anything, allowed: [1, widestCm] })
  return { ...reading, mm: Math.round((cm ?? 0) * mmPerCm) }
}

export function toSpec(name: string, draft: SizeDraft): ClientItemSpec {
  const mm = (side: SizeSide) => readSide(name, side, draft[side]).mm
  return { plan: draft.plan, brandModel: draft.brandModel.trim(), widthMm: mm('width'), depthMm: mm('depth'), heightMm: mm('height'), voltage: draft.voltage }
}

export function dimensionsText(spec: ClientItemSpec): string {
  const filled = sizeSides.filter((side) => spec[sideKeys[side]] > 0)
  if (filled.length === sizeSides.length) {
    return `${sizeSides.map((side) => cmText(spec[sideKeys[side]])).join('×')} cm`
  }
  return filled.length > 0 ? `${filled.map((side) => `${sideLabels[side]} ${cmText(spec[sideKeys[side]])}`).join('・')} cm` : ''
}

export function voltageText(voltage: ClientItemVoltage): string {
  if (voltage === '') {
    return ''
  }
  return voltage === 'unknown' ? '電壓不知道' : voltageLabels[voltage]
}

export function specText(spec: ClientItemSpec): string {
  return [dimensionsText(spec), voltageText(spec.voltage), spec.plan && planLabels[spec.plan], spec.brandModel].filter(Boolean).join('・')
}

const gapLabels: Record<ClientItemSizeGap, string> = { ...sideLabels, plan: '沿用或新買' }

export function gapsText(gaps: ClientItemSizeGap[], spec: Pick<ClientItemSpec, 'plan'>): string {
  const sides = gaps.filter((gap) => gap !== 'plan')
  const missing = [
    sides.length === sizeSides.length ? '尺寸' : sides.map((side) => gapLabels[side]).join('、'),
    gaps.includes('plan') && spec.plan === '' ? gapLabels.plan : '',
  ].filter(Boolean)
  return [missing.length > 0 && `還缺${missing.join('、')}`, spec.plan === 'undecided' && gaps.includes('plan') && '還沒決定買不買'].filter(Boolean).join('，')
}

type SizedItem = Pick<ClientItem, 'name' | 'needsSize' | 'size'>

export function askedItems<T extends SizedItem>(items: T[]): T[] {
  return items.filter((item) => item.needsSize)
}

export function missingSizes<T extends { size: { gaps: ClientItemSizeGap[] } }>(items: T[]): T[] {
  return items.filter((item) => item.size.gaps.length > 0)
}

export function answeredByClient({ size }: { size: Pick<ClientItem['size'], 'gaps' | 'plan'> }): boolean {
  return size.gaps.length === 0 || size.plan === 'undecided'
}

export function isSizeOnly(item: Pick<ClientItem, 'needsSize' | 'neededBy' | 'trade' | 'status'>): boolean {
  return item.needsSize && item.neededBy === '' && item.trade === '' && item.status === 'pending'
}

export type SharedSizedItem = ShareClientItem & { size: NonNullable<ShareClientItem['size']> }

export function sharedSizedItems(items: ShareClientItem[]): SharedSizedItem[] {
  return items.filter((item): item is SharedSizedItem => item.size !== undefined).sort((a, b) => a.id - b.id)
}

export function sizesAskMessage(caseData: MessageCase, items: SizedItem[], link: string): string {
  return toCaseClient(caseData, [
    `「${caseData.name}」的櫃子和插座要照家電家具的尺寸做，想請您填這 ${items.length} 項：`,
    ...items.map((item) => `・${item.name}：${gapsText(item.size.gaps, item.size)}`),
    '請點連結，在「家電家具尺寸」一項一項填，不確定的可以先空著，之後再補，謝謝！',
    link,
  ].join('\n'))
}

export function sizesReminderMessage(caseData: MessageCase, count: number, link: string): string {
  return toCaseClient(caseData, `「${caseData.name}」還有 ${count} 項家電家具的尺寸等您填，櫃子和插座要照尺寸做，填好才能定下來。不確定的可以先空著，或拍標籤給我看，謝謝！\n${link}`, 'waiting')
}
