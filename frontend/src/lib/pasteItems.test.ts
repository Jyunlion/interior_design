import { describe, expect, it } from 'vitest'
import { gridFields } from './itemGrid.ts'
import { blankItem, draftAmount, type DraftItem } from './items.ts'
import { belowHeader, fillCells, findHeader, guessColumns, isSure, parseTable, pasteBase, pasteTarget, pasteUndo, pickedAtFirst, readLines, readSetup, undoPaste, addPasted } from './pasteItems.ts'

const base = { trade: '木作', trades: ['木作', '水電'], allowDeduction: false }

function read(text: string, over: Partial<typeof base> = {}) {
  const table = parseTable(text)
  const setup = readSetup(table)
  const used = { ...base, ...over }
  const lines = readLines(table, setup, used)
  return { table, setup, lines, sure: isSure(table, setup, lines, used) }
}

function named(trade: string, name: string, over: Partial<DraftItem> = {}): DraftItem {
  return { ...blankItem(trade), name, unitPrice: '1000', ...over }
}

describe('parseTable', () => {
  it('reads tabs, line breaks inside quotes and doubled quotes, and pads short rows', () => {
    expect(parseTable('項目\t數量\r\n"平釘\n天花板"\t10\r\n"6"" 管"\r\n6" 彎頭\t2\r\n\r\n')).toEqual([
      ['項目', '數量'],
      ['平釘 天花板', '10'],
      ['6" 管', ''],
      ['6" 彎頭', '2'],
    ])
  })

  it('gives nothing for an empty clipboard', () => {
    expect(parseTable('')).toEqual([])
    expect(pasteTarget('', '', 'name', [])).toBe('text')
  })
})

