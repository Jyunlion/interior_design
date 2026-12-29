import { load, store } from './deviceStore.ts'
import { tradeKey } from './tradeKey.ts'

const storageKey = 'crew-templates-seen'

function seenTrades(): string[] {
  return load<{ trades: string[] }>(storageKey, ({ trades }) => Array.isArray(trades))?.trades ?? []
}

export function templatesSeen(trade: string): boolean {
  return seenTrades().includes(tradeKey(trade))
}

export function rememberTemplatesSeen(trade: string): void {
  store(storageKey, { trades: [...new Set([...seenTrades(), tradeKey(trade)])] })
}
