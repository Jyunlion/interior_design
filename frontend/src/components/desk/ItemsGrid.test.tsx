import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useRef, useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { blankItem, type DraftItem } from '../../lib/items.ts'
import LineItemsEditor, { type LineItemsEditorHandle } from '../LineItemsEditor.tsx'
import { printedText } from '../../test/printed.ts'

const catalog = [{ id: 1, trade: '水電', name: '插座新增', unit: '處', unitPrice: 1500, brandModel: '星光', unitCost: 800, useCount: 5 }]

let shown: DraftItem[] = []
const openDiscount = vi.fn()

function Harness({ initial, allowDeduction = false }: { initial: DraftItem[]; allowDeduction?: boolean }) {
  const [items, setItems] = useState(initial)
  const editor = useRef<LineItemsEditorHandle>(null)
  function change(next: DraftItem[]) {
    shown = next
    setItems(next)
  }
  return (
    <>
      <LineItemsEditor editorRef={editor} items={items} onChange={change} allowDeduction={allowDeduction} onDiscount={allowDeduction ? undefined : openDiscount} />
      <button type="button" onClick={() => editor.current?.revealItem(items[1].key, 'unitCost')}>
        看成本
      </button>
    </>
  )
}

function named(trade: string, name: string, over: Partial<DraftItem> = {}): DraftItem {
  return { ...blankItem(trade), name, unitPrice: '1000', ...over }
}

async function open(initial: DraftItem[], allowDeduction = false) {
  shown = initial
  render(<Harness initial={initial} allowDeduction={allowDeduction} />)
  await screen.findByRole('table', { name: '項目表' })
}

const cell = (position: number, column: string) => screen.getByLabelText<HTMLInputElement>(`第 ${position} 項${column}`)
const names = () => shown.map(({ trade, name }) => `${trade}:${name}`)

function press(key: string, over: object = {}) {
  fireEvent.keyDown(document.activeElement as Element, { key, ...over })
}

function type(text: string) {
  fireEvent.change(document.activeElement as Element, { target: { value: text } })
}

function pasteText(text: string, html = '') {
  fireEvent.paste(document.activeElement as Element, { clipboardData: { getData: (kind: string) => (kind === 'text/html' ? html : text) } })
}

function focus(position: number, column: string) {
  act(() => cell(position, column).focus())
}

function pickFromRow(position: number, action: string) {
  fireEvent.click(screen.getByRole('button', { name: `第 ${position} 項其他動作` }))
  fireEvent.click(screen.getByRole('menuitem', { name: action }))
}