describe('a block with a header row', () => {
  it('maps the columns and reads Excel numbers', () => {
    const { setup, lines, sure } = read('項次\t工程項目\t規格\t數量\t單位\t單價(元)\t複價\n1\t平釘天花板\t矽酸鈣板\t１２.50\t坪\tNT$ 3,800\t47,500\n2\t窗簾盒\t\t1,200\tcm\t＄35.00\t42000')
    expect(setup.columns).toEqual(['number', 'name', 'brandModel', 'quantity', 'unit', 'unitPrice', 'amount'])
    expect(lines.map(({ item }) => [item.trade, item.name, item.brandModel, item.quantity, item.unit, item.unitPrice])).toEqual([
      ['木作', '平釘天花板', '矽酸鈣板', '12.5', '坪', '3800'],
      ['木作', '窗簾盒', '', '1200', 'cm', '35'],
    ])
    expect(sure).toBe(true)
  })

  it('follows trade headings and offers totals without picking them', () => {
    const { lines, sure } = read('項次\t項目\t數量\t單位\t單價\t小計\n一\t拆除工程\t\t\t\t30,000\n1\t拆除隔間\t10\t坪\t3000\t30,000\n\t小計\t\t\t\t30,000\n二\t水電工程\t\t\t\t\n1\t插座\t8\t處\t1500\t12,000')
    expect(lines.map(({ kind, item }) => [kind, item.trade])).toEqual([
      ['trade', '拆除'],
      ['item', '拆除'],
      ['total', '拆除'],
      ['trade', '水電'],
      ['item', '水電'],
    ])
    expect(lines.filter(pickedAtFirst).map(({ item }) => item.name)).toEqual(['拆除隔間', '插座'])
    expect(sure).toBe(false)
  })

  it('treats a heading with nothing under it as an item', () => {
    const { lines } = read('項目\t數量\t單位\t單價\n保護工程\t\t\t\n拆除工程\t\t\t\n打牆\t1\t式\t9000')
    expect(lines.map(({ kind, item }) => [kind, item.name])).toEqual([
      ['item', '保護工程'],
      ['trade', '拆除工程'],
      ['item', '打牆'],
    ])
  })

  it('carries a merged trade cell down and reads a lump price from the amount', () => {
    const { lines } = read('工種\t項目\t數量\t單位\t單價\t金額\n水電工程\t全室配線\t1\t式\t\t85,000\n\t插座\t3\t處\t1500\t4500')
    expect(lines.map(({ item }) => [item.trade, item.unitPrice])).toEqual([
      ['水電', '85000'],
      ['水電', '1500'],
    ])
  })

  it('keeps cells it cannot read and says so', () => {
    const { lines, sure } = read('項目\t數量\t單位\t單價\t小計\n油漆\t約30\t坪\t900\t\n踢腳板\t2\t尺\t35.5\t71\n門片\t2\t樘\t9000\t19000\n門鎖\t2\t組\t\t3000')
    expect(lines.map(({ item, badFields }) => [item.quantity, item.unitPrice, badFields])).toEqual([
      ['約30', '900', ['quantity']],
      ['2', '35.5', ['unitPrice']],
      ['2', '9000', []],
      ['2', '', []],
    ])
    expect(lines[2].problems).toEqual(['原表小計 NT$ 19,000，數量 × 單價是 NT$ 18,000'])
    expect(lines[3].problems).toEqual(['原表小計 NT$ 3,000，沒有單價'])
    expect(sure).toBe(false)
  })

  it('asks when a filled column is unknown or the trade is unknown', () => {
    expect(read('項目\t數量\t單價\t廠商\n櫃體\t1\t100\t阿明').sure).toBe(false)
    expect(read('項目\t數量\t單價\n櫃體\t1\t100', { trade: '' }).sure).toBe(false)
    expect(read('項目\t數量\t單價\n櫃體\t1\t100').sure).toBe(true)
  })

  it('lists title rows above the header', () => {
    const { setup, lines } = read('王宅報價單\t\t\n項目\t數量\t單價\n櫃體\t1\t100')
    expect(setup.header).toBe(1)
    expect(lines[0]).toMatchObject({ kind: 'above', text: '王宅報價單' })
  })

  it('makes a negative line a deduction only where deductions are allowed', () => {
    const text = '項目\t數量\t單價\n原櫃體不做\t1\t-12,000'
    expect(read(text).lines[0].badFields).toEqual(['unitPrice'])
    const { item } = read(text, { allowDeduction: true }).lines[0]
    expect(item).toMatchObject({ deduction: true, unitPrice: '12000' })
    expect(draftAmount(item)).toBe(-12000)
  })
})

describe('a block without a header row', () => {
  it('guesses columns from what is in them and never adds without asking', () => {
    const { table, setup, sure } = read('1\t平釘天花板\t12.5\t坪\t3800\t47500\n2\t窗簾盒\t20\t尺\t350\t7000')
    expect(findHeader(table)).toBe(-1)
    expect(setup.columns).toEqual(['number', 'name', 'quantity', 'unit', 'unitPrice', 'amount'])
    expect(sure).toBe(false)
  })

  it('tells a trade column, a price-only column and a spec apart', () => {
    expect(guessColumns([['水電', '插座', '國際牌', '8', '處', '1500'], ['木作', '天花板', '矽酸鈣', '12', '坪', '3800']])).toEqual(['trade', 'name', 'brandModel', 'quantity', 'unit', 'unitPrice'])
    expect(guessColumns([['插座', '1500'], ['天花板', '3800']])).toEqual(['name', 'unitPrice'])
    expect(guessColumns([['插座', '8'], ['天花板', '12.5']])).toEqual(['name', 'quantity'])
  })

  it('adds a plain list of names straight away', () => {
    const { lines, sure } = read('平釘天花板\n窗簾盒\n')
    expect(lines.map(({ item }) => item.name)).toEqual(['平釘天花板', '窗簾盒'])
    expect(sure).toBe(true)
  })
})

