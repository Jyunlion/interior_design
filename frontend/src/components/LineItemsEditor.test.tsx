import { fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { blankItem, type DraftItem } from '../lib/items.ts'
import { useRef } from 'react'
import LineItemsEditor, { type LineItemsEditorHandle } from './LineItemsEditor.tsx'
import { printedText } from '../test/printed.ts'

function Harness({ initial = [blankItem('木作')] }: { initial?: DraftItem[] }) {
  const [items, setItems] = useState<DraftItem[]>(initial)
  return <LineItemsEditor items={items} onChange={setItems} allowDeduction />
}

function openAddSheet() {
  fireEvent.click(screen.getByRole('button', { name: '＋ 加項目' }))
  return within(screen.getByRole('dialog', { name: '加項目' }))
}

function addBlankItem() {
  fireEvent.click(openAddSheet().getByRole('button', { name: '空白項目' }))
}

function pickFromListMenu(action: string) {
  fireEvent.click(screen.getByRole('button', { name: '項目清單的其他動作' }))
  fireEvent.click(screen.getByRole('menuitem', { name: action }))
}

function pickedTrade() {
  return within(screen.getByRole('group', { name: '換工種' })).getByRole('button', { pressed: true })
}

describe('LineItemsEditor', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView')
  })

  it('puts name, quantity, unit and price first and fills the unit from a quick pick', async () => {
    const catalog = [
      { id: 1, trade: '燈具', name: '崁燈', unit: '盞', unitPrice: 800, brandModel: '', unitCost: 0, useCount: 5 },
      { id: 2, trade: '木作', name: '天花板', unit: '坪', unitPrice: 3800, brandModel: '', unitCost: 0, useCount: 9 },
    ]
    const fetchMock = vi.fn((_input: RequestInfo | URL) => Promise.resolve(new Response(JSON.stringify(catalog), { headers: { 'Content-Type': 'application/json' } })))
    vi.stubGlobal('fetch', fetchMock)
    render(<Harness />)
    const labels = Array.from(document.querySelectorAll('.item-row__form .field > span, .item-row__form .field > label')).map((label) => label.textContent)
    expect(labels.slice(0, 4)).toEqual(['項目名稱', '數量', '單位', '單價（元）'])

    const picks = within(screen.getByRole('group', { name: '常用單位' }))
    expect(picks.getByRole('button', { name: '式' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(picks.getByRole('button', { name: '坪' }))
    expect(screen.getByLabelText('單位')).toHaveValue('坪')
    expect(picks.getByRole('button', { name: '坪' })).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(await picks.findByRole('button', { name: '盞' }))
    expect(screen.getByLabelText('單位')).toHaveValue('盞')
    expect(picks.getAllByRole('button', { name: '坪' })).toHaveLength(1)
    expect(String(fetchMock.mock.calls[0][0])).toContain('/api/catalog?q=')

    fireEvent.change(screen.getByLabelText('單位'), { target: { value: '樘' } })
    expect(screen.getByLabelText('單位')).toHaveValue('樘')
  })

  it('scrolls an item it opens so its done button clears the bottom bar', () => {
    const scrolled: string[] = []
    HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) {
      scrolled.push(this.tagName === 'LI' ? 'row' : (this.textContent ?? ''))
    }
    const named = { ...blankItem('油漆'), name: '全室乳膠漆' }
    render(<Harness initial={[named]} />)
    expect(scrolled).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: /全室乳膠漆/ }))
    expect(scrolled).toEqual(['row', '完成這一項'])
    fireEvent.click(screen.getByRole('button', { name: '完成這一項' }))
    addBlankItem()
    expect(scrolled).toEqual(['row', '完成這一項', 'row', '完成這一項'])
  })

  it('opens an unnamed item, updates the total while typing and supports deductions', () => {
    render(<Harness />)
    fireEvent.change(screen.getByLabelText('數量'), { target: { value: '2.5' } })
    fireEvent.change(screen.getByLabelText('單價（元）'), { target: { value: '3333' } })
    expect(screen.getByText('合計').textContent).toContain('NT$ 8,333')

    const deduction = screen.getByRole('button', { name: '減項' })
    expect(deduction).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(deduction)
    expect(deduction).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('合計').textContent).toContain('-NT$ 8,333')
    fireEvent.click(deduction)
    expect(screen.getByText('合計').textContent).not.toContain('-NT$')
  })

  it('adds a blank item that keeps the previous trade and opens only that item', () => {
    render(<Harness initial={[{ ...blankItem('木作'), name: '天花板' }]} />)
    addBlankItem()
    expect(pickedTrade()).toHaveTextContent('木作')
    expect(document.querySelectorAll('.item-row__summary[aria-expanded="false"]')).toHaveLength(1)
  })

  it('opens the untouched blank row instead of adding another and focuses its name', () => {
    const tiles = { ...blankItem('泥作'), name: '浴室壁磚' }
    const blank = { ...blankItem('泥作'), quantity: '3', unit: '坪' }
    render(<Harness initial={[blank, tiles]} />)
    expect(screen.getByRole('button', { name: /第 1 項（未命名）/ })).toHaveAttribute('aria-expanded', 'true')
    fireEvent.click(screen.getByRole('button', { name: '完成這一項' }))
    addBlankItem()
    expect(document.querySelectorAll('.item-row')).toHaveLength(2)
    expect(screen.getByRole('button', { name: /第 1 項（未命名）/ })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByLabelText('項目名稱')).toHaveFocus()

    fireEvent.change(screen.getByLabelText('單價（元）'), { target: { value: '900' } })
    fireEvent.click(screen.getByRole('button', { name: '完成這一項' }))
    addBlankItem()
    expect(document.querySelectorAll('.item-row')).toHaveLength(3)
    expect(screen.getByRole('button', { name: /第 3 項（未命名）/ })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByLabelText('項目名稱')).toHaveFocus()
  })

  it('keeps rows closed after a restore and labels how to open and close a row', () => {
    const blank = blankItem('木作')
    const named = { ...blankItem('木作'), name: '天花板' }
    render(<LineItemsEditor items={[blank, named]} onChange={() => undefined} restored />)
    expect(document.querySelectorAll('.item-row__summary[aria-expanded="true"]')).toHaveLength(0)
    const row = screen.getByRole('button', { name: /天花板/ })
    expect(row).toHaveAccessibleName(expect.stringContaining('點開編輯'))
    expect(within(row).queryByText('收起')).toBeNull()
    fireEvent.click(row)
    expect(row).toHaveAttribute('aria-expanded', 'true')
    expect(within(row).getByText(/收起/)).toBeInTheDocument()
    expect(row).not.toHaveAccessibleName(expect.stringContaining('點開編輯'))
  })

  it('says the trade is inherited until another one is picked', () => {
    const cabinet = { ...blankItem('系統櫃'), name: '衣櫃' }
    const tiles = { ...blankItem('泥作'), name: '浴室壁磚' }
    render(<Harness initial={[tiles, cabinet]} />)
    addBlankItem()
    expect(screen.getByText('沿用上一項')).toBeInTheDocument()
    expect(pickedTrade()).toHaveTextContent('系統櫃')
    expect(screen.queryByLabelText('工種')).not.toBeInTheDocument()
    expect(screen.getByLabelText('項目名稱')).toHaveFocus()
    const picks = within(screen.getByRole('group', { name: '換工種' }))
    expect(picks.getAllByRole('button').map((button) => button.textContent)).toEqual(['泥作', '系統櫃', '其他'])

    fireEvent.click(picks.getByRole('button', { name: '泥作' }))
    expect(pickedTrade()).toHaveTextContent('泥作')
    expect(screen.queryByText('沿用上一項')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '完成這一項' }))
    fireEvent.click(screen.getByRole('button', { name: /衣櫃/ }))
    expect(screen.queryByText('沿用上一項')).not.toBeInTheDocument()
  })

  it('keeps an item in place while its trade is changed and moves it once closed', () => {
    const cabinet = { ...blankItem('系統櫃'), name: '衣櫃' }
    const tiles = { ...blankItem('泥作'), name: '浴室壁磚' }
    const floor = { ...blankItem('泥作'), name: '地磚' }
    render(<Harness initial={[tiles, floor, cabinet]} />)
    fireEvent.click(screen.getByRole('button', { name: /浴室壁磚/ }))
    fireEvent.click(within(screen.getByRole('group', { name: '換工種' })).getByRole('button', { name: '系統櫃' }))
    expect(within(screen.getByRole('region', { name: '泥作' })).getByText('改到 系統櫃')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '完成這一項' }))
    expect(within(screen.getByRole('region', { name: '泥作' })).queryByText('浴室壁磚')).toBeNull()
    expect(within(screen.getByRole('region', { name: '系統櫃' })).getByText('浴室壁磚')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('已移到系統櫃')
  })

  it('takes a trade typed by hand behind 其他', () => {
    render(<Harness initial={[{ ...blankItem('泥作'), name: '浴室壁磚' }]} />)
    fireEvent.click(screen.getByRole('button', { name: /浴室壁磚/ }))
    fireEvent.click(within(screen.getByRole('group', { name: '換工種' })).getByRole('button', { name: '其他' }))
    const typed = screen.getByLabelText('工種')
    expect(typed).toHaveValue('泥作')
    expect(typed).toHaveFocus()
    fireEvent.change(typed, { target: { value: '防水' } })
    fireEvent.click(screen.getByRole('button', { name: '完成這一項' }))
    expect(screen.getByRole('region', { name: '防水' })).toHaveTextContent('浴室壁磚')
  })

  it('hides the trade quick changes until some item has a trade', () => {
    render(<Harness initial={[{ ...blankItem(''), name: '天花板' }]} />)
    fireEvent.click(screen.getByRole('button', { name: /天花板/ }))
    expect(screen.queryByRole('group', { name: '換工種' })).not.toBeInTheDocument()
    expect(screen.getByLabelText('工種')).toHaveValue('')
  })

  it('folds spec, note and cost behind 更多 until asked for', () => {
    render(<Harness />)
    const more = screen.getByRole('button', { name: /更多（規格、備註、成本）/ })
    expect(more).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByLabelText('品牌／型號／規格')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('備註')).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/^成本單價（元）/)).not.toBeInTheDocument()

    fireEvent.click(more)
    expect(more).toHaveAttribute('aria-expanded', 'true')
    expect(more).toHaveAttribute('aria-controls', document.querySelector('.item-row__extras')?.id)
    fireEvent.change(screen.getByLabelText('品牌／型號／規格'), { target: { value: 'Panasonic F-1' } })
    fireEvent.change(screen.getByLabelText(/^成本單價（元）/), { target: { value: '1200' } })

    fireEvent.click(more)
    expect(more).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByLabelText('品牌／型號／規格')).not.toBeInTheDocument()
    expect(more).toHaveTextContent('規格：Panasonic F-1・成本 NT$ 1,200')
  })

  it('sums up what is behind 更多 and shows the margin once a cost is known', () => {
    const cabinet = { ...blankItem('木作'), name: '系統櫃', note: '含五金', quantity: '2', unitPrice: '1000', unitCost: '700' }
    render(<Harness initial={[cabinet]} />)
    fireEvent.click(screen.getByRole('button', { name: /系統櫃/ }))
    const more = screen.getByRole('button', { name: /更多（規格、備註、成本）/ })
    expect(more).toHaveAttribute('aria-expanded', 'false')
    expect(more).toHaveTextContent('備註：含五金・成本 NT$ 700')
    const margin = () => document.querySelector('.item-row__margin')?.textContent
    expect(margin()).toBe('這項毛利（30%） NT$ 600')

    fireEvent.click(more)
    fireEvent.change(screen.getByLabelText(/^成本單價（元）/), { target: { value: '' } })
    expect(margin()).toBeUndefined()
  })

  it('goes through the items with 下一項 and offers to add one after the last', () => {
    const named = (trade: string, name: string): DraftItem => ({ ...blankItem(trade), name, unitPrice: '1000' })
    render(<Harness initial={[named('拆除', '拆地磚'), named('木作', '天花板')]} />)
    fireEvent.click(screen.getByRole('button', { name: /拆地磚/ }))
    expect(screen.queryByRole('button', { name: '＋ 加項目' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '下一項' }))
    expect(screen.getByRole('button', { name: /拆地磚/ })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByRole('button', { name: /天花板/ })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.queryByRole('button', { name: '下一項' })).toBeNull()
    openAddSheet()
  })

  it('lands 下一項 on the first field that is still empty, without marking it wrong', () => {
    const named = (name: string, filled: Partial<DraftItem>): DraftItem => ({ ...blankItem('木作'), name, unitPrice: '1000', ...filled })
    render(<Harness initial={[named('天花板', {}), named('衣櫃', { unitPrice: '' }), named('層板', { quantity: '', unitPrice: '' }), named('踢腳板', {})]} />)
    fireEvent.click(screen.getByRole('button', { name: /天花板/ }))
    const next = () => fireEvent.click(screen.getByRole('button', { name: '下一項' }))
    next()
    expect(screen.getByLabelText('單價（元）')).toHaveFocus()
    expect(document.querySelector('[aria-invalid]')).toBeNull()
    next()
    expect(screen.getByLabelText('數量')).toHaveFocus()
    expect(document.querySelector('[aria-invalid]')).toBeNull()
    next()
    expect(screen.getByRole('button', { name: /踢腳板/ })).toHaveFocus()
  })

  it('keeps cost and margin off the printed list', () => {
    render(<Harness initial={[{ ...blankItem('木作'), name: '天花板', unitPrice: '1000', unitCost: '712', brandModel: '矽酸鈣板' }]} />)
    fireEvent.click(screen.getByRole('button', { name: /天花板/ }))
    expect(screen.getByRole('button', { name: /^更多/ })).toHaveTextContent('成本 NT$ 712')
    expect(printedText()).toContain('規格：矽酸鈣板')
    expect(printedText()).not.toMatch(/成本|毛利|712/)
    fireEvent.click(screen.getByRole('button', { name: /^更多/ }))
    expect(printedText()).not.toMatch(/成本|毛利|712/)
  })

  describe('a long quote', () => {
    const trades = ['拆除', '水電', '木作']
    const long = Array.from({ length: 12 }, (_, index): DraftItem => ({ ...blankItem(trades[index % 3]), name: `項目${index + 1}`, unitPrice: '1000', space: index === 4 ? '主浴' : '' }))
    const shown = () => Array.from(document.querySelectorAll('.item-row__name')).map((name) => name.textContent)

    it('opens one trade at a time, each with its count and subtotal', () => {
      render(<Harness initial={long} />)
      expect(shown()).toEqual([])
      const demolition = screen.getByRole('button', { name: /^拆除/ })
      expect(demolition).toHaveTextContent('4 項')
      expect(demolition).toHaveTextContent('NT$ 4,000')
      fireEvent.click(demolition)
      expect(shown()).toEqual(['項目1', '項目4', '項目7', '項目10'])
      fireEvent.click(screen.getByRole('button', { name: /^木作/ }))
      expect(shown()).toEqual(['項目3', '項目6', '項目9', '項目12'])
      fireEvent.click(screen.getByRole('button', { name: /^木作/ }))
      expect(shown()).toEqual([])

      pickFromListMenu('全部展開')
      expect(shown()).toHaveLength(12)
      pickFromListMenu('一次只展開一個工種')
      expect(shown()).toEqual([])
    })

    it('says on a folded trade what still needs attention', () => {
      const items = long.map((item, index) => (index === 0 ? { ...item, unitPrice: '' } : index === 1 ? { ...item, quantity: '' } : item))
      render(<LineItemsEditor items={items} onChange={() => undefined} needsCheck={(item) => item.trade === '木作'} />)
      expect(screen.getByRole('button', { name: /^拆除/ })).toHaveTextContent('1 項未定價')
      expect(screen.getByRole('button', { name: /^水電/ })).toHaveTextContent('1 項未填數量')
      expect(screen.getByRole('button', { name: /^木作/ })).toHaveTextContent('4 項請檢查數量')
    })

    it('finds items by name, trade or room, and offers to add what is not there', () => {
      render(<Harness initial={long} />)
      const search = screen.getByRole('searchbox', { name: '找項目' })
      fireEvent.change(search, { target: { value: '主浴' } })
      expect(shown()).toEqual(['項目5'])
      expect(screen.getByRole('button', { name: /^水電/ })).toHaveTextContent('找到 1 項')
      fireEvent.change(search, { target: { value: '木作' } })
      expect(shown()).toHaveLength(4)
      fireEvent.change(search, { target: { value: '冷氣' } })
      expect(screen.getByText('報價裡沒有「冷氣」')).toBeInTheDocument()
      const sheet = openAddSheet()
      expect(sheet.getByRole('searchbox', { name: '搜尋項目庫' })).toHaveValue('冷氣')
    })

    it('shows an added blank item in the trade that was open', () => {
      render(<Harness initial={long} />)
      fireEvent.click(screen.getByRole('button', { name: /^水電/ }))
      addBlankItem()
      expect(within(screen.getByRole('region', { name: '水電' })).getByLabelText('項目名稱')).toHaveFocus()
      expect(document.querySelectorAll('.trade-group__toggle[aria-expanded="true"]')).toHaveLength(1)
    })
  })

  it('shows the usual price of a line lowered for this client', () => {
    render(<Harness initial={[{ ...blankItem('木作'), name: '衣櫃', unitPrice: '4500', usual: { price: 5000, of: '衣櫃|式|' } }]} />)
    fireEvent.click(screen.getByRole('button', { name: /衣櫃.*（平常 5,000）/ }))
    expect(screen.getByText('只降給這位客人，平常 NT$ 5,000，項目庫不變。')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('單價（元）'), { target: { value: '5000' } })
    expect(screen.queryByText(/只降給這位客人/)).toBeNull()
  })

  it('keeps named items collapsed until tapped and can duplicate one', () => {
    const named = { ...blankItem('油漆'), name: '全室乳膠漆', quantity: '32', unit: '坪', unitPrice: '2200' }
    render(<Harness initial={[named]} />)
    expect(screen.queryByLabelText('數量')).not.toBeInTheDocument()
    expect(screen.getByText('32 坪 × NT$ 2,200')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /全室乳膠漆/ }))
    fireEvent.click(screen.getByRole('button', { name: '第 1 項其他動作' }))
    fireEvent.click(screen.getByRole('menuitem', { name: '複製一項' }))
    expect(screen.getAllByText('32 坪 × NT$ 2,200')).toHaveLength(2)
    expect(screen.getByText('合計').textContent).toContain('NT$ 140,800')
  })

  it('lists items by trade the way the client sees them and lets the designer reorder the trades', () => {
    const named = (trade: string, name: string): DraftItem => ({ ...blankItem(trade), name, unitPrice: '1000' })
    render(<Harness initial={[named('木作', '天花板'), named('拆除', '拆地磚'), named('木作', '電視櫃')]} />)
    const sections = () => Array.from(document.querySelectorAll('.trade-group__name')).map((name) => name.textContent)
    const names = () => Array.from(document.querySelectorAll('.item-row__name')).map((name) => name.textContent)
    expect(sections()).toEqual(['木作', '拆除'])
    expect(names()).toEqual(['天花板', '電視櫃', '拆地磚'])

    pickFromListMenu('工種順序')
    const sheet = within(screen.getByRole('dialog', { name: '工種順序' }))
    expect(sheet.getByRole('button', { name: '木作上移' })).toBeDisabled()
    fireEvent.click(sheet.getByRole('button', { name: '依施工順序排' }))
    expect(sections()).toEqual(['拆除', '木作'])
    fireEvent.click(sheet.getByRole('button', { name: '木作上移' }))
    expect(sections()).toEqual(['木作', '拆除'])
    fireEvent.click(sheet.getByRole('button', { name: '關閉' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('adds several catalog items before closing the picker, dropping the untouched blank row', async () => {
    const catalog = [
      { id: 1, trade: '木作', name: '天花板', unit: '坪', unitPrice: 3800, brandModel: '', unitCost: 0, useCount: 3 },
      { id: 2, trade: '油漆', name: '乳膠漆', unit: '坪', unitPrice: 1200, brandModel: '', unitCost: 0, useCount: 2 },
    ]
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(JSON.stringify(catalog), { headers: { 'Content-Type': 'application/json' } }))),
    )
    render(<Harness />)
    expect(screen.getByText(/未命名/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '完成這一項' }))
    const sheet = openAddSheet()
    fireEvent.click(await sheet.findByRole('button', { name: /^天花板/ }))
    fireEvent.click(sheet.getByRole('button', { name: /^乳膠漆/ }))
    fireEvent.click(sheet.getByRole('button', { name: /^天花板/ }))
    expect(sheet.getByText('已加入 ×2')).toBeInTheDocument()
    fireEvent.change(sheet.getByLabelText('天花板的數量'), { target: { value: '10' } })
    fireEvent.click(sheet.getByRole('button', { name: '復原：不加「乳膠漆」' }))
    fireEvent.click(sheet.getByRole('button', { name: /^乳膠漆/ }))
    fireEvent.click(sheet.getByRole('button', { name: '完成（3）' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByLabelText('數量')).toHaveAttribute('placeholder', '未填')
    expect(screen.getAllByText('未填數量')).toHaveLength(1)
    expect(within(screen.getByRole('region', { name: '油漆' })).getByText('乳膠漆')).toBeInTheDocument()
    expect(screen.queryByText(/未命名/)).not.toBeInTheDocument()
    expect(screen.getByText('合計').textContent).toContain('NT$ 38,000')
  })

  it('suggests library items while typing a name and fills the row from the picked one', async () => {
    const catalog = [
      { id: 1, trade: '弱電', name: '插座新增', unit: '處', unitPrice: 900, brandModel: '', unitCost: 0, useCount: 9 },
      { id: 2, trade: '水電', name: '插座開關新增', unit: '處', unitPrice: 1500, brandModel: 'Panasonic 星光', unitCost: 800, useCount: 3 },
      { id: 3, trade: '木作', name: '天花板', unit: '坪', unitPrice: 3800, brandModel: '', unitCost: 0, useCount: 5 },
    ]
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(catalog), { headers: { 'Content-Type': 'application/json' } }))))
    render(<Harness initial={[blankItem('水電')]} />)
    await screen.findByRole('button', { name: '處' })
    const name = screen.getByRole('combobox', { name: '項目名稱' })
    fireEvent.focus(name)
    fireEvent.change(name, { target: { value: '插座' } })
    const options = within(await screen.findByRole('listbox', { name: '項目庫建議' })).getAllByRole('option')
    expect(options.map((option) => option.textContent)).toEqual([expect.stringContaining('插座開關新增'), expect.stringContaining('插座新增')])
    expect(name).toHaveAttribute('aria-expanded', 'true')
    fireEvent.change(name, { target: { value: '插' } })
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    fireEvent.change(name, { target: { value: '插座' } })

    fireEvent.click(screen.getByRole('option', { name: /插座開關新增/ }))
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(name).toHaveValue('插座開關新增')
    expect(screen.getByLabelText('單位')).toHaveValue('處')
    expect(screen.getByLabelText('單價（元）')).toHaveValue('1500')
    expect(screen.getByRole('button', { name: /更多（規格、備註、成本）/ })).toHaveTextContent('規格：Panasonic 星光・成本 NT$ 800')
    expect(screen.getByText('合計').textContent).toContain('NT$ 1,500')
  })

  it('also suggests library items found by searching beyond the preloaded list', async () => {
    const preloaded = [{ id: 1, trade: '木作', name: '天花板', unit: '坪', unitPrice: 3800, brandModel: '', unitCost: 0, useCount: 5 }]
    const searched = [{ id: 9, trade: '水電', name: '插座開關新增', unit: '處', unitPrice: 1500, brandModel: '', unitCost: 0, useCount: 0 }]
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const found = String(input).endsWith('q=') ? preloaded : searched
      return Promise.resolve(new Response(JSON.stringify(found), { headers: { 'Content-Type': 'application/json' } }))
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<Harness />)
    await screen.findByRole('button', { name: '坪' })
    const name = screen.getByRole('combobox', { name: '項目名稱' })
    fireEvent.focus(name)
    fireEvent.change(name, { target: { value: '插座開關' } })
    expect(await screen.findByRole('option', { name: /插座開關新增/ })).toBeInTheDocument()
    expect(fetchMock.mock.calls.map(([input]) => String(input))).toContain(`/api/catalog?q=${encodeURIComponent('插座開關')}`)
  })

  it('picks a suggestion with the keyboard, closes on Escape and keeps a typed quantity', async () => {
    const catalog = [
      { id: 1, trade: '木作', name: '天花板', unit: '坪', unitPrice: 3800, brandModel: '', unitCost: 0, useCount: 5 },
      { id: 2, trade: '木作', name: '天花板間照', unit: '尺', unitPrice: 450, brandModel: '', unitCost: 0, useCount: 2 },
    ]
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(catalog), { headers: { 'Content-Type': 'application/json' } }))))
    render(<Harness />)
    await screen.findByRole('button', { name: '尺' })
    fireEvent.change(screen.getByLabelText('數量'), { target: { value: '12' } })
    const name = screen.getByRole('combobox', { name: '項目名稱' })
    fireEvent.focus(name)
    fireEvent.change(name, { target: { value: '天花' } })
    await screen.findByRole('listbox')
    fireEvent.keyDown(name, { key: 'Escape' })
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    fireEvent.change(name, { target: { value: '天花板' } })
    fireEvent.keyDown(name, { key: 'ArrowDown' })
    fireEvent.keyDown(name, { key: 'ArrowDown' })
    expect(name).toHaveAttribute('aria-activedescendant', expect.stringMatching(/-1$/))
    expect(screen.getAllByRole('option')[1]).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(name, { key: 'Enter' })
    expect(name).toHaveValue('天花板間照')
    expect(screen.getByLabelText('單位')).toHaveValue('尺')
    expect(screen.getByLabelText('數量')).toHaveValue('12')
    expect(screen.getByText('合計').textContent).toContain('NT$ 5,400')
    fireEvent.blur(name)
    fireEvent.change(name, { target: { value: '天花板' } })
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('does not suggest for a reopened named item until the name changes and keeps its trade when the library has none', async () => {
    const catalog = [{ id: 1, trade: '', name: '天花板維修', unit: '處', unitPrice: 2000, brandModel: '', unitCost: 0, useCount: 1 }]
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(catalog), { headers: { 'Content-Type': 'application/json' } }))))
    render(<Harness initial={[{ ...blankItem('木作'), name: '天花板' }]} />)
    fireEvent.click(screen.getByRole('button', { name: /天花板/ }))
    await screen.findByRole('button', { name: '處' })
    const name = screen.getByRole('combobox', { name: '項目名稱' })
    fireEvent.focus(name)
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    fireEvent.change(name, { target: { value: '天花板維' } })
    fireEvent.click(await screen.findByRole('option', { name: /天花板維修/ }))
    expect(pickedTrade()).toHaveTextContent('木作')
    expect(name).toHaveValue('天花板維修')
  })

  it('adds a whole bundle, dropping the untouched blank row and noting refreshed prices', async () => {
    const bundle = {
      id: 7,
      name: '浴室翻新',
      total: 21500,
      updatedAt: '2026-12-11T00:00:00Z',
      items: [
        { trade: '拆除', name: '浴室拆除', unit: '式', quantityMilli: 1000, unitPrice: 18000, brandModel: '', note: '' },
        { trade: '泥作', name: '壁磚', unit: '坪', quantityMilli: 2000, unitPrice: 1750, brandModel: '', note: '' },
      ],
    }
    const expanded = { items: [bundle.items[0], { ...bundle.items[1], unitPrice: 2000, unitCost: 1500 }], refreshed: 1 }
    const fetchMock = vi.fn((input: RequestInfo | URL) =>
      Promise.resolve(
        new Response(JSON.stringify(String(input).endsWith('/items') ? expanded : [bundle]), { headers: { 'Content-Type': 'application/json' } }),
      ),
    )
    vi.stubGlobal('fetch', fetchMock)
    render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: '完成這一項' }))
    fireEvent.click(await openAddSheet().findByRole('button', { name: '套組' }))
    fireEvent.click(await screen.findByRole('button', { name: /浴室翻新/ }))
    expect(await screen.findByText('已加入「浴室翻新」2 項，其中 1 項單價已更新為項目庫最新價。')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '完成（2）' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByText(/未命名/)).not.toBeInTheDocument()
    expect(screen.getByText('合計').textContent).toContain('NT$ 22,000')
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toContain('/api/quote-bundles/7/items')
  })

  it('saves the chosen items as a bundle without deductions', async () => {
    const named = (trade: string, name: string, deduction = false): DraftItem => ({ ...blankItem(trade), name, unitPrice: '1000', quantity: '2', deduction })
    const fetchMock = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body))
      return Promise.resolve(
        new Response(JSON.stringify({ ...body, id: 3, total: 2000, updatedAt: '2026-12-11T00:00:00Z' }), { status: 201, headers: { 'Content-Type': 'application/json' } }),
      )
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<Harness initial={[named('拆除', '拆地磚'), named('木作', '天花板'), named('木作', '退掉的櫃子', true)]} />)
    pickFromListMenu('存成套組')
    const sheet = within(screen.getByRole('dialog'))
    expect(sheet.queryByText(/退掉的櫃子/)).not.toBeInTheDocument()
    expect(sheet.getByText(/減項和沒有名稱的項目不會存（1 項）/)).toBeInTheDocument()
    expect(sheet.getByRole('checkbox', { name: /拆地磚/ })).not.toBeChecked()
    fireEvent.click(sheet.getByRole('button', { name: '拆除' }))
    fireEvent.change(sheet.getByLabelText('套組名稱'), { target: { value: ' 地坪 ' } })
    fireEvent.click(sheet.getByRole('button', { name: '存成套組（1 項）' }))
    expect(await screen.findByText('已存成套組「地坪」（1 項），可在項目庫頁管理。')).toBeInTheDocument()
    const [url, init] = fetchMock.mock.calls[0]
    expect(String(url)).toContain('/api/quote-bundles')
    expect(JSON.parse(String(init?.body))).toEqual({
      name: '地坪',
      items: [{ trade: '拆除', name: '拆地磚', unit: '式', quantityMilli: 2000, unitPrice: 1000, brandModel: '', note: '' }],
    })
  })

  it('starts the bundle sheet with nothing checked and selects by trade or all', () => {
    const named = (trade: string, name: string): DraftItem => ({ ...blankItem(trade), name, unitPrice: '1000' })
    render(<Harness initial={[named('拆除', '拆地磚'), named('木作', '天花板'), named('木作', '電視櫃')]} />)
    pickFromListMenu('存成套組')
    const sheet = within(screen.getByRole('dialog'))
    expect(sheet.getAllByRole('checkbox').filter((box) => (box as HTMLInputElement).checked)).toHaveLength(0)
    expect(sheet.getByRole('button', { name: '存成套組（0 項）' })).toBeDisabled()

    fireEvent.click(sheet.getByRole('button', { name: '木作' }))
    expect(sheet.getByRole('checkbox', { name: /天花板/ })).toBeChecked()
    expect(sheet.getByRole('checkbox', { name: /電視櫃/ })).toBeChecked()
    expect(sheet.getByRole('checkbox', { name: /拆地磚/ })).not.toBeChecked()
    expect(sheet.getByRole('button', { name: '木作' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(sheet.getByRole('button', { name: '木作' }))
    expect(sheet.getByRole('checkbox', { name: /天花板/ })).not.toBeChecked()

    fireEvent.click(sheet.getByRole('button', { name: '全選' }))
    expect(sheet.getAllByRole('checkbox').every((box) => (box as HTMLInputElement).checked)).toBe(true)
    fireEvent.click(sheet.getByRole('button', { name: '全不選' }))
    expect(sheet.getAllByRole('checkbox').some((box) => (box as HTMLInputElement).checked)).toBe(false)
  })

  it('counts what was added on the button that closes the sheet once an item is added', async () => {
    const catalog = [{ id: 1, trade: '燈具', name: '崁燈', unit: '盞', unitPrice: 800, brandModel: '', unitCost: 0, useCount: 5 }]
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(catalog), { headers: { 'Content-Type': 'application/json' } }))))
    render(<Harness initial={[]} />)
    const sheet = openAddSheet()
    expect(sheet.getByRole('button', { name: '關閉' })).toBeInTheDocument()
    fireEvent.click(await sheet.findByRole('button', { name: /崁燈/ }))
    expect(sheet.getByRole('button', { name: '完成（1）' })).toBeInTheDocument()
  })

  it('fills an empty item library with the starter items from the picker', async () => {
    let stocked = false
    const starter = { id: 3, trade: '拆除', name: '地坪磁磚打除', unit: '坪', unitPrice: 0, brandModel: '', unitCost: 0, useCount: 0 }
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'POST') {
        expect(String(input)).toContain('/api/catalog/starter')
        stocked = true
        return Promise.resolve(new Response(JSON.stringify({ added: 50 }), { headers: { 'Content-Type': 'application/json' } }))
      }
      return Promise.resolve(new Response(JSON.stringify(stocked ? [starter] : []), { headers: { 'Content-Type': 'application/json' } }))
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<Harness initial={[]} />)
    const sheet = openAddSheet()
    fireEvent.click(await sheet.findByRole('button', { name: /加入常用項目範本/ }))
    expect(await sheet.findByText(/已加入 50 項常用項目/)).toBeInTheDocument()
    const pick = await sheet.findByRole('button', { name: /地坪磁磚打除/ })
    expect(pick).toHaveTextContent('未定價')
    fireEvent.click(pick)
    fireEvent.click(screen.getByRole('button', { name: '完成（1）' }))
    expect(screen.getByLabelText('單價（元）')).toHaveValue('')
    expect(screen.getByText(/未填單價/)).toBeInTheDocument()
  })

  it('hides the deduction toggle on quotes', () => {
    render(<LineItemsEditor items={[blankItem('木作')]} onChange={() => undefined} />)
    expect(screen.queryByRole('button', { name: '減項' })).not.toBeInTheDocument()
  })

  it('keeps move, copy and delete in a keyboard-friendly 更多動作 menu', () => {
    const named = (name: string): DraftItem => ({ ...blankItem('木作'), name, unitPrice: '1000' })
    render(<Harness initial={[named('天花板'), named('系統櫃'), named('踢腳板')]} />)
    fireEvent.click(screen.getByRole('button', { name: /系統櫃/ }))
    const trigger = screen.getByRole('button', { name: '第 2 項其他動作' })
    expect(trigger).toHaveAttribute('aria-haspopup', 'menu')
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()

    fireEvent.click(trigger)
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    const menu = screen.getByRole('menu')
    expect(trigger).toHaveAttribute('aria-controls', menu.id)
    const items = within(menu).getAllByRole('menuitem')
    expect(items.map((item) => item.textContent)).toEqual(['上移', '下移', '複製一項', '刪除'])
    expect(items[0]).toHaveFocus()
    fireEvent.keyDown(menu, { key: 'ArrowDown' })
    expect(items[1]).toHaveFocus()
    fireEvent.keyDown(menu, { key: 'ArrowUp' })
    fireEvent.keyDown(menu, { key: 'ArrowUp' })
    expect(items[3]).toHaveFocus()
    fireEvent.keyDown(menu, { key: 'Escape' })
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()

    fireEvent.click(trigger)
    fireEvent.pointerDown(document.body)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()

    fireEvent.click(trigger)
    fireEvent.click(screen.getByRole('menuitem', { name: '上移' }))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    const names = () => Array.from(document.querySelectorAll('.item-row__name')).map((row) => row.textContent?.replace('木作', '').trim())
    expect(names()).toEqual(['系統櫃', '天花板', '踢腳板'])
    expect(screen.getByRole('button', { name: /系統櫃/, expanded: true })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '第 1 項其他動作' }))
    expect(screen.getByRole('menuitem', { name: '上移' })).toBeDisabled()
    expect(screen.getByRole('menuitem', { name: '下移' })).toHaveFocus()
    fireEvent.click(screen.getByRole('menuitem', { name: '刪除' }))
    expect(screen.queryByText('系統櫃')).not.toBeInTheDocument()
    expect(names()).toEqual(['天花板', '踢腳板'])
    fireEvent.click(screen.getByRole('button', { name: '復原「系統櫃」' }))
    expect(names()).toEqual(['系統櫃', '天花板', '踢腳板'])
    expect(screen.queryByText(/已刪除/)).not.toBeInTheDocument()
  })
})

