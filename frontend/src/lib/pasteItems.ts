import { formatMoney, halfWidth, lineAmount, parseMoney, parseQuantity } from './format.ts'
import { cellPatch, gridFieldNames, settledPatch, tidyCell, tidyMoney, tidyQuantity, type GridField, type GridPlace } from './itemGrid.ts'
import { isNegative } from './itemIssues.ts'
import { blankItem, insertInSiteOrder, isUntouchedBlank, sectionOf, type DraftItem, type ItemField } from './items.ts'
import { maxItemSpace } from './itemSpaces.ts'
import { sameTrade } from './tradeKey.ts'
import { commonUnits } from './units.ts'

export type PasteField = GridField | 'trade' | 'amount' | 'number' | 'skip'

export const pasteFieldNames: Record<PasteField, string> = {
  ...gridFieldNames,
  trade: '工種',
  amount: '小計',
  number: '項次',
  skip: '不貼這欄',
}

export function parseTable(text: string): string[][] {
  const rows: string[][] = [[]]
  const quoted = /"((?:[^"]|"")*)"(?=\t|\r?\n|\r|$)/y
  const plain = /[^\t\r\n]*/y
  let at = 0
  while (at <= text.length) {
    quoted.lastIndex = at
    plain.lastIndex = at
    const inQuotes = text[at] === '"' ? quoted.exec(text) : null
    const raw = inQuotes?.[0] ?? plain.exec(text)?.[0] ?? ''
    rows.at(-1)?.push((inQuotes ? inQuotes[1].replaceAll('""', '"') : raw).replace(/\s+/g, ' ').trim())
    at += raw.length
    if (text[at] === '\t') {
      at += 1
    } else if (text[at] === '\r' || text[at] === '\n') {
      at += text.startsWith('\r\n', at) ? 2 : 1
      rows.push([])
    } else {
      break
    }
  }
  const filled = rows.findLastIndex((row) => row.some(Boolean))
  const width = Math.max(...rows.map((row) => row.length))
  return rows.slice(0, filled + 1).map((row) => [...row, ...Array<string>(width - row.length).fill('')])
}

const headerNames: Record<Exclude<PasteField, 'skip'>, string[]> = {
  trade: ['工種', '工程', '工程類別', '工種類別', '類別', '分類', '工程別', '工項類別', 'trade', 'category'],
  name: ['項目', '品名', '名稱', '項目名稱', '工程項目', '施工項目', '施作項目', '工程名稱', '工項', '品項', '項目說明', '工程內容', '施工內容', '內容', '項目及說明', '品名規格', '品名及規格', '項目規格', 'item', 'description'],
  brandModel: ['規格', '規格備註', '規格說明', '品牌', '型號', '品牌型號', '品牌型號規格', '廠牌', '材質', '材料', '尺寸', '規格尺寸', 'spec'],
  note: ['備註', '備注', '附註', '說明', 'note', 'remark', 'remarks'],
  space: ['空間', '區域', '位置', '地點', '施工位置', 'space', 'room', 'area'],
  quantity: ['數量', '數目', 'qty', 'quantity'],
  unit: ['單位', 'unit'],
  unitPrice: ['單價', '單價元', '報價', '售價', 'price', 'unitprice'],
  unitCost: ['成本', '成本單價', '進價', '成本價', 'cost', 'unitcost'],
  amount: ['小計', '金額', '複價', '復價', '合價', '總價', '合計', '總計', 'amount', 'total', 'subtotal'],
  number: ['項次', '序號', '編號', '項號', 'no', 'no.', '#'],
}

function headerField(cell: string): PasteField | null {
  const name = halfWidth(cell).replace(/\([^)]*\)/g, '').replace(/[\s/、,:及和與]/g, '').toLowerCase()
  const known = Object.entries(headerNames) as [PasteField, string[]][]
  return known.find(([, names]) => names.includes(name))?.[0] ?? null
}

const headerWithinRows = 12