describe('where a block goes', () => {
  it('leaves one cell and wrapped text to the browser', () => {
    expect(pasteTarget('3800', '', 'unitPrice', parseTable('3800'))).toBe('text')
    expect(pasteTarget('第一行\n第二行', '', 'note', parseTable('第一行\n第二行'))).toBe('text')
    expect(pasteTarget('第一行\n第二行', '<table>', 'note', parseTable('第一行\n第二行'))).toBe('fill')
    expect(pasteTarget('800\n900', '', 'unitPrice', parseTable('800\n900'))).toBe('fill')
    expect(pasteTarget('a\tb', '', 'name', parseTable('a\tb'))).toBe('rows')
    expect(pasteTarget('項目\t單價\n門\t9000', '', 'unitPrice', parseTable('項目\t單價\n門\t9000'))).toBe('rows')
  })

  it('takes the trade of the current row, but leaves the space to the pasted block', () => {
    const row = named('水電', '插座', { space: '主臥' })
    const from = pasteBase([row, named('木作', '櫃')], { key: row.key, field: 'name' }, false)
    expect(from).toEqual({ trade: '水電', trades: ['水電', '木作'], allowDeduction: false })
    const table = parseTable('項目\t空間\t數量\n開關\t主臥\t1\n迴路\t\t2')
    expect(readLines(table, readSetup(table), from).map(({ item }) => item.space)).toEqual(['主臥', undefined])
  })
})

describe('filling cells from the current one', () => {
  const fields = gridFields({ note: false, cost: false })

  it('goes right and down, skips the computed column and can be taken back', () => {
    const rows = [named('木作', '天花板'), named('木作', '櫃體'), named('水電', '插座')]
    const table = parseTable('10\t坪\t3,800\t38,000\n約2\t組\t9000\t18,000')
    const { items, pasted } = fillCells({ items: rows, rows, at: { key: rows[0].key, field: 'quantity' }, fields, table, allowDeduction: false })
    expect(items.map(({ quantity, unit, unitPrice }) => [quantity, unit, unitPrice])).toEqual([
      ['10', '坪', '3800'],
      ['約2', '組', '9000'],
      ['1', '式', '1000'],
    ])
    expect(pasteUndo(items, pasted).status(items)?.text).toBe('已貼上 6 格，1 格看不懂，1 列的小計和原表不同')
    const edited = items.map((item, index) => (index === 1 ? { ...item, quantity: '2' } : item))
    expect(undoPaste(edited, pasted)).toEqual([rows[0], { ...rows[1], quantity: '2' }, rows[2]])
  })

  it('drops a header, keeps rows and columns that do not fit in sight', () => {
    const rows = [named('木作', '天花板')]
    const table = belowHeader(parseTable('單價\n800\n900'))
    const { items, pasted } = fillCells({ items: rows, rows, at: { key: rows[0].key, field: 'unitPrice' }, fields, table, allowDeduction: false })
    expect(items.map(({ name, unitPrice }) => [name, unitPrice])).toEqual([
      ['天花板', '800'],
      ['', '900'],
    ])
    expect(pasteUndo(items, pasted).status(items)?.text).toContain('多出的 1 列加在最後，還沒有名稱')
    expect(pasteUndo(items, pasted).undo(items)).toEqual(rows)
    const wide = fillCells({ items: rows, rows, at: { key: rows[0].key, field: 'unitPrice' }, fields, table: [['1', '1', '備註']], allowDeduction: false })
    expect(wide.pasted.notes).toContain('右邊 1 欄沒有位置，沒貼上')
  })
})

it('puts pasted items after their trade and takes back only what it added', () => {
  const items = [named('木作', '天花板'), named('油漆', '刷漆')]
  const { items: next, pasted } = addPasted(items, [named('木作', '櫃體'), named('水電', '插座')])
  expect(next.map(({ name }) => name)).toEqual(['插座', '天花板', '櫃體', '刷漆'])
  expect(pasteUndo(next, pasted).status(next)?.text).toBe('已貼上 2 項')
  expect(undoPaste(next, pasted)).toEqual(items)
})
