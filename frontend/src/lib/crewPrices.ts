import type { CrewContact, CrewPriceLine, CrewPriceLineInput, CrewPriceQuantity, CrewPriceQuote, CrewPriceRequest } from '../api/types.ts'
import { formatMoney, lineAmount, parseQuantity } from './format.ts'
import { draftAmount, type DraftItem } from './items.ts'
import { toCrew } from './myWords.ts'
import { sameTrade, tradeKey } from './tradeKey.ts'
import { lineTitle } from './workOrderText.ts'

export const maxAskedLines = 60

function pricedByCrew(draft: DraftItem): boolean {
  return !draft.deduction && draft.name.trim() !== '' && draft.unit.trim() !== '' && tradeKey(draft.trade) !== ''
}

function hasQuantity(draft: DraftItem): boolean {
  return (parseQuantity(draft.quantity) ?? 0) > 0
}

export function askableTrades(drafts: DraftItem[]): string[] {
  const trades = new Map<string, string>()
  for (const draft of drafts.filter(pricedByCrew)) {
    const key = tradeKey(draft.trade)
    trades.set(key, trades.get(key) ?? draft.trade.trim())
  }
  return [...trades.values()]
}

export function uncostedItems(drafts: DraftItem[]): number {
  return drafts.filter((draft) => pricedByCrew(draft) && !draft.unitCost?.trim()).length
}

export type AskableLines = { ready: DraftItem[]; withoutQuantity: number }

export function askableLines(drafts: DraftItem[], trade: string): AskableLines {
  const lines = drafts.filter((draft) => pricedByCrew(draft) && sameTrade(draft.trade, trade))
  const ready = lines.filter(hasQuantity)
  return { ready, withoutQuantity: lines.length - ready.length }
}

export function askedLine(draft: DraftItem, selectionId = 0): CrewPriceLineInput {
  return { name: draft.name.trim(), spec: draft.brandModel.trim(), space: draft.space?.trim() ?? '', unit: draft.unit.trim(), quantityMilli: parseQuantity(draft.quantity) ?? 0, selectionId }
}

export type ElevatorChoice = '有電梯' | '沒電梯'

export const elevatorChoices: ElevatorChoice[] = ['有電梯', '沒電梯']

export function chooseElevator(location: string, choice: ElevatorChoice): string {
  const parts = location.split('・').filter((part) => part.trim() !== '')
  const others = parts.filter((part) => !elevatorChoices.includes(part.trim() as ElevatorChoice))
  return (parts.some((part) => part.trim() === choice) ? others : [...others, choice]).join('・')
}

export function crewsForTrade(contacts: CrewContact[], trade: string): { matching: CrewContact[]; others: CrewContact[] } {
  const matches = (contact: CrewContact) => contact.trades.some((own) => sameTrade(own, trade))
  return { matching: contacts.filter(matches), others: contacts.filter((contact) => !matches(contact)) }
}

function nameKey(text: string): string {
  return text.trim().split(/\s+/).join(' ')
}

export function draftsOfLines(request: Pick<CrewPriceRequest, 'trade' | 'lines'>, drafts: DraftItem[]): Map<number, DraftItem> {
  const left = drafts.filter((draft) => pricedByCrew(draft) && sameTrade(draft.trade, request.trade))
  const matched = new Map<number, DraftItem>()
  const take = (line: CrewPriceLine, draft: DraftItem | undefined) => {
    if (draft) {
      matched.set(line.id, draft)
      left.splice(left.indexOf(draft), 1)
    }
  }
  for (const line of request.lines) {
    take(line, left.find((draft) => nameKey(draft.name) === nameKey(line.name) && nameKey(draft.space ?? '') === nameKey(line.space)))
  }
  const unmatched = request.lines.filter((line) => !matched.has(line.id))
  for (const line of unmatched) {
    const sameName = left.filter((draft) => nameKey(draft.name) === nameKey(line.name))
    const alone = unmatched.filter((other) => nameKey(other.name) === nameKey(line.name)).length === 1
    take(line, alone && sameName.length === 1 ? sameName[0] : undefined)
  }
  return matched
}

