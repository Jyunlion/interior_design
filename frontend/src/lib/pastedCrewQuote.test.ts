import { describe, expect, it } from 'vitest'
import type { CrewPriceQuote, CrewPriceRequest } from '../api/types.ts'
import { applyCrewPrice } from './crewPrices.ts'
import { readCrewQuote } from './crewQuoteText.ts'
import { blankItem, type DraftItem } from './items.ts'
import { addedDrafts, crewAmountsOf, checkTotal, costedTargets, costOf, coveredAtFirst, leftOut, likelyTarget, matchRows, newItem, orderLines, pasteInput, requestToJoin, rowIssue, rowText, statedTotalProblem, targetsInOrder, targetsInQuote, usualBasis, type PriceTarget } from './pastedCrewQuote.ts'
import { lineForm } from './workOrders.ts'

function draft(name: string, quantity: string, unit = '個', fields: Partial<DraftItem> = {}): DraftItem {
  return { ...blankItem('水電'), key: name + (fields.space ?? ''), name, quantity, unit, ...fields }
}

function target(name: string, quantity: number, unit = '個', fields: Partial<PriceTarget> = {}): PriceTarget {
  return { key: name, lineId: 0, name, spec: '', space: '', unit, quantityMilli: quantity * 1000, ...fields }
}

const request: CrewPriceRequest = {
  id: 5, trade: '水電工程', location: '', note: '', quotes: [], createdAt: '2026-12-20T00:00:00Z',
  lines: [{ id: 1, name: '插座', spec: '', space: '客廳', unit: '個', quantityMilli: 12_000, askedUnit: '個', askedQuantityMilli: 12_000 }],
}

const plain = (text: string) => text.replace(/NT\$\s*/g, '$')

describe('matching what the crew wrote to the quote', () => {
  it('takes the same name, and the space when the name repeats, but never guesses', () => {
    const targets = [target('插座', 5, '個', { key: 'a', space: '客廳' }), target('插座', 3, '個', { key: 'b', space: '主浴' }), target('專用迴路', 2, '迴', { key: 'c' })]
    const { rows } = readCrewQuote('主浴：\n插座 3個 @350\n客廳插座 5個 @350\n廚房專用迴路 2迴 @3500')
    const choices = matchRows(rows, targets)
    expect(rows.map(({ id }) => choices[id])).toEqual(['b', 'a', ''])
    expect(likelyTarget(rows[2], targets, choices)?.key).toBe('c')
    expect(rowIssue(rows[2], costedTargets(rows, targets, choices), choices)).toBe('place')
    expect(rowIssue(rows[2], costedTargets(rows, targets, { ...choices, [rows[2].id]: leftOut }), { ...choices, [rows[2].id]: leftOut })).toBe('')
  })

  it('makes everything a new item when the quote has nothing of this trade yet', () => {
    const { rows } = readCrewQuote('插座 12個 @350\n配管 一式 45000')
    const choices = matchRows(rows, [])
    expect(Object.values(choices)).toEqual([newItem, newItem])
    expect(addedDrafts(costedTargets(rows, [], choices), '水電').map(({ trade, name, quantity, unit, unitPrice }) => [trade, name, quantity, unit, unitPrice])).toEqual([['水電', '插座', '12', '個', ''], ['水電', '配管', '1', '式', '']])
  })

  it('joins the earlier request of the same trade and adds only what it does not hold', () => {
    expect(requestToJoin([request], '水電')).toBe(request)
    expect(requestToJoin([request], '木作')).toBeUndefined()
    expect(targetsInQuote(request, [draft('插座', '12', '個', { space: '客廳' }), draft('開關', '8'), draft('網路', '')], '水電').map(({ key, lineId }) => [key, lineId])).toEqual([['line-1', 1], ['開關', 0]])
    expect(targetsInOrder(request, [{ key: 'x', name: '插座', space: '客廳', unit: '個', quantityMilli: 12_000 }, { key: 'y', name: '減作', space: '', unit: '式', quantityMilli: -1000 }]).map(({ key, lineId }) => [key, lineId])).toEqual([['x', 1]])
  })
})

it('leaves an unknown item without a price in the remark', () => {
  const { rows, remark } = readCrewQuote('打牆另計\n插座 1個 350')
  expect(matchRows(rows, [])).toEqual({ 1: leftOut, 2: newItem })
  expect(remark).toBe('打牆另計')
})

