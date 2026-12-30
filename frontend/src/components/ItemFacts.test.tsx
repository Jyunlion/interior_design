import { fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { blankItem, type DraftItem } from '../lib/items.ts'
import ItemFacts from './ItemFacts.tsx'
import LineItemsEditor from './LineItemsEditor.tsx'

const catalog = [
  { id: 1, trade: '水電', name: '更換給水管', unit: '式', unitPrice: 12000, brandModel: '', unitCost: 0, useCount: 5 },
  { id: 2, trade: '木作', name: '天花板', unit: '坪', unitPrice: 3800, brandModel: '', unitCost: 0, useCount: 9 },
]

function Harness({ initial, onItems }: { initial: DraftItem[]; onItems?: (items: DraftItem[]) => void }) {
  const [items, setItems] = useState(initial)
  return (
    <LineItemsEditor
      items={items}
      onChange={(next) => {
        setItems(next)
        onItems?.(next)
      }}
      allowDeduction
      Facts={ItemFacts}
    />
  )
}

function stubCatalog() {
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(catalog), { headers: { 'Content-Type': 'application/json' } }))))
}

describe('ItemFacts', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('shows only the chosen unit, trade and space until one is tapped', () => {
    stubCatalog()
    render(<Harness initial={[{ ...blankItem('木作'), space: '主臥' }]} />)
    expect(screen.getByRole('button', { name: '單位：式' })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByRole('button', { name: '工種：木作' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '空間：主臥' })).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: '常用單位' })).toBeNull()
    expect(screen.queryByRole('group', { name: '換工種' })).toBeNull()
    expect(screen.queryByRole('group', { name: /^選/ })).toBeNull()
  })

  it('opens one list at a time and folds it after the pick', async () => {
    stubCatalog()
    render(<Harness initial={[blankItem('木作')]} />)
    fireEvent.click(screen.getByRole('button', { name: '單位：式' }))
    fireEvent.click(screen.getByRole('button', { name: '工種：木作' }))
    expect(screen.queryByRole('group', { name: '選單位' })).toBeNull()
    const trades = within(screen.getByRole('group', { name: '選工種' }))
    expect(trades.getByRole('button', { name: '木作' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(await trades.findByRole('button', { name: '水電' }))
    expect(screen.getByRole('button', { name: '工種：水電' })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('group', { name: '選工種' })).toBeNull()
  })

  it('says when the trade came from the item above', () => {
    stubCatalog()
    render(<Harness initial={[{ ...blankItem('木作'), name: '層板', unitPrice: '100' }]} />)
    fireEvent.click(screen.getByRole('button', { name: '＋ 加項目' }))
    fireEvent.click(within(screen.getByRole('dialog', { name: '加項目' })).getByRole('button', { name: '空白項目' }))
    expect(screen.getByRole('button', { name: '工種：同上一項 木作' })).toHaveTextContent('工種・同上一項木作')
  })

  it('takes a unit that is not on the list', () => {
    stubCatalog()
    render(<Harness initial={[blankItem('木作')]} />)
    fireEvent.click(screen.getByRole('button', { name: '單位：式' }))
    fireEvent.click(within(screen.getByRole('group', { name: '選單位' })).getByRole('button', { name: '其他' }))
    fireEvent.change(screen.getByRole('textbox', { name: '單位' }), { target: { value: '樘' } })
    expect(screen.getByRole('button', { name: '單位：樘' })).toBeInTheDocument()
  })

  it('suggests the trade and the room it reads from the name and takes them with one tap each', async () => {
    const onItems = vi.fn()
    stubCatalog()
    render(<Harness initial={[{ ...blankItem(''), name: '主臥更換給水管' }, { ...blankItem('木作'), name: '層板', space: '主臥' }]} onItems={onItems} />)
    fireEvent.click(screen.getByRole('button', { name: /主臥更換給水管/ }))
    fireEvent.click(await screen.findByRole('button', { name: '空間：＋ 主臥' }))
    expect(screen.getByRole('button', { name: '空間：主臥' })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('項目名稱'), { target: { value: '更換給水管' } })
    fireEvent.click(await screen.findByRole('button', { name: '工種：＋ 水電' }))
    expect(onItems.mock.lastCall?.[0][0]).toMatchObject({ trade: '水電', space: '主臥' })
  })
})