export function changedQuantities(request: Pick<CrewPriceRequest, 'trade' | 'lines'>, drafts: DraftItem[]): CrewPriceQuantity[] {
  const matched = draftsOfLines(request, drafts)
  return request.lines.flatMap((line) => {
    const draft = matched.get(line.id)
    if (!draft || !hasQuantity(draft)) {
      return []
    }
    const { unit, quantityMilli } = askedLine(draft)
    return unit === line.unit && quantityMilli === line.quantityMilli ? [] : [{ id: line.id, unit, quantityMilli, selectionId: null }]
  })
}

export type PricedOld = { quantity: boolean; material: boolean }

export function pricedOldContent(request: Pick<CrewPriceRequest, 'lines'>, quote: Pick<CrewPriceQuote, 'result'>): PricedOld {
  if (quote.result) {
    const wanted = quote.result.lines.filter((line) => line.state !== 'declined' && line.pricedUnit !== '')
    return { quantity: wanted.some((line) => line.quantityChanged), material: wanted.some((line) => line.materialChanged) }
  }
  return {
    quantity: request.lines.some((line) => line.unit !== line.askedUnit || line.quantityMilli !== line.askedQuantityMilli),
    material: request.lines.some((line) => (line.material ?? '') !== (line.askedMaterial ?? '')),
  }
}

export function changedWords({ quantity, material }: PricedOld): string {
  return [quantity && '數量', material && '材料'].filter(Boolean).join('和')
}

export type RankedQuote = { quote: CrewPriceQuote; expired: boolean; complete: boolean; lowest: boolean }

export type RankedQuotes = { quotes: RankedQuote[]; mixedMaterials: boolean }

export function rankQuotes(quotes: CrewPriceQuote[], today: string): RankedQuotes {
  const ranked = quotes.map((quote) => {
    const expired = Boolean(quote.answer?.validUntil && quote.answer.validUntil < today)
    return { quote, expired, complete: quote.result !== null && quote.result.unpriced === 0 && !quote.result.outdated && !expired, lowest: false }
  })
  const place = ({ quote, complete }: RankedQuote) => (complete ? 0 : quote.result ? 1 : 2)
  ranked.sort((a, b) => place(a) - place(b) || (a.quote.result?.unpriced ?? 0) - (b.quote.result?.unpriced ?? 0) || (a.quote.result?.total ?? 0) - (b.quote.result?.total ?? 0))
  const complete = ranked.filter((entry) => entry.complete)
  const mixedMaterials = new Set(ranked.flatMap(({ quote }) => (quote.answer ? [quote.answer.withMaterials] : []))).size > 1
  const comparable = complete.length > 1 && new Set(complete.map(({ quote }) => quote.answer?.withMaterials)).size === 1
  const lowest = comparable ? Math.min(...complete.map(({ quote }) => quote.result?.total ?? 0)) : null
  return { quotes: ranked.map((entry) => ({ ...entry, lowest: entry.complete && entry.quote.result?.total === lowest })), mixedMaterials }
}

export type CrewAmounts = ReadonlyMap<number, number>

export type AppliedPrice = { drafts: DraftItem[]; count: number; total: number; skipped: string[]; byCrewAmounts: boolean }

type Share = { draft: DraftItem; amount: number }

function spreadLumpSum(lumpSum: number, covered: DraftItem[], crewAmounts: number[] | null): Share[] {
  const amounts = crewAmounts ?? covered.map((draft) => Math.max(0, draftAmount(draft)))
  const weights = amounts.every((amount) => amount > 0) ? amounts : covered.map(() => 1)
  const all = weights.reduce((sum, weight) => sum + weight, 0)
  return covered.map((draft, index) => ({ draft, amount: (lumpSum * weights[index]) / all }))
}