describe('the cost of one item', () => {
  it.each([
    ['插座 12個 @350', target('插座', 10), 350, 12_000, '', ''],
    ['插座 @350', target('插座', 10), 350, 10_000, '', ''],
    ['插座 12個 共4200', target('插座', 10), 350, 12_000, '', ''],
    ['插座 12個 4200', target('插座', 10), 0, 10_000, '', 'kind'],
    ['插座 350', target('插座', 10), 0, 10_000, '', 'kind'],
    ['配管 45000', target('配管', 1, '式'), 45_000, 1000, '', ''],
    ['浴室防水 共18000', target('浴室防水', 4, '坪'), 4500, 4000, '', ''],
    ['浴室防水 共10000', target('浴室防水', 3, '坪'), 3333, 3000, '除不盡，每坪算 $3,333，合起來是 $9,999', ''],
    ['浴室防水 2間 @9000', target('浴室防水', 4, '坪'), 4500, 4000, '單位不同，用這項 $18,000 換算成每坪 $4,500', ''],
    ['壁磚 @90/才', target('壁磚', 4, '坪'), 0, 4000, '師傅用「才」報，這項是「坪」，請改成每坪多少', 'price'],
    ['壁磚 4平方公尺 @900', target('壁磚', 4, 'm²'), 900, 4000, '', ''],
    ['冷氣排水 另計', target('冷氣排水', 2, '處'), 0, 2000, '', ''],
  ] as const)('%s', (text, item, unitPrice, quantityMilli, note, ask) => {
    const cost = costOf(readCrewQuote(text).rows, item)
    expect({ ...cost, note: plain(cost.note) }).toEqual({ unitPrice, quantityMilli, note, ask })
  })

  it('adds up two lines for the same item', () => {
    expect(costOf(readCrewQuote('主浴插座 3個 @400\n廚房插座 5個 @320').rows, target('插座', 8))).toMatchObject({ unitPrice: 350, quantityMilli: 8000 })
  })

  it('says when the crew multiplied wrong', () => {
    const [row] = readCrewQuote('插座 12個 @350 小計4300').rows
    expect(plain(statedTotalProblem(row))).toBe('算起來是 $4,200，師傅寫 $4,300')
    expect(plain(rowText(row))).toBe('12 個 × $350 ＝ $4,200')
  })
})

describe('the total the crew wrote', () => {
  const check = (text: string) => {
    const read = readCrewQuote(text)
    const total = checkTotal(read, read.rows)
    return [total.explained, usualBasis(total), plain(total.text)]
  }

  it.each([
    ['插座 12個 @350\n總共4200', true, 'lines', '各項加起來 $4,200，和師傅寫的總共一樣。'],
    ['插座 12個 @350\n折讓200\n總共4000', true, 'total', '各項加起來 $4,200，算進折讓 $200，總共 $4,000。'],
    ['插座 12個 @350\n折讓200', true, 'total', '各項加起來 $4,200，算進折讓 $200，是 $4,000。師傅沒有寫總共。'],
    ['插座 12個 4200\n開關 2個 500\n算你便宜200', false, 'lines', '師傅寫了折讓 $200，沒有寫總共。先選單價還是總價，才算得出來。'],
    ['插座 12個 @350\n稅210\n總共4410', true, 'total', '各項加起來 $4,200，算進稅 $210，總共 $4,410。'],
    ['插座 12個 @350\n總共5000', false, 'lines', '對不起來：各項加起來 $4,200，師傅寫總共 $5,000，少算了 $800。'],
    ['插座 12個 4200\n開關 2個 500\n總共5000', false, 'lines', '師傅寫總共 $5,000。先選單價還是總價，才知道對不對得起來。'],
    ['插座 12個 @350', true, 'lines', ''],
    ['配線一萬二、插座 @350 共 20 個、燈具另計\n算你便宜500', true, 'total', '各項加起來 $19,000，算進折讓 $500，是 $18,500。師傅沒有寫總共。'],
    ['全部連工帶料8萬5', true, 'total', ''],
  ])('%s', (text, explained, basis, words) => {
    expect(check(text)).toEqual([explained, basis, words])
  })

  it('covers what the message names, or everything when it names nothing', () => {
    const targets = [target('插座', 12), target('開關', 8), target('配管', 1, '式')]
    const covered = (text: string) => {
      const { rows } = readCrewQuote(text)
      return coveredAtFirst(costedTargets(rows, targets, matchRows(rows, targets)), text)
    }
    expect(covered('全部8萬5')).toEqual(['插座', '開關', '配管'])
    expect(covered('插座\n開關\n全部8萬5')).toEqual(['插座', '開關'])
    expect(covered('插座 12個 @350\n配管 另計\n總共4000')).toEqual(['插座'])
  })
})