export function findHeader(table: string[][]): number {
  if (table[0]?.length === 1) {
    return table.length > 1 && headerField(table[0][0]) ? 0 : -1
  }
  return table.slice(0, headerWithinRows).findIndex((row) => {
    const fields = new Set(row.map(headerField).filter(Boolean))
    return fields.size >= 3 || (fields.size === 2 && row.filter(Boolean).length === 2)
  })
}

function onlyFirst(fields: PasteField[]): PasteField[] {
  return fields.map((field, index) => (fields.indexOf(field) === index ? field : 'skip'))
}

const otherUnits = ['盞', '支', '只', '個', '套', '口', '迴', '車', '天', '工', '間', '面', '座', '扇', '月', '米', '公尺', 'cm', 'm', 'm2', '㎡', '平方公尺', '平方米', '層', '塊', '條', '桶', '件', '張', '門', '戶', '趟', '次', '人', '具', '顆', '孔', '樓', '盒', '箱', '才數', '台尺', '呎', '批', '全', '組/套']
export const knownUnits = new Set<string>([...commonUnits, ...otherUnits])

const nearlyNumber = /^[約~±]?\s*\d[\d.,]*\s*[^\w\s]{0,2}$/

function isNumber(cell: string): boolean {
  return parseQuantity(tidyQuantity(cell)) !== null || parseMoney(tidyMoney(cell)) !== null || nearlyNumber.test(halfWidth(cell))
}

function guessNumbers(columns: { index: number; values: string[] }[], table: string[][], units: boolean): Map<number, PasteField> {
  const [first, second, third] = columns
  if (columns.length === 0) {
    return new Map()
  }
  if (columns.length === 1) {
    const large = first.values.every((value) => (parseMoney(tidyMoney(value)) ?? 0) >= 100)
    return new Map([[first.index, large ? 'unitPrice' : 'quantity']])
  }
  if (columns.length === 2) {
    const multiplies = !units && first.values.every((value) => (parseMoney(tidyMoney(value)) ?? 0) >= 1000)
    return new Map<number, PasteField>(multiplies ? [[first.index, 'unitPrice'], [second.index, 'amount']] : [[first.index, 'quantity'], [second.index, 'unitPrice']])
  }
  const adds = table.some((row) => amountOf(row[first.index], row[second.index]) === parseMoney(tidyMoney(row[third.index])))
  return new Map<number, PasteField>([
    [first.index, 'quantity'],
    [second.index, 'unitPrice'],
    ...(adds ? [[third.index, 'amount'] as [number, PasteField]] : []),
  ])
}

function amountOf(quantity: string, price: string): number | null {
  const milli = parseQuantity(tidyQuantity(quantity))
  const unitPrice = parseMoney(tidyMoney(price))
  return milli === null || unitPrice === null ? null : lineAmount(milli, unitPrice)
}

export function guessColumns(table: string[][]): PasteField[] {
  const columns = (table[0] ?? []).map((_, index) => ({ index, values: table.map((row) => row[index]).filter(Boolean) }))
  const found = new Map<number, PasteField>()
  const mostly = (values: string[], test: (value: string) => boolean) => values.length > 0 && values.filter(test).length >= values.length * 0.6
  const unit = columns.find(({ values }) => mostly(values, (value) => knownUnits.has(halfWidth(value).toLowerCase())))
  if (unit) {
    found.set(unit.index, 'unit')
  }
  const numeric = columns.filter(({ index, values }) => index !== unit?.index && mostly(values, isNumber))
  const [leading] = numeric
  const counts = leading?.index === 0 && leading.values.length > 1 && leading.values.every((value, at) => Number(value) === Number(leading.values[0]) + at)
  if (counts) {
    found.set(0, 'number')
  }
  const texts = columns.filter(({ index, values }) => values.length > 0 && index !== unit?.index && !numeric.some((column) => column.index === index))
  const [tradeText] = texts
  const startsWithTrade = texts.length > 1 && mostly(tradeText.values, isKnownTrade)
  if (startsWithTrade) {
    found.set(tradeText.index, 'trade')
  }
  const words: PasteField[] = ['name', 'brandModel', 'note']
  texts.slice(startsWithTrade ? 1 : 0).forEach(({ index }, at) => found.set(index, words[at] ?? 'skip'))
  for (const [index, field] of guessNumbers(counts ? numeric.slice(1) : numeric, table, unit !== undefined)) {
    found.set(index, field)
  }
  return columns.map(({ index }) => found.get(index) ?? 'skip')
}