describe('the item table on a wide screen', () => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => undefined, removeEventListener: () => undefined }))
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(catalog), { headers: { 'Content-Type': 'application/json' } }))))
  })

  afterEach(() => vi.unstubAllGlobals())

  it('moves down with Enter, adds a row at the end of the trade and restores a cell with Escape', async () => {
    await open([named('木作', '天花板'), named('木作', '櫃體'), named('水電', '插座')])
    focus(1, '單價')
    press('Enter')
    expect(cell(2, '單價')).toHaveFocus()
    type('2500')
    press('Escape')
    expect(shown[1].unitPrice).toBe('1000')
    press('Enter', { isComposing: true })
    expect(cell(2, '單價')).toHaveFocus()
    press('Enter')
    expect(cell(3, '項目')).toHaveFocus()
    expect(names()).toEqual(['木作:天花板', '木作:櫃體', '木作:', '水電:插座'])
    press('ArrowDown')
    expect(cell(4, '項目')).toHaveFocus()
    press('ArrowUp', { altKey: true })
    expect(cell(4, '項目')).toHaveFocus()
  })

  it('shows prices grouped, takes 萬 and full-width digits, and says what is wrong', async () => {
    await open([named('木作', '天花板', { unitPrice: '3800' }), named('木作', '櫃體', { unitPrice: '' })])
    expect(cell(1, '單價')).toHaveValue('3,800')
    focus(1, '單價')
    expect(cell(1, '單價')).toHaveValue('3800')
    type('４,５００')
    press('Enter')
    expect(shown[0].unitPrice).toBe('4500')
    type('3.5萬')
    press('ArrowUp')
    expect(shown[1].unitPrice).toBe('35000')
    focus(1, '數量')
    type('0')
    expect(cell(1, '數量')).toHaveAttribute('aria-invalid', 'true')
    expect(cell(1, '數量')).toHaveAccessibleDescription(/大於 0/)
  })

  it('fills a row from the library with the keyboard and goes on to the quantity', async () => {
    await open([blankItem('')])
    focus(1, '項目')
    type('插座')
    await screen.findByRole('option', { name: /插座新增/ })
    press('ArrowDown')
    press('Enter', { isComposing: true })
    expect(shown[0].name).toBe('插座')
    press('Enter')
    expect(shown[0]).toMatchObject({ trade: '水電', name: '插座新增', unit: '處', unitPrice: '1500', unitCost: '800' })
    await waitFor(() => expect(cell(1, '數量')).toHaveFocus())
  })

  it('takes back a row added by Enter once it is left without anything typed', async () => {
    await open([named('木作', '天花板'), named('油漆', '批土')])
    focus(1, '單價')
    press('Enter')
    await waitFor(() => expect(cell(2, '項目')).toHaveFocus())
    expect(names()).toEqual(['木作:天花板', '木作:', '油漆:批土'])
    focus(3, '項目')
    await waitFor(() => expect(names()).toEqual(['木作:天花板', '油漆:批土']))
    focus(1, '單價')
    press('Enter')
    await waitFor(() => expect(cell(2, '項目')).toHaveFocus())
    type('櫃體')
    focus(3, '項目')
    await new Promise((resolve) => setTimeout(resolve, 300))
    expect(names()).toEqual(['木作:天花板', '木作:櫃體', '油漆:批土'])
  })

  it('hides cost until asked, and shows it when the page points at a bad cost', async () => {
    await open([named('木作', '天花板', { unitCost: '700' }), named('木作', '櫃體', { unitCost: '7.5' })])
    expect(screen.queryByRole('columnheader', { name: '成本單價' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '看成本' }))
    await waitFor(() => expect(cell(2, '成本單價')).toHaveFocus())
    expect(screen.getByRole('button', { name: '成本與毛利' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(screen.getByRole('row', { name: /天花板|^第 1 項/ })).getByText('30%')).toBeInTheDocument()
    expect(printedText()).not.toMatch(/成本單價|毛利|700|30%/)
  })

  it('adds a pasted block straight away when it is clear, and takes it back', async () => {
    await open([named('木作', '天花板')])
    focus(1, '項目')
    pasteText('項目\t數量\t單位\t單價\n窗簾盒\t20\t尺\t350\n層板\t2\t組\t1,200')
    expect(names()).toEqual(['木作:天花板', '木作:窗簾盒', '木作:層板'])
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(cell(2, '項目')).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: '復原貼上' }))
    expect(names()).toEqual(['木作:天花板'])
  })

  it('asks first when unsure, and keeps what it could not read', async () => {
    await open([blankItem('')])
    focus(1, '項目')
    pasteText('隔間拆除\t約3\t坪\t3000\n廚具拆除\t1\t式\t8000')
    const sheet = within(screen.getByRole('dialog', { name: '確認貼上的表格' }))
    expect(sheet.getAllByRole('combobox', { name: /^第 \d 欄是$/ }).map((field) => (field as HTMLSelectElement).value)).toEqual(['name', 'quantity', 'unit', 'unitPrice'])
    fireEvent.change(sheet.getByLabelText('加到哪個工種'), { target: { value: '拆除' } })
    fireEvent.click(sheet.getByRole('button', { name: '加入 2 項' }))
    expect(shown.map(({ trade, name, quantity }) => [trade, name, quantity])).toEqual([
      ['拆除', '隔間拆除', '約3'],
      ['拆除', '廚具拆除', '1'],
    ])
    expect(cell(1, '數量')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText(/1 格看不懂/)).toBeInTheDocument()
  })

  it('fills a column downwards from the current cell', async () => {
    await open([named('木作', '天花板'), named('木作', '櫃體')])
    focus(1, '單價')
    pasteText('800\n900\n')
    expect(shown.map(({ unitPrice }) => unitPrice)).toEqual(['800', '900'])
    expect(screen.getByText(/已貼上 2 格/)).toBeInTheDocument()
  })

  it('moves, copies and deletes from the row menu, with undo', async () => {
    await open([named('木作', '天花板'), named('木作', '櫃體'), named('水電', '插座')])
    pickFromRow(1, '下移')
    expect(names()).toEqual(['木作:櫃體', '木作:天花板', '水電:插座'])
    pickFromRow(1, '複製一項')
    expect(names()).toEqual(['木作:櫃體', '木作:櫃體', '木作:天花板', '水電:插座'])
    pickFromRow(1, '換工種')
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '水電' }))
    expect(names()).toEqual(['木作:櫃體', '木作:天花板', '水電:插座', '水電:櫃體'])
    pickFromRow(2, '刪除')
    expect(names()).toEqual(['木作:櫃體', '水電:插座', '水電:櫃體'])
    fireEvent.click(screen.getByRole('button', { name: '復原「天花板」' }))
    expect(names()).toEqual(['木作:櫃體', '木作:天花板', '水電:插座', '水電:櫃體'])
  })

  it('never gives pasted rows the space of the row above', async () => {
    await open([named('木作', '天花板', { space: '主浴' })])
    fireEvent.click(screen.getByRole('button', { name: '在木作加一列' }))
    expect(cell(2, '空間')).toHaveValue('主浴')
    act(() => cell(2, '項目').focus())
    pasteText('項目\t數量\t單位\t單價\n窗簾盒\t20\t尺\t350\n層板\t2\t組\t1,200')
    expect(shown.map(({ name, space }) => [name, space ?? ''])).toEqual([
      ['天花板', '主浴'],
      ['窗簾盒', ''],
      ['層板', ''],
    ])
  })

  it('keeps the notice of a paste up to date and drops it once nothing is wrong', async () => {
    openDiscount.mockClear()
    await open([named('木作', '天花板')])
    focus(1, '項目')
    pasteText('項目\t數量\t單位\t單價\n窗簾盒\t約20\t尺\t350\n舊櫃折抵\t1\t式\t-5,000')
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '加入 2 項' }))
    const notice = () => screen.queryByText(/^已貼上 2 項/)
    expect(notice()).toHaveTextContent('已貼上 2 項，1 格看不懂、1 格不收負數')
    expect(cell(3, '單價')).toHaveAccessibleDescription(/單價不收負數 折抵請填優惠折讓/)
    focus(2, '數量')
    type('20')
    expect(notice()).toHaveTextContent(/^已貼上 2 項，1 格不收負數$/)
    fireEvent.click(within(notice()?.parentElement as HTMLElement).getByRole('button', { name: '折抵請填優惠折讓 ›' }))
    expect(openDiscount).toHaveBeenCalledTimes(1)
    fireEvent.click(within(cell(3, '項目').closest('tr') as HTMLElement).getByRole('button', { name: '折抵請填優惠折讓 ›' }))
    expect(openDiscount).toHaveBeenCalledTimes(2)
    pickFromRow(3, '刪除')
    expect(notice()).toBeNull()
  })

  it('goes through the rows with Tab, starts a new row at the end and lets go after Escape', async () => {
    await open([named('木作', '天花板'), named('水電', '插座')])
    focus(1, '單價')
    press('Tab')
    expect(cell(2, '項目')).toHaveFocus()
    press('Tab', { shiftKey: true })
    expect(cell(1, '單價')).toHaveFocus()
    focus(2, '單價')
    press('Tab')
    expect(cell(3, '項目')).toHaveFocus()
    expect(names()).toEqual(['木作:天花板', '水電:插座', '水電:'])
    focus(1, '數量')
    press('Escape')
    press('Tab')
    expect(screen.getByRole('button', { name: '＋ 加工種' })).toHaveFocus()
    focus(2, '數量')
    press('Escape')
    press('Shift', { shiftKey: true })
    press('Tab', { shiftKey: true })
    expect(screen.getByRole('button', { name: '水電，改工種' })).toHaveFocus()
    focus(1, '數量')
    type('9')
    press('Escape')
    press('Tab')
    expect(cell(1, '單位')).toHaveFocus()
  })

  it('takes back edits, removals, moves and pastes with Ctrl+Z, and does them again', async () => {
    await open([named('木作', '天花板'), named('木作', '櫃體')])
    focus(1, '單價')
    type('2')
    type('2500')
    press('Enter')
    press('ArrowUp', { altKey: true })
    expect(names()).toEqual(['木作:櫃體', '木作:天花板'])
    pickFromRow(1, '刪除')
    focus(1, '項目')
    pasteText('項目\t數量\t單位\t單價\n窗簾盒\t20\t尺\t350')
    expect(names()).toEqual(['木作:天花板', '木作:窗簾盒'])
    press('z', { ctrlKey: true })
    expect(names()).toEqual(['木作:天花板'])
    expect(screen.queryByText(/^已貼上/)).toBeNull()
    press('z', { ctrlKey: true })
    expect(names()).toEqual(['木作:櫃體', '木作:天花板'])
    expect(screen.queryByRole('button', { name: '復原「櫃體」' })).toBeNull()
    press('z', { ctrlKey: true })
    expect(names()).toEqual(['木作:天花板', '木作:櫃體'])
    expect(shown[0].unitPrice).toBe('2500')
    press('z', { metaKey: true })
    expect(shown[0].unitPrice).toBe('1000')
    expect(cell(1, '單價')).toHaveFocus()
    press('z', { ctrlKey: true })
    expect(shown[0].unitPrice).toBe('1000')
    press('Z', { ctrlKey: true, shiftKey: true })
    expect(shown[0].unitPrice).toBe('2500')
    press('y', { ctrlKey: true })
    expect(names()).toEqual(['木作:櫃體', '木作:天花板'])
  })

  it('computes a sum in the quantity and price cells when leaving them', async () => {
    await open([named('木作', '天花板')])
    focus(1, '數量')
    type('=3.6*2.7')
    press('Tab')
    expect(shown[0].quantity).toBe('9.72')
    focus(1, '單價')
    type('=1200*3+500')
    expect(cell(1, '單價')).not.toHaveAttribute('aria-invalid')
    press('Enter')
    expect(shown[0].unitPrice).toBe('4100')
    focus(1, '單價')
    type('=1200*')
    press('Enter')
    expect(shown[0].unitPrice).toBe('=1200*')
    expect(cell(1, '單價')).toHaveAccessibleDescription(/算式看不懂/)
  })

  it('says why a row does not move past its trade and offers to move the whole trade', async () => {
    await open([named('木作', '天花板'), named('水電', '插座'), named('水電', '開關')])
    focus(2, '項目')
    press('ArrowUp', { altKey: true })
    expect(names()).toEqual(['木作:天花板', '水電:插座', '水電:開關'])
    expect(screen.getByText('已是水電第一項')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '移動整個工種' }))
    expect(screen.getByRole('dialog', { name: '工種順序' })).toBeInTheDocument()
  })

  it('turns a negative price into a deduction on change orders', async () => {
    await open([named('木作', '天花板')], true)
    focus(1, '單價')
    type('-5000')
    press('Enter')
    expect(shown[0]).toMatchObject({ deduction: true, unitPrice: '5000', quantity: '1' })
    expect(cell(1, '單價')).not.toHaveAttribute('aria-invalid')
  })

  it('names a new trade and starts its first row', async () => {
    await open([blankItem('')])
    fireEvent.click(screen.getByRole('button', { name: '其他，改工種' }))
    fireEvent.change(screen.getByLabelText('其他工種'), { target: { value: '拆除' } })
    fireEvent.click(screen.getByRole('button', { name: '使用' }))
    expect(names()).toEqual(['拆除:'])
  })

  it('writes a deduction as a minus quantity on change orders', async () => {
    await open([named('木作', '天花板')], true)
    focus(1, '數量')
    type('-2')
    expect(shown[0]).toMatchObject({ deduction: true, quantity: '2' })
    expect(cell(1, '數量')).toHaveValue('-2')
    expect(screen.getByText('減項')).toBeInTheDocument()
  })
})