describe('what is saved', () => {
  const crew = { contactId: 3, name: '阿明' }

  function decide(text: string, targets: PriceTarget[], basis: 'lines' | 'total' = 'lines', lumpSum = 0) {
    const read = readCrewQuote(text)
    const costed = costedTargets(read.rows, targets, matchRows(read.rows, targets))
    return { trade: '水電', crew, read, source: ` ${text} `, costed, basis, lumpSum, covered: coveredAtFirst(costed, text), withMaterials: false, clientExclusions: [] }
  }

  it('starts a comparison with every item of the trade, so a missing one shows', () => {
    const input = pasteInput(decide('插座 12個 @350\n配管 不做', [target('插座', 10), target('開關', 8), target('配管', 1, '式')]), undefined, '台北市')
    expect(input).toMatchObject({ requestId: 0, trade: '水電', location: '台北市', crewContactId: 3, crewName: '', mode: 'unit', lumpSum: 0, sourceText: '插座 12個 @350\n配管 不做' })
    expect(input.lines.map(({ name, unitPrice, quantityMilli, pricedQuantityMilli, declined }) => [name, unitPrice, quantityMilli, pricedQuantityMilli, declined])).toEqual([['插座', 350, 10_000, 12_000, false], ['開關', 0, 8000, 0, false], ['配管', 0, 1000, 1000, true]])
  })

  it('spreads a discounted total by what the crew asked for each item, not evenly', () => {
    const decided = decide('插座 12個 @350\n開關 8個 @300\n折讓 600', [target('插座', 12), target('開關', 8)], 'total', 6000)
    const lines = pasteInput(decided, undefined, '').lines.map((line, index) => ({ ...request.lines[0], id: index + 1, name: line.name, space: '', unit: line.unit, quantityMilli: line.quantityMilli }))
    const amounts = crewAmountsOf(decided.costed, { lines })
    expect([...amounts]).toEqual([[1, 4200], [2, 2400]])
    const answered = lines.map((line) => ({ lineId: line.id, state: 'lump' as const, unitPrice: 0, amount: 0, pricedUnit: line.unit, pricedQuantityMilli: line.quantityMilli, quantityChanged: false }))
    const quote = { answer: { mode: 'lump', lumpSum: 6000 }, result: { lines: answered } } as unknown as CrewPriceQuote
    const applied = applyCrewPrice([draft('插座', '12'), draft('開關', '8')], { ...request, lines }, quote, amounts)
    expect([applied.byCrewAmounts, applied.drafts.map(({ unitCost }) => unitCost)]).toEqual([true, ['318', '273']])
  })

  it('adds only priced items to a comparison that exists', () => {
    const targets = [target('插座', 12, '個', { lineId: 1 }), target('開關', 8), target('配管', 1, '式')]
    expect(pasteInput(decide('插座 12個 @350\n開關 8個 @300', targets), request, '').lines.map(({ lineId, name }) => [lineId, name])).toEqual([[1, '插座'], [0, '開關']])
    const lump = pasteInput(decide('開關\n全部 9000', targets, 'total', 9000), request, '')
    expect([lump.mode, lump.lumpSum, lump.lines.map(({ lineId, declined }) => [lineId, declined])]).toEqual(['lump', 9000, [[1, true], [0, false]]])
  })

  it('fills the work order without losing its own lines', () => {
    const lines = [{ name: '插座', space: '', unit: '個', quantityMilli: 12_000, unitPrice: 0, sourceKey: 'change_order:1:2', changeOrderNumber: 1 }, { name: '開關', space: '', unit: '個', quantityMilli: 8000, unitPrice: 0, sourceKey: '', changeOrderNumber: 0 }].map(lineForm)
    const targets = targetsInOrder(undefined, lines.map((line) => ({ ...line, quantityMilli: Number(line.quantity) * 1000 })))
    const read = readCrewQuote('插座 12個 @350\n網路線 3處 @900')
    const choices = { ...matchRows(read.rows, targets), [read.rows[1].id]: newItem }
    const costed = costedTargets(read.rows, targets, choices)
    expect(orderLines(lines, { costed, basis: 'lines', covered: [] }).map(({ name, quantity, price, sourceKey }) => [name, quantity, price, sourceKey])).toEqual([['插座', '12', '350', 'change_order:1:2'], ['開關', '8', '', ''], ['網路線', '3', '900', '']])
    expect(orderLines(lines, { costed, basis: 'total', covered: [lines[0].key, `new-${read.rows[1].id}`] }).map(({ name, price }) => [name, price])).toEqual([['插座', ''], ['網路線', '']])
  })
})
