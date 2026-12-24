import type { CrewPriceLine, CrewPriceMaterial, CrewPriceQuantity, CrewPriceRequest } from '../api/types.ts'
import { sameTrade, tradeKey } from './tradeKey.ts'

const shortestPart = 2

function compact(text: string): string {
  return text.normalize('NFKC').replace(/\s+/g, '').toLowerCase()
}

function nameWithoutPlace(name: string, place: string): string {
  const [whole, prefix] = [compact(name), compact(place)]
  return prefix && whole.startsWith(prefix) && whole.length > prefix.length ? whole.slice(prefix.length) : whole
}

function partOf(a: string, b: string): boolean {
  const [short, long] = a.length < b.length ? [a, b] : [b, a]
  return short.length >= shortestPart && long.includes(short)
}

function onlyOne<T>(items: T[]): T | null {
  return items.length === 1 ? items[0] : null
}

export function materialsForTrade(materials: CrewPriceMaterial[] | undefined, trade: string): CrewPriceMaterial[] {
  return (materials ?? []).filter((material) => tradeKey(material.trade) === '' || sameTrade(material.trade, trade))
}

export function matchingMaterial(line: { name: string; space?: string }, materials: CrewPriceMaterial[]): CrewPriceMaterial | null {
  const place = compact(line.space ?? '')
  const name = nameWithoutPlace(line.name, line.space ?? '')
  const itemOf = (material: CrewPriceMaterial) => nameWithoutPlace(material.item, material.location)
  const here = materials.filter((material) => compact(material.location) === place)
  const exact = here.filter((material) => itemOf(material) === name)
  if (exact.length > 0) {
    return onlyOne(exact)
  }
  const similar = here.filter((material) => partOf(itemOf(material), name))
  if (similar.length > 0) {
    return onlyOne(similar)
  }
  const somewhere = materials.filter((material) => !compact(material.location) || !place)
  return onlyOne(somewhere.filter((material) => itemOf(material) === name))
}

export function materialChoiceLabel({ location, text }: Pick<CrewPriceMaterial, 'location' | 'text'>): string {
  return location ? `${location}・${text}` : text
}

export type MaterialChange = { line: CrewPriceLine; selectionId: number; before: string; after: string }

export function changedMaterials(request: Pick<CrewPriceRequest, 'trade' | 'lines' | 'createdAt'>, materials: CrewPriceMaterial[] | undefined): MaterialChange[] {
  const chosen = materials ?? []
  const chosenSince = materialsForTrade(chosen, request.trade).filter((material) => Date.parse(material.confirmedAt) > Date.parse(request.createdAt))
  return request.lines.flatMap((line) => {
    const before = line.material ?? ''
    const { selectionId } = line
    const now = selectionId ? (chosen.find((material) => material.selectionId === selectionId || material.replacedIds.includes(selectionId)) ?? null) : matchingMaterial(line, chosenSince)
    const after = now?.text ?? ''
    return after === before ? [] : [{ line, selectionId: now?.selectionId ?? 0, before, after }]
  })
}

export function updatedLines(request: Pick<CrewPriceRequest, 'lines'>, quantities: CrewPriceQuantity[], materials: MaterialChange[]): CrewPriceQuantity[] {
  return request.lines.flatMap((line) => {
    const quantity = quantities.find(({ id }) => id === line.id)
    const material = materials.find((change) => change.line.id === line.id)
    if (!quantity && !material) {
      return []
    }
    return [{ id: line.id, unit: quantity?.unit ?? line.unit, quantityMilli: quantity?.quantityMilli ?? line.quantityMilli, selectionId: material ? material.selectionId : null }]
  })
}
