import type { CaseCrewPrices, CrewPricePastedLine, CrewPricePasteInput, CrewPriceQuote, CrewPriceRequest } from '../api/types.ts'
import { isFree, longestRemark, possibleTotals, rowAmount, rowsTotal, type CrewQuoteRow, type CrewQuoteText } from './crewQuoteText.ts'
import { askableLines, askedLine, draftsOfLines, maxAskedLines } from './crewPrices.ts'
import { formatMoney, formatQuantity, lineAmount } from './format.ts'
import { blankItem, type DraftItem } from './items.ts'
import { maxItemSpace } from './itemSpaces.ts'
import { sameTrade } from './tradeKey.ts'
import { lineTitle } from './workOrderText.ts'
import { blankLine, type LineForm } from './workOrders.ts'

export type PriceTarget = { key: string; lineId: number; name: string; spec: string; space: string; unit: string; quantityMilli: number }

export const newItem = 'new'
export const leftOut = 'skip'

export type RowChoices = Record<number, string>

export function requestToJoin(requests: CrewPriceRequest[], trade: string): CrewPriceRequest | undefined {
  return requests.find((request) => sameTrade(request.trade, trade))
}

export function targetsInQuote(request: CrewPriceRequest | undefined, drafts: DraftItem[], trade: string): PriceTarget[] {
  const taken = request ? new Set([...draftsOfLines(request, drafts).values()].map(({ key }) => key)) : new Set<string>()
  const asked = (request?.lines ?? []).map(({ id, name, spec, space, unit, quantityMilli }) => ({ key: `line-${id}`, lineId: id, name, spec, space, unit, quantityMilli }))
  const others = askableLines(drafts, trade).ready.filter(({ key }) => !taken.has(key)).map((draft) => {
    const { name, spec, space, unit, quantityMilli } = askedLine(draft)
    return { key: draft.key, lineId: 0, name, spec, space, unit, quantityMilli }
  })
  return [...asked, ...others]
}

export function targetsInOrder(request: CrewPriceRequest | undefined, lines: { key: string; name: string; space: string; unit: string; quantityMilli: number }[]): PriceTarget[] {
  const left = [...(request?.lines ?? [])]
  return lines.filter(({ name, unit, quantityMilli }) => name.trim() && unit.trim() && quantityMilli > 0).map((line) => {
    const at = left.findIndex((asked) => lineTitle(asked) === lineTitle({ name: line.name.trim(), space: line.space.trim() }) && asked.unit === line.unit.trim())
    const [asked] = at >= 0 ? left.splice(at, 1) : []
    return { ...line, name: line.name.trim(), space: line.space.trim(), unit: line.unit.trim(), spec: '', lineId: asked?.id ?? 0 }
  })
}

function compact(text: string): string {
  return text.normalize('NFKC').replace(/\([^)]*\)/g, '').replace(/[\s・,.-]/g, '').toLowerCase()
}

function namesOf({ name, space }: Pick<PriceTarget, 'name' | 'space'>): string[] {
  return [compact(name), compact(space + name), compact(name + space)]
}

function sameItem(row: CrewQuoteRow, target: PriceTarget): boolean {
  const names = namesOf(target)
  return compact(row.name) !== '' && (names.includes(compact(row.name)) || (row.section !== '' && names.includes(compact(row.section + row.name))))
}

export function matchRows(rows: CrewQuoteRow[], targets: PriceTarget[], others: RowChoices = {}): RowChoices {
  const choices: RowChoices = {}
  const taken = new Set(Object.values(others))
  for (const row of rows) {
    const same = targets.filter((target) => !taken.has(target.key) && sameItem(row, target))
    const here = same.filter(({ space }) => row.section !== '' && compact(space) === compact(row.section))
    const found = same.length === 1 ? same[0] : here.length === 1 ? here[0] : undefined
    if (found) {
      choices[row.id] = found.key
      taken.add(found.key)
    } else {
      choices[row.id] = row.price === null && (row.later || row.declined) ? leftOut : targets.length === 0 ? newItem : ''
    }
  }
  return choices
}

const shortestAlike = 2

export function likelyTarget(row: CrewQuoteRow, targets: PriceTarget[], choices: RowChoices): PriceTarget | null {
  const taken = new Set(Object.values(choices))
  const name = compact(row.name)
  const alike = targets.filter((target) => {
    const other = compact(target.name)
    const [short, long] = name.length < other.length ? [name, other] : [other, name]
    return !taken.has(target.key) && short.length >= shortestAlike && long.includes(short)
  })
  return alike.length === 1 ? alike[0] : null
}