export function applyCrewPrice(drafts: DraftItem[], request: CrewPriceRequest, quote: CrewPriceQuote, crewAmounts: CrewAmounts = new Map()): AppliedPrice {
  const matched = draftsOfLines(request, drafts)
  const costs = new Map<string, number>()
  const skipped: string[] = []
  const covered: DraftItem[] = []
  const spoken: number[] = []
  for (const line of request.lines) {
    const priced = quote.result?.lines.find((candidate) => candidate.lineId === line.id)
    const draft = matched.get(line.id)
    const sameUnit = priced?.pricedUnit === draft?.unit.trim()
    if (draft && hasQuantity(draft) && priced?.state === 'lump') {
      covered.push(draft)
      spoken.push(crewAmounts.get(line.id) ?? 0)
    } else if (draft && priced?.state === 'priced' && sameUnit) {
      costs.set(draft.key, priced.unitPrice)
    } else {
      skipped.push(lineTitle(line))
    }
  }
  const byCrewAmounts = spoken.length > 0 && spoken.every((amount) => amount > 0)
  if (quote.answer && covered.length > 0) {
    for (const { draft, amount } of spreadLumpSum(quote.answer.lumpSum, covered, byCrewAmounts ? spoken : null)) {
      costs.set(draft.key, Math.max(1, Math.round((amount * 1000) / (parseQuantity(draft.quantity) ?? 1000))))
    }
  }
  const next = drafts.map((draft) => (costs.has(draft.key) ? { ...draft, unitCost: String(costs.get(draft.key)) } : draft))
  const total = next.reduce((sum, draft) => sum + (costs.has(draft.key) ? lineAmount(parseQuantity(draft.quantity) ?? 0, costs.get(draft.key) ?? 0) : 0), 0)
  return { drafts: next, count: costs.size, total, skipped, byCrewAmounts }
}

export type CostFromCrew = { before: DraftItem[]; after: DraftItem[]; requestId: number; quote: CrewPriceQuote; replaced?: CrewPriceQuote; text: string }

export function costFromCrew(drafts: DraftItem[], request: CrewPriceRequest, quote: CrewPriceQuote, before = drafts, crewAmounts?: CrewAmounts): CostFromCrew | null {
  const applied = applyCrewPrice(drafts, request, quote, crewAmounts)
  if (applied.count === 0) {
    return null
  }
  return { before, after: applied.drafts, requestId: request.id, quote, replaced: request.quotes.find((other) => other.used && other.id !== quote.id && !other.changedAfterUse), text: appliedText(quote.crewName, quote, applied) }
}

export function appliedText(crewName: string, quote: CrewPriceQuote, applied: AppliedPrice): string {
  const parts = [`已把${crewName}的報價帶入 ${applied.count} 項成本，記得按「儲存」。`]
  if (quote.answer?.mode === 'lump') {
    const spread = `總價 ${formatMoney(quote.answer.lumpSum)} ${applied.byCrewAmounts ? '照師傅各項價錢的比例分攤' : '照各項金額比例分攤'}`
    parts.push(applied.total === quote.answer.lumpSum ? `${spread}。` : `${spread}，四捨五入後成本合計 ${formatMoney(applied.total)}。`)
  }
  if (quote.answer?.withMaterials === false) {
    parts.push('這份不含料，材料費要另外算進成本。')
  }
  if (applied.skipped.length > 0) {
    parts.push(`沒有帶入：${applied.skipped.join('、')}。`)
  }
  return parts.join('')
}

export function askMessage(request: Pick<CrewPriceRequest, 'trade' | 'location' | 'lines'>, crewName: string): string {
  const where = request.location ? `（${request.location}）` : ''
  return toCrew(crewName, `想請您報${request.trade}的價${where}，共 ${request.lines.length} 項。點連結填單價，或直接報一個總價就好：`, undefined, '')
}

export function changeMessage(request: Pick<CrewPriceRequest, 'trade'>, crewName: string, answered: boolean, changed: PricedOld): string {
  const what = changedWords(changed)
  return toCrew(crewName, `${request.trade}詢價的${what}有改，連結裡已經是新的${what}，${answered ? '價錢要改的話再送一次就好' : `麻煩照新的${what}報價`}：`, undefined, '')
}