const usualTrades = ['保護', '拆除', '水電', '泥作', '防水', '木作', '油漆', '系統櫃', '鋁窗', '空調', '地板', '玻璃', '鐵件', '石材', '燈具', '窗簾', '家具', '清潔']

function isKnownTrade(text: string): boolean {
  return usualTrades.some((trade) => sameTrade(trade, text))
}

export type PasteSetup = { header: number; columns: PasteField[] }

export function readSetup(table: string[][]): PasteSetup {
  const header = findHeader(table)
  if (header >= 0) {
    return { header, columns: onlyFirst(table[header].map((cell) => headerField(cell) ?? 'skip')) }
  }
  return { header, columns: table[0]?.length === 1 ? ['name'] : guessColumns(table) }
}

export type PasteLine = {
  id: number
  kind: 'item' | 'trade' | 'total' | 'above'
  text: string
  item: DraftItem
  problems: string[]
  badFields: GridField[]
}

export type PasteBase = { trade: string; trades: string[]; allowDeduction: boolean }

const numeral = '[一二三四五六七八九十壹貳參叁肆伍陸柒捌玖拾]+'
const headingNumber = new RegExp(`^(?:${numeral}|[A-Z]|[IVX]+)$`)
const headingStart = new RegExp(`^[(（]?${numeral}[)）]?[、.．,，:：\\s]\\s*`)
const anyNumbering = new RegExp(`^[(（]?(?:${numeral}|[A-Z]|[IVX]+|\\d+)[)）]?[、.．:：\\s]\\s*`)
const totalText = /^(?:小計|合計|總計|總價|總金額|未稅|含稅|稅金|營業稅|稅額|工程總|本頁)|(?:小計|合計|總計)[:：]?$/

function headingTrade(text: string, trades: string[]): string {
  const name = text.replace(anyNumbering, '').trim()
  return trades.find((trade) => sameTrade(trade, name)) ?? (name.length > 2 ? name.replace(/工程$/, '') : name)
}

function isHeading(text: string, number: string, trades: string[]): boolean {
  return /工程$/.test(text) || headingStart.test(text) || headingNumber.test(number) || isKnownTrade(text) || trades.some((trade) => sameTrade(trade, text))
}

const quantityWithUnit = /^([\d.,\s]+?)\s*([^\d\s.,]{1,4})$/