const sameUnits: Record<string, string> = { '㎡': 'm2', 'm²': 'm2', 平方公尺: 'm2', 平方米: 'm2', 公尺: '米', m: '米', 台尺: '尺' }

function unitKey(unit: string): string {
  const key = unit.normalize('NFKC').trim().toLowerCase()
  return sameUnits[key] ?? key
}

const longestExclusion = 60

export function clientExclusionOf(row: CrewQuoteRow): string {
  const name = `${row.section && !row.name.includes(row.section) ? row.section : ''}${row.name.trim()}`
  const extra = row.later && row.price === null && row.name.trim() !== '' && !isFree(row.later)
  return extra ? `${name.slice(0, longestExclusion - 4)}（另計）` : ''
}

export function withoutSource(remark: string, source: string, added: string[]): string {
  const lines = remark.split('\n').filter(Boolean)
  const at = lines.indexOf(source)
  return (at < 0 ? [...lines, ...added] : lines.toSpliced(at, 1, ...added)).join('\n').slice(0, longestRemark)
}

export type RowCost = { unitPrice: number; quantityMilli: number; note: string; ask: '' | 'kind' | 'price' }

const onePiece = 1000

function dividedNote(unitPrice: number, quantityMilli: number, amount: number, unit: string): string {
  const after = Math.round((unitPrice * quantityMilli) / 1000)
  return after === amount ? '' : `除不盡，每${unit}算 ${formatMoney(unitPrice)}，合起來是 ${formatMoney(after)}`
}

export function costOf(rows: CrewQuoteRow[], target: Pick<PriceTarget, 'unit' | 'quantityMilli'>): RowCost {
  const priced = rows.filter(({ price }) => price !== null)
  const cost: RowCost = { unitPrice: 0, quantityMilli: target.quantityMilli, note: '', ask: '' }
  if (priced.length === 0) {
    return cost
  }
  const sameUnit = priced.every(({ unit }) => unit === '' || unitKey(unit) === unitKey(target.unit))
  const [only] = priced
  const own = sameUnit && priced.every(({ quantityMilli }) => quantityMilli !== null) ? priced.reduce((sum, { quantityMilli }) => sum + (quantityMilli ?? 0), 0) : null
  const pieces = own ?? target.quantityMilli
  if (priced.some(({ kind, quantityMilli }) => kind === 'unsure' && (quantityMilli ?? pieces) !== onePiece)) {
    return { ...cost, ask: 'kind' }
  }
  if (priced.length === 1 && only.kind === 'unit' && sameUnit) {
    return { ...cost, unitPrice: only.price ?? 0, quantityMilli: pieces }
  }
  if (priced.some(({ kind, quantityMilli }) => kind === 'unit' && quantityMilli === null)) {
    return { ...cost, ask: 'price', note: `師傅用「${only.unit}」報，這項是「${target.unit}」，請改成每${target.unit}多少` }
  }
  const amount = rowsTotal(priced)
  const unitPrice = Math.max(1, Math.round((amount * 1000) / pieces))
  const converted = sameUnit || pieces === onePiece ? '' : `單位不同，用這項 ${formatMoney(amount)} 換算成每${target.unit} ${formatMoney(unitPrice)}`
  return { unitPrice, quantityMilli: pieces, note: [converted, dividedNote(unitPrice, pieces, amount, target.unit)].filter(Boolean).join('；'), ask: '' }
}

const longestUnit = 20

export function targetOfNew(row: CrewQuoteRow): PriceTarget {
  return { key: `new-${row.id}`, lineId: 0, name: row.name.trim(), spec: '', space: row.section.length <= maxItemSpace ? row.section : '', unit: row.unit.trim().slice(0, longestUnit) || '式', quantityMilli: row.quantityMilli ?? onePiece }
}

export type CostedTarget = { target: PriceTarget; rows: CrewQuoteRow[]; cost: RowCost; isNew: boolean }

export function costedTargets(rows: CrewQuoteRow[], targets: PriceTarget[], choices: RowChoices): CostedTarget[] {
  const known = targets.map((target) => {
    const own = rows.filter(({ id }) => choices[id] === target.key)
    return { target, rows: own, cost: costOf(own, target), isNew: false }
  })
  const added = rows.filter(({ id }) => choices[id] === newItem).map((row) => {
    const target = targetOfNew(row)
    return { target, rows: [row], cost: costOf([row], target), isNew: true }
  })
  return [...known, ...added]
}