describe('LineItemsEditor measurements', () => {
  it('sets the quantity from a measured space by the item unit', () => {
    const spaces = [
      { name: '客廳', lengthCm: 520, widthCm: 410, heightCm: 280, note: '' },
      { name: '主臥', lengthCm: 420, widthCm: 360, heightCm: 0, note: '' },
    ]
    function MeasuredHarness() {
      const [items, setItems] = useState<DraftItem[]>([{ ...blankItem('木作'), name: '平釘天花板', unit: '坪' }])
      return <LineItemsEditor items={items} onChange={setItems} spaces={spaces} />
    }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('[]', { headers: { 'Content-Type': 'application/json' } }))))
    render(<MeasuredHarness />)
    fireEvent.click(screen.getByRole('button', { name: /平釘天花板/ }))
    fireEvent.click(screen.getByRole('button', { name: '帶入丈量' }))
    const picker = within(screen.getByRole('group', { name: '帶入丈量' }))
    expect(picker.getByText('先選空間')).toBeInTheDocument()
    fireEvent.click(picker.getByRole('button', { name: '客廳 6.4坪' }))
    expect(picker.queryByRole('button', { name: /周長/ })).toBeNull()
    expect(picker.getAllByRole('button', { name: / 坪$/ }).map((b) => b.textContent)).toEqual(['地坪 6.4 坪', '牆面 15.8 坪'])
    fireEvent.click(picker.getByRole('button', { name: '地坪 6.4 坪' }))
    expect(screen.getByLabelText('數量')).toHaveValue('6.4')
    expect(screen.getByRole('status')).toHaveTextContent('已帶入客廳地坪 6.4 坪')

    fireEvent.change(screen.getByLabelText('單位'), { target: { value: '式' } })
    fireEvent.click(screen.getByRole('button', { name: '帶入丈量' }))
    const reopened = within(screen.getByRole('group', { name: '帶入丈量' }))
    fireEvent.click(reopened.getByRole('button', { name: '客廳 6.4坪' }))
    fireEvent.click(reopened.getByRole('button', { name: '周長 61.4 尺' }))
    expect(screen.getByLabelText('數量')).toHaveValue('61.4')
    expect(screen.getByLabelText('單位')).toHaveValue('尺')
  })

  const measuredRooms = [
    { name: '客廳', lengthCm: 520, widthCm: 410, heightCm: 280, note: '' },
    { name: '主臥', lengthCm: 420, widthCm: 360, heightCm: 0, note: '' },
  ]

  function RoomsHarness({ start }: { start: DraftItem[] }) {
    const [items, setItems] = useState<DraftItem[]>(start)
    return <LineItemsEditor items={items} onChange={setItems} spaces={measuredRooms} addsFromMeasurements />
  }

  function stubCatalog(catalog: unknown[]) {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(catalog), { headers: { 'Content-Type': 'application/json' } }))))
  }

  it('sums several rooms into one item and shows the formula', () => {
    stubCatalog([])
    render(<RoomsHarness start={[{ ...blankItem('木作'), name: '平釘天花板', unit: '坪' }]} />)
    fireEvent.click(screen.getByRole('button', { name: /平釘天花板/ }))
    fireEvent.click(screen.getByRole('button', { name: '帶入丈量' }))
    const picker = within(screen.getByRole('group', { name: '帶入丈量' }))
    fireEvent.click(picker.getByRole('button', { name: '全選' }))
    expect(picker.getByText('客廳：6.4＋主臥：4.6＝11.0 坪')).toBeInTheDocument()
    expect(picker.getByText('主臥沒填天花高，沒算進去')).toBeInTheDocument()
    fireEvent.click(picker.getByRole('button', { name: '地坪 11 坪' }))
    expect(screen.getByLabelText('數量')).toHaveValue('11')
    expect(screen.getByRole('status')).toHaveTextContent('已帶入客廳、主臥地坪 11 坪')
  })

  it('adds several measured items at once and asks about the one already quoted', async () => {
    stubCatalog([{ id: 1, trade: '木作', name: '平釘天花板', unit: '坪', unitPrice: 3800, brandModel: '', unitCost: 0, useCount: 3 }])
    render(<RoomsHarness start={[{ ...blankItem('木作'), name: '平釘天花板', unit: '坪', quantity: '6', unitPrice: '3600' }]} />)
    fireEvent.click(openAddSheet().getByRole('button', { name: '丈量' }))
    const sheet = within(screen.getByRole('dialog', { name: '從丈量加入項目' }))
    fireEvent.click(await sheet.findByRole('checkbox', { name: /平釘天花板/ }))
    expect(sheet.getByText('報價已有：6 坪')).toBeInTheDocument()
    expect(sheet.getByRole('button', { name: '改成 11 坪' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(sheet.getByRole('checkbox', { name: /踢腳板/ }))
    expect(sheet.getByText('客廳：61.4＋主臥：51.5＝112.9 尺')).toBeInTheDocument()
    fireEvent.click(sheet.getByRole('button', { name: '加入 1 項、更新 1 項' }))

    const added = within(screen.getByRole('dialog', { name: '加項目' }))
    expect(added.getByRole('status')).toHaveTextContent('已從丈量加入 1 項、更新 1 項。')
    fireEvent.click(added.getByRole('button', { name: '完成（1）' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('button', { name: /平釘天花板.*11 坪 × NT\$ 3,600/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /踢腳板.*112.9 尺/ })).toHaveAttribute('aria-expanded', 'true')
  })

  it('says what is missing instead of adding nothing', async () => {
    stubCatalog([{ id: 1, trade: '泥作', name: '浴室地壁磁磚', unit: '坪', unitPrice: 5000, brandModel: '', unitCost: 0, useCount: 3 }])
    render(<RoomsHarness start={[]} />)
    fireEvent.click(openAddSheet().getByRole('button', { name: '丈量' }))
    const sheet = within(screen.getByRole('dialog', { name: '從丈量加入項目' }))
    const tile = await sheet.findByRole('checkbox', { name: /浴室地壁磁磚/ })
    fireEvent.click(sheet.getByRole('button', { name: '加入報價' }))
    expect(sheet.getByRole('alert')).toHaveTextContent('先勾選要報價的項目')
    fireEvent.click(tile)
    fireEvent.click(sheet.getByRole('button', { name: '加入報價' }))
    expect(sheet.getByRole('alert')).toHaveTextContent('「浴室地壁磁磚」還沒選空間')
    expect(sheet.getByRole('button', { name: '地坪＋牆面' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(within(sheet.getByRole('group', { name: '浴室地壁磁磚算哪些空間' })).getByRole('button', { name: /^客廳/ }))
    expect(sheet.getByRole('button', { name: '加入 1 項' })).toBeInTheDocument()
    fireEvent.click(tile)
    fireEvent.click(sheet.getByRole('button', { name: '全部取消' }))
    fireEvent.click(sheet.getByRole('button', { name: '加入報價' }))
    expect(sheet.getByRole('alert')).toHaveTextContent('先選空間')
  })

  it('offers the batch only where the page asks for it', () => {
    stubCatalog([])
    render(<LineItemsEditor items={[]} onChange={() => undefined} spaces={measuredRooms} />)
    expect(openAddSheet().queryByRole('button', { name: '丈量' })).toBeNull()
  })

  it('hides the picker when the case has no measurements', () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('[]', { headers: { 'Content-Type': 'application/json' } }))))
    render(<Harness />)
    expect(screen.queryByRole('button', { name: '帶入丈量' })).toBeNull()
  })

  it('marks collapsed rows without a price and opens one at its price field on request', () => {
    const priced = { ...blankItem('油漆'), name: '全室乳膠漆', unitPrice: '2200' }
    const unpriced = { ...blankItem('保護'), name: '地面保護工程', unit: '坪' }
    function RevealHarness() {
      const [items, setItems] = useState<DraftItem[]>([priced, unpriced])
      const editor = useRef<LineItemsEditorHandle>(null)
      return (
        <>
          <LineItemsEditor editorRef={editor} items={items} onChange={setItems} />
          <button type="button" onClick={() => editor.current?.revealCells([{ key: unpriced.key, field: 'unitPrice' }])}>
            跳過去
          </button>
          <button type="button" onClick={() => editor.current?.goFill([{ key: unpriced.key, field: 'unitPrice' }])}>
            去填
          </button>
        </>
      )
    }
    render(<RevealHarness />)
    expect(within(screen.getByRole('button', { name: /地面保護工程/ })).getByText('未定價')).toBeInTheDocument()
    expect(within(screen.getByRole('button', { name: /全室乳膠漆/ })).queryByText('未定價')).toBeNull()
    expect(screen.getByText('1 坪 × 未填單價')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '去填' }))
    const price = screen.getByLabelText('單價（元）')
    expect(price).toHaveFocus()
    expect(price).not.toHaveAttribute('aria-invalid')
    expect(screen.queryByText('送出前要填單價，免費贈送請填 0')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: '跳過去' }))
    expect(price).toHaveFocus()
    expect(price).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText('送出前要填單價，免費贈送請填 0')).toBeInTheDocument()
    fireEvent.change(price, { target: { value: '300' } })
    expect(screen.queryByText('送出前要填單價，免費贈送請填 0')).toBeNull()
  })
  it('opens the extras when a bad cost blocks saving and clears the hint once fixed', () => {
    const named = { ...blankItem('木作'), name: '天花板', unitPrice: '3800', unitCost: '2千' }
    function CostHarness() {
      const [items, setItems] = useState<DraftItem[]>([named])
      const editor = useRef<LineItemsEditorHandle>(null)
      return (
        <>
          <LineItemsEditor editorRef={editor} items={items} onChange={setItems} />
          <button type="button" onClick={() => editor.current?.revealItem(named.key, 'unitCost')}>
            跳過去
          </button>
        </>
      )
    }
    render(<CostHarness />)
    expect(screen.queryByLabelText(/成本單價/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '跳過去' }))
    const cost = screen.getByLabelText(/成本單價/)
    expect(cost).toHaveFocus()
    expect(cost).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText('成本單價要是整數元，不確定可以留空')).toBeInTheDocument()
    fireEvent.change(cost, { target: { value: '2000' } })
    expect(cost).not.toHaveAttribute('aria-invalid')
  })

  describe('空間', () => {
    const rooms = [
      { name: '客廳', lengthCm: 520, widthCm: 410, heightCm: 280, note: '' },
      { name: '主臥', lengthCm: 420, widthCm: 360, heightCm: 280, note: '' },
    ]

    function RoomHarness({ initial, needSpaces = [] }: { initial: DraftItem[]; needSpaces?: string[] }) {
      const [items, setItems] = useState<DraftItem[]>(initial)
      return (
        <>
          <LineItemsEditor items={items} onChange={setItems} spaces={rooms} needSpaces={needSpaces} />
          <output>{items.map((item) => item.space ?? '').join('|')}</output>
        </>
      )
    }

    const picks = () => within(screen.getByRole('group', { name: '選空間' }))
    const saved = () => document.querySelector('output')?.textContent

    it('offers rooms used in the quote, measured and in the needs list, and keeps the last one for the next item', () => {
      render(<RoomHarness initial={[{ ...blankItem('木作'), name: '書櫃', space: '書房' }]} needSpaces={['全室', '主臥', '廚房']} />)
      expect(screen.getByRole('button', { name: /書櫃/ })).toHaveTextContent('書房・1 式')
      addBlankItem()
      expect(picks().getAllByRole('button').map((chip) => chip.textContent)).toEqual(['全室／未分', '客廳', '主臥', '廚房', '書房', '其他'])
      expect(picks().getByRole('button', { name: '書房' })).toHaveAttribute('aria-pressed', 'true')
      expect(screen.queryByLabelText('空間名稱')).toBeNull()
      fireEvent.click(picks().getByRole('button', { name: '主臥' }))
      expect(saved()).toBe('書房|主臥')
      fireEvent.click(picks().getByRole('button', { name: '全室／未分' }))
      expect(saved()).toBe('書房|')
    })

    it('takes a typed room and gives library items the last room', async () => {
      const catalog = [{ id: 1, trade: '燈具', name: '崁燈', unit: '盞', unitPrice: 800, brandModel: '', unitCost: 0, useCount: 5 }]
      vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(catalog), { headers: { 'Content-Type': 'application/json' } }))))
      render(<RoomHarness initial={[blankItem('木作')]} />)
      fireEvent.click(picks().getByRole('button', { name: '其他' }))
      const typed = screen.getByLabelText('空間名稱')
      expect(typed).toHaveFocus()
      fireEvent.change(typed, { target: { value: '更衣室' } })
      expect(saved()).toBe('更衣室')
      const sheet = openAddSheet()
      fireEvent.click(await sheet.findByRole('button', { name: /崁燈/ }))
      expect(saved()).toBe('更衣室')
      expect(sheet.getByText('盞・更衣室')).toBeInTheDocument()
    })

    it('moves the item to the room its quantity was measured in', () => {
      render(<RoomHarness initial={[{ ...blankItem('木作'), space: '客廳', unit: '坪' }]} />)
      fireEvent.click(screen.getByRole('button', { name: '帶入丈量' }))
      const picker = within(screen.getByRole('group', { name: '帶入丈量' }))
      fireEvent.click(picker.getByRole('button', { name: /^主臥/ }))
      fireEvent.click(picker.getByRole('button', { name: /^地坪/ }))
      expect(saved()).toBe('主臥')
    })
  })
})