function pastedItem(cells: Partial<Record<PasteField, string>>, trade: string, base: PasteBase): Pick<PasteLine, 'item' | 'problems' | 'badFields'> {
  const blank = blankItem(trade)
  const joined = cells.unit ? null : quantityWithUnit.exec(halfWidth(cells.quantity ?? ''))
  const quantityText = tidyQuantity(joined ? joined[1] : (cells.quantity ?? blank.quantity))
  let deduction = false
  let quantity = quantityText
  let unitPrice = tidyMoney(cells.unitPrice ?? '')
  if (base.allowDeduction && (quantity.startsWith('-') || (parseMoney(unitPrice) ?? 0) < 0)) {
    deduction = true
    quantity = quantity.replace(/^-/, '')
    unitPrice = unitPrice.replace(/^-/, '')
  }
  const amount = cells.amount ? parseMoney(tidyMoney(cells.amount)) : null
  const lump = unitPrice === '' && amount !== null && amount >= 0 && parseQuantity(quantity) === 1000
  if (lump) {
    unitPrice = String(amount)
  }
  const item: DraftItem = {
    ...blank,
    name: cells.name ?? '',
    brandModel: cells.brandModel ?? '',
    note: cells.note ?? '',
    quantity,
    unit: joined?.[2] ?? cells.unit ?? blank.unit,
    unitPrice,
    deduction,
    ...(cells.unitCost ? { unitCost: tidyMoney(cells.unitCost) } : {}),
    ...(cells.space ? { space: cells.space } : {}),
  }
  const badFields: GridField[] = []
  const problems: string[] = []
  const bad = (field: GridField, problem: string) => {
    badFields.push(field)
    problems.push(problem)
  }
  const milli = quantity ? parseQuantity(quantity) : null
  const price = unitPrice ? parseMoney(unitPrice) : null
  const cost = item.unitCost ? parseMoney(item.unitCost) : null
  if (!item.name) {
    bad('name', '沒有項目名稱')
  }
  if (quantity && (milli === null || milli <= 0)) {
    bad('quantity', `數量「${quantity}」要是大於 0 的數字`)
  }
  if (unitPrice && (price === null || price < 0)) {
    bad('unitPrice', price === null ? `單價「${unitPrice}」要是整數元` : `單價「${formatMoney(price)}」不收負數，折抵請填優惠折讓`)
  }
  if (item.unitCost && (cost === null || cost < 0)) {
    bad('unitCost', `成本「${item.unitCost}」要是整數元`)
  }
  if ((item.space?.length ?? 0) > maxItemSpace) {
    bad('space', `空間最多 ${maxItemSpace} 字`)
  }
  if (cells.amount && badFields.length === 0) {
    const computed = milli !== null && price !== null ? lineAmount(milli, price) : null
    if (amount === null) {
      problems.push(`小計「${cells.amount}」看不懂`)
    } else if (computed === null) {
      problems.push(`原表小計 ${formatMoney(amount)}，${price === null ? '沒有單價' : '沒有數量'}`)
    } else if (Math.abs(amount) !== computed) {
      problems.push(`原表小計 ${formatMoney(amount)}，數量 × 單價是 ${formatMoney(computed)}`)
    }
  }
  return { item, problems, badFields }
}

export function readLines(table: string[][], { header, columns }: PasteSetup, base: PasteBase): PasteLine[] {
  let trade = base.trade
  const lines: PasteLine[] = []
  for (const [id, row] of table.entries()) {
    const text = row.filter(Boolean).join(' ')
    if (id === header || !text) {
      continue
    }
    const cells: Partial<Record<PasteField, string>> = {}
    columns.forEach((field, index) => {
      if (field !== 'skip' && (row[index] || field === 'quantity' || field === 'unit')) {
        cells[field] = row[index]
      }
    })
    const numbers = [cells.quantity, cells.unit, cells.unitPrice].some(Boolean)
    const title = cells.name ?? cells.trade ?? (numbers ? '' : text)
    const kind = id < header ? 'above' : totalText.test(title) ? 'total' : !numbers && title && isHeading(title, cells.number ?? '', base.trades) ? 'trade' : 'item'
    if (kind === 'trade') {
      trade = headingTrade(title, base.trades)
    } else if (kind === 'item' && cells.trade) {
      trade = headingTrade(cells.trade, base.trades)
    }
    lines.push({ id, kind, text, ...pastedItem(cells, trade, base) })
  }
  return lines.map((line, index) => (line.kind === 'trade' && lines[index + 1]?.kind !== 'item' ? { ...line, kind: 'item' } : line))
}

export function hasOwnTrade({ columns }: PasteSetup, lines: PasteLine[]): boolean {
  return columns.includes('trade') || lines.find(({ kind }) => kind === 'item' || kind === 'trade')?.kind === 'trade'
}

export function pickedAtFirst({ kind, item }: PasteLine): boolean {
  return kind === 'item' && (item.name !== '' || item.unitPrice !== '')
}