export type RowIssue = 'unread' | 'name' | 'kind' | 'price' | 'place' | ''

export function rowIssue(row: CrewQuoteRow, costed: CostedTarget[], choices: RowChoices): RowIssue {
  const choice = choices[row.id]
  if (choice === leftOut) {
    return ''
  }
  if (row.problem) {
    return 'unread'
  }
  if (!row.name.trim()) {
    return 'name'
  }
  if (!choice) {
    return 'place'
  }
  return costed.find(({ rows }) => rows.includes(row))?.cost.ask ?? ''
}

export type TotalCheck = { sum: number; crewTotal: number | null; label: string; explained: boolean; text: string }

export function checkTotal(read: Pick<CrewQuoteText, 'total' | 'discount' | 'tax'>, rows: CrewQuoteRow[]): TotalCheck {
  const sum = rowsTotal(rows)
  const { discount, tax } = read
  const extras = [discount > 0 && `折讓 ${formatMoney(discount)}`, tax > 0 && `稅 ${formatMoney(tax)}`].filter(Boolean).join('、')
  const crewTotal = read.total ?? (extras && sum > 0 ? sum - discount + tax : null)
  const label = read.total !== null ? '照總價' : [discount > 0 && '扣掉折讓', tax > 0 && '加上稅'].filter(Boolean).join('、')
  const explained = crewTotal === null || possibleTotals(sum, read).includes(crewTotal)
  if (crewTotal === null || sum === 0) {
    return { sum, crewTotal, label, explained: true, text: '' }
  }
  if (rows.some(({ kind, price, quantityMilli }) => price !== null && kind === 'unsure' && quantityMilli !== null && quantityMilli !== onePiece)) {
    const said = read.total === null ? `師傅寫了${extras}，沒有寫總共。先選單價還是總價，才算得出來。` : `師傅寫總共 ${formatMoney(crewTotal)}。先選單價還是總價，才知道對不對得起來。`
    return { sum, crewTotal, label, explained: false, text: said }
  }
  if (!explained) {
    const gap = crewTotal - sum + discount - tax
    return { sum, crewTotal, label, explained, text: `對不起來：各項加起來 ${formatMoney(sum)}${extras && `，加上${extras}`}，師傅寫總共 ${formatMoney(crewTotal)}，${gap > 0 ? '少算' : '多算'}了 ${formatMoney(Math.abs(gap))}。` }
  }
  if (read.total === null) {
    return { sum, crewTotal, label, explained, text: `各項加起來 ${formatMoney(sum)}，算進${extras}，是 ${formatMoney(crewTotal)}。師傅沒有寫總共。` }
  }
  return { sum, crewTotal, label, explained, text: crewTotal === sum ? `各項加起來 ${formatMoney(sum)}，和師傅寫的總共一樣。` : `各項加起來 ${formatMoney(sum)}，算進${extras}，總共 ${formatMoney(crewTotal)}。` }
}

export type PricingBasis = 'lines' | 'total'

export function usualBasis(check: TotalCheck): PricingBasis {
  return check.crewTotal !== null && (check.sum === 0 || (check.explained && check.crewTotal !== check.sum)) ? 'total' : 'lines'
}

export function coveredAtFirst(costed: CostedTarget[], source: string): string[] {
  const priced = costed.filter(({ rows }) => rows.some((row) => !row.later && !row.declined))
  if (priced.length > 0) {
    return priced.map(({ target }) => target.key)
  }
  const said = compact(source)
  const named = costed.filter(({ target }) => compact(target.name).length >= shortestAlike && said.includes(compact(target.name)))
  return (named.length > 0 ? named : costed).map(({ target }) => target.key)
}

export type PastedCrew = { contactId: number; name: string }

export type PastedDecision = { trade: string; crew: PastedCrew; read: CrewQuoteText; source: string; costed: CostedTarget[]; basis: PricingBasis; lumpSum: number; covered: string[]; withMaterials: boolean | null; clientExclusions: string[] }

