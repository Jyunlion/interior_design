import type { Material, MaterialInput, MaterialOrderInput, SelectionInput } from '../api/types.ts'
import { formatMoney, parseMoney } from './format.ts'
import { sameNameFirst } from './sameNameFirst.ts'
import { selectionOrderItem } from './materialOrders.ts'
import { sameTrade, tradeKey } from './tradeKey.ts'

export const materialsPath = '/catalog/materials'
export const newMaterialPath = `${materialsPath}/new`
export const maxMaterialPhotos = 10
export const materialTradeChoices = ['泥作', '木作', '系統櫃', '油漆', '水電', '石材', '窗簾'] as const

export function materialPath(id: number): string {
  return `${materialsPath}/${id}`
}

export function besideMaterialsPath(item: number | 'new'): string {
  return `${materialsPath}?item=${item}`
}

export type MaterialForm = Omit<MaterialInput, 'price' | 'leadDays'> & { price: string; leadDays?: string }

export const emptyMaterialForm: MaterialForm = { trade: '', name: '', spec: '', vendor: '', vendorContact: '', price: '', unit: '', note: '', photoIds: [], leadDays: '' }

export function toMaterialForm(material: MaterialInput): MaterialForm {
  const { trade, name, spec, vendor, vendorContact, price, unit, note, photoIds, leadDays } = material
  return { trade, name, spec, vendor, vendorContact, price: price > 0 ? String(price) : '', unit, note, photoIds, leadDays: leadDays > 0 ? String(leadDays) : '' }
}

export function nextFromSameVendor(form: MaterialForm): MaterialForm {
  return { ...emptyMaterialForm, trade: form.trade, vendor: form.vendor, vendorContact: form.vendorContact, unit: form.unit }
}

export function hasMaterialContent(form: MaterialForm): boolean {
  return form.photoIds.length > 0 || [form.name, form.spec, form.price, form.leadDays ?? '', form.note].some((text) => text.trim() !== '')
}

export function materialPrice({ price, unit }: Pick<Material, 'price' | 'unit'>): string {
  return price > 0 ? [formatMoney(price), unit].filter(Boolean).join('／') : ''
}

export function materialVendorLine(material: Pick<Material, 'vendor' | 'price' | 'unit'> & { leadDays?: number }): string {
  return [material.vendor, materialPrice(material), material.leadDays ? `交期 ${material.leadDays} 天` : ''].filter(Boolean).join('・')
}

export function vendorSummary({ vendor, vendorContact, price, unit, leadDays = '', note }: MaterialForm): string {
  const priced = materialPrice({ price: parseMoney(price) ?? 0, unit }) || price.trim()
  return [vendor.trim() || vendorContact.trim(), priced, leadDays.trim() && `交期 ${leadDays.trim()} 天`, note.trim() && '有備註'].filter(Boolean).join('・')
}

export type TradeFilter = { trade: string; count: number }

export function materialTrades(materials: Pick<Material, 'trade'>[]): TradeFilter[] {
  const filters = new Map<string, TradeFilter>()
  for (const { trade } of materials) {
    const key = tradeKey(trade)
    if (key) {
      const filter = filters.get(key) ?? { trade: trade.trim(), count: 0 }
      filters.set(key, { ...filter, count: filter.count + 1 })
    }
  }
  return [...filters.values()].sort((a, b) => b.count - a.count)
}

export function tradeChoices(materials: Pick<Material, 'trade'>[]): string[] {
  const used = materialTrades(materials).map((filter) => filter.trade)
  return [...used, ...materialTradeChoices.filter((trade) => !used.some((other) => sameTrade(other, trade)))].slice(0, 8)
}

export type MaterialFind = { query: string; trade: string }

export const everyMaterial: MaterialFind = { query: '', trade: '' }

export function filterMaterials(materials: Material[], { query, trade }: MaterialFind): Material[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const found = materials.filter((material) => {
    const text = [material.trade, material.name, material.spec, material.vendor, material.vendorContact, material.note].join('\n').toLowerCase()
    return (trade === '' || sameTrade(material.trade, trade)) && words.every((word) => text.includes(word))
  })
  return sameNameFirst(found, query)
}

export function contactPhone(contact: string): string {
  return contact.match(/\+?[\d][\d\s()-]{6,}\d/)?.[0] ?? ''
}

function specWithMaterialName(item: string, materialName: string, spec: string): string {
  const name = materialName.trim()
  return name === item.trim() || spec.includes(name) ? spec : [name, spec].filter(Boolean).join(' ')
}

export function asOptionOf(input: SelectionInput, item: string, prefill: SelectionInput): SelectionInput {
  return { ...input, item, spec: specWithMaterialName(item, prefill.item, input.spec) }
}

export function applySelectionPrefill(input: SelectionInput, prefill: SelectionInput, previous: SelectionInput | null): SelectionInput {
  const ownItem = input.item.trim() !== '' && input.item !== previous?.item
  const ownTrade = input.trade !== '' && input.trade !== previous?.trade
  const ownPhotos = input.photoIds.filter((id) => !previous?.photoIds.includes(id))
  const item = ownItem ? input.item : prefill.item
  return {
    ...input,
    item,
    spec: specWithMaterialName(item, prefill.item, prefill.spec),
    trade: ownTrade ? input.trade : prefill.trade,
    photoIds: [...ownPhotos, ...prefill.photoIds],
  }
}

export function materialOrderFrom(input: MaterialOrderInput, material: Material): MaterialOrderInput {
  return {
    ...input,
    item: selectionOrderItem({ item: material.name, spec: material.spec }),
    vendor: material.vendor || input.vendor,
    trade: input.trade || material.trade,
  }
}
