import { describe, expect, it } from 'vitest'
import { addRowTo, afterEnter, cellIssue, cellPatch, cellText, groupedMoney, moveBeside, moveToTrade, renameSection, rowBeside, shiftRow, tidyCell, tidyMoney, tidyQuantity } from './itemGrid.ts'
import { gridAction } from './gridKeys.ts'
import { blankItem, type DraftItem } from './items.ts'

function named(trade: string, name: string, over: Partial<DraftItem> = {}): DraftItem {
  return { ...blankItem(trade), name, unitPrice: '1000', ...over }
}

const names = (items: DraftItem[]) => items.map(({ trade, name }) => `${trade}:${name}`)

describe('gridAction', () => {
  it('moves with Enter and the arrows', () => {
    expect(gridAction({ key: 'Enter' })).toBe('next')
    expect(gridAction({ key: 'Enter', shiftKey: true })).toBe('up')
    expect(gridAction({ key: 'ArrowDown' })).toBe('down')
    expect(gridAction({ key: 'ArrowUp', altKey: true })).toBe('moveUp')
    expect(gridAction({ key: 'Escape' })).toBe('restore')
    expect(gridAction({ key: 'F10', shiftKey: true })).toBe('menu')
  })

  it('leaves composing, undo, tabs and text selection to the browser', () => {
    expect(gridAction({ key: 'Enter', isComposing: true })).toBeNull()
    expect(gridAction({ key: 'Enter', keyCode: 229 })).toBeNull()
    expect(gridAction({ key: 'ArrowDown', isComposing: true })).toBeNull()
    expect(gridAction({ key: 'Escape', isComposing: true })).toBeNull()
    expect(gridAction({ key: 'z', ctrlKey: true })).toBeNull()
    expect(gridAction({ key: 'Enter', metaKey: true })).toBeNull()
    expect(gridAction({ key: 'Tab' })).toBeNull()
    expect(gridAction({ key: 'ArrowUp', shiftKey: true })).toBeNull()
  })
})

describe('moving between rows', () => {
  const rows = [named('木作', '天花板'), named('木作', '櫃體'), named('水電', '插座')]
  const groups = [
    { section: '木作', rows: rows.slice(0, 2) },
    { section: '水電', rows: rows.slice(2) },
  ]

  it('crosses trades with the arrows and stops at the ends', () => {
    expect(rowBeside(groups, rows[1].key, 1)).toBe(rows[2].key)
    expect(rowBeside(groups, rows[2].key, 1)).toBeNull()
    expect(rowBeside(groups, rows[0].key, -1)).toBeNull()
  })

  it('adds a row after the last one of a trade, but not after an empty one', () => {
    expect(afterEnter(groups, rows[0].key)).toEqual({ key: rows[1].key })
    expect(afterEnter(groups, rows[1].key)).toEqual({ addTo: '木作' })
    const blank = blankItem('木作')
    expect(afterEnter([{ section: '木作', rows: [rows[0], blank] }], blank.key)).toBeNull()
  })

  it('reuses an empty last row and keeps the room of the one above', () => {
    const items = [named('木作', '天花板', { space: '客廳' }), named('水電', '插座')]
    const added = addRowTo(items, '木作')
    expect(names(added.items)).toEqual(['木作:天花板', '木作:', '水電:插座'])
    expect(added.items[1].space).toBe('客廳')
    expect(addRowTo(added.items, '木作')).toEqual({ items: added.items, key: added.key })
    expect(names(addRowTo([named('', '雜項')], '其他').items)).toEqual([':雜項', ':'])
  })
})

describe('cells', () => {
  it('reads and writes a deduction as a minus quantity only where allowed', () => {
    expect(cellText(named('木作', '櫃', { deduction: true, quantity: '2' }), 'quantity')).toBe('-2')
    expect(cellPatch('quantity', '－3', true)).toEqual({ deduction: true, quantity: '3' })
    expect(cellPatch('quantity', '3', true)).toEqual({ deduction: false, quantity: '3' })
    expect(cellPatch('quantity', '-3', false)).toEqual({ quantity: '-3' })
  })

  it('tidies numbers and keeps what it cannot read', () => {
    expect(['1,200', '１２．５０', '.5', '10.0', '約3', '-2'].map(tidyQuantity)).toEqual(['1200', '12.5', '0.5', '10', '約3', '-2'])
    expect(['NT$ 1,200', '＄３８００', '1,200.00', '3.5萬', '900元', '(500)', '-', '35.5', '面議'].map(tidyMoney)).toEqual(['1200', '3800', '1200', '35000', '900', '-500', '', '35.5', '面議'])
    expect(tidyCell('note', ' 含安裝 ')).toBe('含安裝')
    expect([groupedMoney('38000'), groupedMoney(''), groupedMoney('35.5')]).toEqual(['38,000', '', '35.5'])
  })

  it('points out bad cells but not an untouched row', () => {
    expect(cellIssue(blankItem(), 'name')).toBe('')
    expect(cellIssue(named('木作', ''), 'name')).toContain('項目名稱')
    expect(cellIssue(named('木作', '櫃', { quantity: '0' }), 'quantity')).toContain('大於 0')
    expect(cellIssue(named('木作', '櫃', { unitPrice: '35.5' }), 'unitPrice')).toContain('整數')
    expect(cellIssue(named('木作', '櫃', { unitPrice: '0' }), 'unitPrice')).toBe('')
  })
})

describe('reordering', () => {
  const items = [named('木作', 'A'), named('水電', 'B'), named('木作', 'C'), named('水電', 'D')]
  const [a, b, , d] = items

  it('moves a row within its trade, beside another one and to another trade', () => {
    expect(names(shiftRow(items, a.key, 1))).toEqual(['木作:C', '水電:B', '木作:A', '水電:D'])
    expect(shiftRow(items, a.key, -1)).toBe(items)
    expect(names(moveBeside(items, a.key, b.key, 'after'))).toEqual(['水電:B', '水電:A', '木作:C', '水電:D'])
    expect(moveBeside(items, a.key, a.key, 'after')).toBe(items)
    expect(names(moveToTrade(items, a.key, '水電'))).toEqual(['水電:B', '木作:C', '水電:D', '水電:A'])
    expect(names(moveToTrade(items, d.key, '油漆'))).toEqual(['木作:A', '水電:B', '木作:C', '油漆:D'])
    expect(moveToTrade(items, a.key, '木作')).toBe(items)
  })

  it('renames a whole trade', () => {
    expect(names(renameSection([named('', 'A'), named('水電', 'B')], '其他', '拆除'))).toEqual(['拆除:A', '水電:B'])
  })
})
