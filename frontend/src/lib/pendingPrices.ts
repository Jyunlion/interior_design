import type { CatalogPriceChange, PriceCheckItem } from '../api/types.ts'
import { isFields, load, store } from './deviceStore.ts'

type Pending = PriceCheckItem & { settled?: boolean }

type Moved = Pick<CatalogPriceChange, 'id' | 'oldPrice' | 'newPrice' | 'oldCost' | 'newCost'>

const pendingKey = 'pricesToCheck'

export const priceCheckPath = '/catalog/price-check'

function isPending(value: unknown): value is Pending {
  return isFields(value) && [value.id, value.price, value.cost].every((field) => typeof field === 'number')
}

function loadPending(): Pending[] {
  return load<{ items: Pending[] }>(pendingKey, (v) => Array.isArray(v.items) && v.items.every(isPending))?.items ?? []
}

export function pendingPrices(): PriceCheckItem[] {
  return loadPending().map(({ id, price, cost }) => ({ id, price, cost }))
}

export function rememberPrices(changes: Moved[]): void {
  const pending = new Map(loadPending().map((item) => [item.id, item]))
  for (const { id, oldPrice, newPrice, oldCost, newCost } of changes) {
    const known = pending.get(id)
    const before = known && !known.settled ? known : { id, price: oldPrice, cost: oldCost }
    if (before.price === newPrice && before.cost === newCost) {
      pending.delete(id)
    } else {
      pending.set(id, before)
    }
  }
  store(pendingKey, { items: [...pending.values()] })
}

export function settlePrices(settled: boolean): void {
  store(pendingKey, { items: loadPending().map((item) => ({ ...item, settled })) })
}

export function forgetPrices(): void {
  store(pendingKey, { items: [] })
}