export function pastedLumpText({ item, kind }: PasteLine, row: string[], { columns }: PasteSetup): string {
  const priced = row[columns.indexOf('unitPrice')]
  return kind === 'item' && item.unitPrice && !priced ? `單價用小計 ${formatMoney(Number(item.unitPrice))}` : ''
}

export function isSure(table: string[][], setup: PasteSetup, lines: PasteLine[], base: PasteBase): boolean {
  if (setup.header < 0 && table[0]?.length !== 1) {
    return false
  }
  const unread = setup.columns.some((field, index) => field === 'skip' && table.some((row) => row[index]))
  return (
    !unread &&
    setup.columns.includes('name') &&
    lines.length > 0 &&
    lines.every(({ kind, problems }) => (kind === 'item' || kind === 'trade') && problems.length === 0) &&
    (base.trade !== '' || hasOwnTrade(setup, lines))
  )
}

export type Pasted = { added: string[]; changed: { key: string; before: Partial<DraftItem>; after: Partial<DraftItem> }[]; cells: number; notes: string[] }

export function addPasted(items: DraftItem[], added: DraftItem[]): { items: DraftItem[]; pasted: Pasted } {
  return { items: insertInSiteOrder(items, added), pasted: { added: added.map(({ key }) => key), changed: [], cells: 0, notes: [] } }
}

type FillInput = { items: DraftItem[]; rows: DraftItem[]; at: GridPlace; fields: GridField[]; table: string[][]; allowDeduction: boolean }

export function fillCells({ items, rows, at, fields, table, allowDeduction }: FillInput): { items: DraftItem[]; pasted: Pasted } {
  const columns = fields.flatMap((field): PasteField[] => (field === 'unitPrice' ? ['unitPrice', 'amount'] : [field]))
  const target = columns.slice(columns.indexOf(at.field))
  const from = rows.findIndex(({ key }) => key === at.key)
  const below = rows.slice(from)
  const pasted: Pasted = { added: [], changed: [], cells: 0, notes: [] }
  const filled = new Map<string, DraftItem>()
  const extra: DraftItem[] = []
  let unlikeAmounts = 0
  for (const [index, cells] of table.entries()) {
    const row = below[index]
    const start = row ?? { ...blankItem(rows.at(-1)?.trade ?? ''), quantity: '' }
    let patch: Partial<DraftItem> = {}
    let amount = ''
    cells.slice(0, target.length).forEach((text, column) => {
      const field = target[column] as GridField | 'amount'
      if (field === 'amount') {
        amount = text
        return
      }
      patch = { ...patch, ...cellPatch(field, tidyCell(field, text), allowDeduction) }
      pasted.cells += 1
    })
    patch = { ...patch, ...('unitPrice' in patch ? settledPatch({ ...start, ...patch }, 'unitPrice', allowDeduction) : null) }
    const next = { ...start, ...patch }
    if (amount && amountOf(next.quantity, next.unitPrice) !== Math.abs(parseMoney(tidyMoney(amount)) ?? NaN)) {
      unlikeAmounts += 1
    }
    if (row) {
      filled.set(row.key, next)
      const before = Object.fromEntries(Object.keys(patch).map((field) => [field, row[field as keyof DraftItem]])) as Partial<DraftItem>
      pasted.changed.push({ key: row.key, before, after: patch })
    } else if (cells.some(Boolean)) {
      extra.push(next)
      pasted.added.push(next.key)
    }
  }
  const tooWide = (table[0]?.length ?? 0) - target.length
  if (extra.length > 0) {
    pasted.notes.push(`多出的 ${extra.length} 列加在最後，還沒有名稱`)
  }
  if (unlikeAmounts > 0) {
    pasted.notes.push(`${unlikeAmounts} 列的小計和原表不同`)
  }
  if (tooWide > 0) {
    pasted.notes.push(`右邊 ${tooWide} 欄沒有位置，沒貼上`)
  }
  const next = items.map((item) => filled.get(item.key) ?? item)
  return { items: extra.length > 0 ? [...next, ...extra] : next, pasted }
}