export function pasteInput(decision: PastedDecision, request: CrewPriceRequest | undefined, location: string): CrewPricePasteInput {
  const { trade, crew, read, source, costed, basis, lumpSum, covered, withMaterials } = decision
  const lump = basis === 'total'
  const lines = costed.flatMap(({ target, rows, cost }): CrewPricePastedLine[] => {
    const { lineId, name, spec, space, unit, quantityMilli } = target
    const included = lump ? covered.includes(target.key) : rows.length > 0
    const asksEverything = !request && costed.length <= maxAskedLines
    if (!included && !asksEverything && (lineId === 0 || !lump)) {
      return []
    }
    return [{ lineId, name, spec, space, unit, quantityMilli, pricedQuantityMilli: rows.length > 0 ? cost.quantityMilli : 0, unitPrice: lump ? 0 : cost.unitPrice, declined: lump ? !included : rows.length > 0 && rows.every((row) => row.declined) }]
  })
  return { requestId: request?.id ?? 0, trade: request?.trade ?? trade, location, crewContactId: crew.contactId, crewName: crew.contactId ? '' : crew.name, mode: lump ? 'lump' : 'unit', lumpSum: lump ? lumpSum : 0, withMaterials, remark: read.remark, sourceText: source.trim(), lines }
}

export function pastedQuoteOf(prices: CaseCrewPrices, input: CrewPricePasteInput): { request: CrewPriceRequest; quote: CrewPriceQuote } | null {
  const request = input.requestId ? prices.requests.find(({ id }) => id === input.requestId) : prices.requests[0]
  const quote = request?.quotes.find((other) => other.pasted && (input.crewContactId ? other.crewContactId === input.crewContactId : other.sourceText === input.sourceText))
  return request && quote ? { request, quote } : null
}

export function crewAmountsOf(costed: CostedTarget[], request: Pick<CrewPriceRequest, 'lines'>): Map<number, number> {
  const titleOf = ({ name, space, unit }: Pick<PriceTarget, 'name' | 'space' | 'unit'>) => `${lineTitle({ name, space })}/${unit}`
  return new Map(costed.flatMap(({ target, cost }) => {
    const line = request.lines.find((asked) => (target.lineId ? asked.id === target.lineId : titleOf(asked) === titleOf(target)))
    return line && cost.unitPrice > 0 ? [[line.id, lineAmount(target.quantityMilli, cost.unitPrice)] as const] : []
  }))
}

export function addedDrafts(costed: CostedTarget[], trade: string): DraftItem[] {
  return costed.filter(({ isNew }) => isNew).map(({ target }) => ({
    ...blankItem(trade), name: target.name, unit: target.unit, quantity: formatQuantity(target.quantityMilli), ...(target.space ? { space: target.space } : {}),
  }))
}

export function orderLines(lines: LineForm[], { costed, basis, covered }: Pick<PastedDecision, 'costed' | 'basis' | 'covered'>): LineForm[] {
  const byKey = new Map(costed.map((entry) => [entry.target.key, entry]))
  const priceOf = ({ rows, cost }: CostedTarget) => (basis === 'lines' && rows.length > 0 && cost.unitPrice > 0 ? String(cost.unitPrice) : '')
  const kept = lines.flatMap((line) => {
    const entry = byKey.get(line.key)
    if (!entry) {
      return line.name.trim() ? [line] : []
    }
    return basis === 'total' && !covered.includes(line.key) ? [] : [{ ...line, price: entry.rows.length > 0 ? priceOf(entry) : line.price }]
  })
  const added = costed.filter(({ isNew }) => isNew).map((entry) => ({ ...blankLine(), name: entry.target.name, space: entry.target.space, unit: entry.target.unit, quantity: formatQuantity(entry.target.quantityMilli), price: priceOf(entry) }))
  return [...kept, ...added]
}

export function rowText(row: CrewQuoteRow): string {
  const quantity = row.quantityMilli === null ? '' : `${formatQuantity(row.quantityMilli)} ${row.unit}`.trim()
  if (row.price === null) {
    return [quantity, row.declined ? '不做' : row.later || '沒寫價錢'].filter(Boolean).join('・')
  }
  const price = formatMoney(row.price)
  if (row.kind === 'unit' && row.quantityMilli !== null) {
    return row.quantityMilli === onePiece ? `${quantity}・${price}` : `${quantity} × ${price} ＝ ${formatMoney(rowAmount(row))}`
  }
  return [quantity, row.kind === 'total' ? `這項共 ${price}` : row.kind === 'unit' ? `每${row.unit || '單位'} ${price}` : price].filter(Boolean).join('・')
}

export function statedTotalProblem(row: CrewQuoteRow): string {
  return row.statedTotal !== null && row.kind === 'unit' && rowAmount(row) !== row.statedTotal ? `算起來是 ${formatMoney(rowAmount(row))}，師傅寫 ${formatMoney(row.statedTotal)}` : ''
}