export type BadCell = { key: string; field: ItemField; negative: boolean }

function badCells(items: DraftItem[], keys: string[]): BadCell[] {
  const pasted = new Set(keys)
  return items
    .filter(({ key }) => pasted.has(key))
    .flatMap((item) => {
      const bad: [ItemField, boolean][] = [
        ['quantity', item.quantity.trim() !== '' && (parseQuantity(item.quantity) ?? 0) <= 0],
        ['unitPrice', item.unitPrice.trim() !== '' && (parseMoney(item.unitPrice) ?? -1) < 0],
        ['unitCost', Boolean(item.unitCost?.trim()) && (parseMoney(item.unitCost ?? '') ?? -1) < 0],
      ]
      return bad.filter(([, wrong]) => wrong).map(([field]) => ({ key: item.key, field, negative: isNegative(item, field) }))
    })
}

export function undoPaste(items: DraftItem[], { added, changed }: Pasted): DraftItem[] {
  const before = new Map(changed.map((change) => [change.key, change]))
  return items
    .filter(({ key }) => !added.includes(key))
    .map((item) => {
      const change = before.get(item.key)
      if (!change) {
        return item
      }
      const back = Object.entries(change.before).filter(([field]) => item[field as keyof DraftItem] === change.after[field as keyof DraftItem])
      return { ...item, ...Object.fromEntries(back) }
    })
}

export type PasteTarget = 'text' | 'fill' | 'rows'

const freeText: GridField[] = ['brandModel', 'note', 'space']

export function pasteTarget(text: string, html: string, field: GridField, table: string[][]): PasteTarget {
  const [first = []] = table
  if (table.length <= 1 && first.length <= 1) {
    return 'text'
  }
  if (!text.includes('\t') && freeText.includes(field) && !/<table/i.test(html)) {
    return 'text'
  }
  const { header, columns } = readSetup(table)
  return field === 'name' || (header >= 0 && columns.includes('name')) ? 'rows' : 'fill'
}

export function belowHeader(table: string[][]): string[][] {
  return table.slice(findHeader(table) + 1)
}

export function pasteBase(items: DraftItem[], at: GridPlace, allowDeduction: boolean): PasteBase {
  const row = items.find(({ key }) => key === at.key)
  const trades = [...new Set(items.filter((item) => !isUntouchedBlank(item)).map(sectionOf))]
  return { trade: row?.trade.trim() ?? '', trades, allowDeduction }
}

export type PasteStatus = { text: string; bad: BadCell[] }

export type PasteUndo = { added: string[]; status: (items: DraftItem[]) => PasteStatus | null; undo: (items: DraftItem[]) => DraftItem[] }

export function pasteUndo(next: DraftItem[], pasted: Pasted): PasteUndo {
  return {
    added: pasted.added,
    status: (items) => pasteStatus(items, next, pasted),
    undo: (items) => undoPaste(items, pasted),
  }
}

function pasteStatus(items: DraftItem[], after: DraftItem[], { added, changed, cells, notes }: Pasted): PasteStatus | null {
  const keys = [...added, ...changed.map(({ key }) => key)]
  const what = changed.length > 0 ? `已貼上 ${cells} 格` : `已貼上 ${added.length} 項`
  const wasBad = badCells(after, keys).length > 0
  const bad = badCells(items, keys)
  const negative = bad.filter((cell) => cell.negative).length
  const nothingLeft = wasBad ? bad.length === 0 : notes.length === 0 && items !== after
  if (nothingLeft || !items.some(({ key }) => keys.includes(key))) {
    return null
  }
  const wrong = [bad.length > negative ? `${bad.length - negative} 格看不懂` : '', negative > 0 ? `${negative} 格不收負數` : ''].filter(Boolean).join('、')
  return { text: [what, wrong, ...notes].filter(Boolean).join('，'), bad }
}
