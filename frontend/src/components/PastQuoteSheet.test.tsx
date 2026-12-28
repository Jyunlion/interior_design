import { fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { blankItem, type DraftItem } from '../lib/items.ts'
import LineItemsEditor from './LineItemsEditor.tsx'

const source = { quoteId: 3, caseId: 2, caseName: '永和陳宅', areaPing: 28, version: 1, status: 'confirmed', total: 40000, itemCount: 2, createdAt: '2026-11-02T02:00:00Z', approvedChangeOrders: 0, finalTotal: 0, finalItemCount: 0, houseType: 'old', rank: 2 }
const closest = { ...source, quoteId: 5, caseName: '板橋王宅', areaPing: 34, rank: 1 }
const line = (trade: string, name: string, unit = '坪') => ({ trade, name, unit, quantityMilli: 10000, unitPrice: 2000, brandModel: '', note: '' })
const past = { areaPing: 28, quotedAt: '2026-11-02T02:00:00Z', items: [{ ...line('拆除', '拆地磚'), oldUnitPrice: 1800 }, line('木作', '天花板'), line('木作', '衣櫃', '組')] }

function serve(sources: unknown[], opened: unknown = past) {
  const asked: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      const url = String(input)
      asked.push(url)
      const body = url.endsWith('/quote-sources') ? sources : url.includes('/quote-sources/') ? opened : []
      return Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }))
    }),
  )
  return asked
}

function Harness({ initial, areaPing = 35, start = false }: { initial: DraftItem[]; areaPing?: number; start?: boolean }) {
  const [items, setItems] = useState(initial)
  const [area, setArea] = useState(areaPing)
  return (
    <>
      <LineItemsEditor items={items} onChange={setItems} caseId={7} areaPing={area} offersStart={start} onAreaPing={start ? (ping) => Promise.resolve(setArea(ping)) : undefined} />
      <output>{items.map(({ name, quantity }) => `${name} ${quantity}`).join('|')}</output>
    </>
  )
}

const added = () => document.querySelector('output')?.textContent

afterEach(() => vi.unstubAllGlobals())

describe('adding from a past case', () => {
  it('adds the ticked items to their trade and keeps the add sheet open', async () => {
    serve([source])
    render(<Harness initial={[{ ...blankItem('木作'), name: '天花板', unitPrice: '3800' }]} />)
    fireEvent.click(screen.getByRole('button', { name: '＋ 加項目' }))
    fireEvent.click(await screen.findByRole('button', { name: '過去的案件' }))
    const sheet = within(screen.getByRole('dialog', { name: '從過去的案件加入' }))
    fireEvent.click(sheet.getByRole('button', { name: /永和陳宅/ }))
    expect(await sheet.findByRole('checkbox', { name: /天花板 報價已有/ })).not.toBeChecked()
    expect(sheet.getByText('數量照舊案，加入後記得改。')).toBeInTheDocument()
    expect(sheet.getByRole('button', { name: '先勾選要加入的項目' })).toBeDisabled()
    fireEvent.click(sheet.getByRole('button', { name: '全選拆除' }))
    fireEvent.click(sheet.getByRole('button', { name: '加入 1 項' }))

    const add = within(screen.getByRole('dialog', { name: '加項目' }))
    expect(add.getByRole('status')).toHaveTextContent('已從「永和陳宅」加入 1 項')
    expect(added()).toBe('拆地磚 10|天花板 1')
    fireEvent.click(add.getByRole('button', { name: '完成（1）' }))
    expect(screen.getByRole('region', { name: '拆除' })).toHaveTextContent('拆地磚')
  })

  it('is not offered when there is no past quote', async () => {
    serve([])
    render(<Harness initial={[]} />)
    fireEvent.click(screen.getByRole('button', { name: '＋ 加項目' }))
    await screen.findByText(/項目庫還是空的/)
    expect(within(screen.getByRole('group', { name: '其他來源' })).getAllByRole('button').map((button) => button.textContent)).toEqual(['空白項目'])
  })
})

describe('a past price that was lowered for one client', () => {
  it('comes back at the usual price and says so', async () => {
    serve([source], { ...past, items: [{ ...line('木作', '衣櫃', '組'), loweredPrice: 1800 }] })
    render(<Harness initial={[]} start />)
    fireEvent.click(within(await screen.findByRole('region', { name: '過去的案件' })).getByRole('button', { name: /永和陳宅/ }))
    const sheet = within(screen.getByRole('dialog', { name: '從過去的案件加入' }))
    expect(await sheet.findByText(/那次只降給那位客人 NT\$\s1,800，帶平常價 NT\$\s2,000/)).toBeInTheDocument()
    expect(sheet.getByText(/1 項降過價的帶平常價/)).toBeInTheDocument()
  })
})

describe('starting an empty quote', () => {
  it('offers the most similar case first, brings it in converted, and can undo it', async () => {
    serve([source, closest])
    render(<Harness initial={[]} start />)
    const cases = await screen.findByRole('region', { name: '過去的案件' })
    expect(within(cases).getAllByRole('button').map((button) => button.textContent)).toEqual([expect.stringContaining('板橋王宅'), expect.stringContaining('永和陳宅28 坪・老屋翻新・2 項')])
    expect(added()).toBe('')

    fireEvent.click(within(cases).getByRole('button', { name: /永和陳宅/ }))
    const sheet = within(screen.getByRole('dialog', { name: '從過去的案件加入' }))
    expect(await sheet.findByText('2 項照坪數換算、1 項照舊案數量、1 項換成項目庫較新的單價。')).toBeInTheDocument()
    expect(sheet.getAllByText('照坪數換算 10 → 12.5 坪')).toHaveLength(2)
    expect(sheet.getByText(/單價 NT\$\s1,800 → NT\$\s2,000（項目庫較新）/)).toBeInTheDocument()
    fireEvent.click(sheet.getByRole('button', { name: '天花板改回 10 坪' }))
    expect(sheet.getByText('照舊案的 10 坪')).toBeInTheDocument()
    fireEvent.click(sheet.getByRole('button', { name: '整份帶入 3 項' }))

    expect(added()).toBe('拆地磚 12.5|天花板 10|衣櫃 10')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByText(/^已從「永和陳宅」加入 3 項，1 項換算過數量。/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '復原帶入的項目' }))
    expect(added()).toBe('')
    expect(screen.getByRole('heading', { name: '這份報價從哪裡開始？' })).toBeInTheDocument()
  })

  it('asks for the missing area and converts once it is known', async () => {
    serve([source])
    render(<Harness initial={[]} areaPing={0} start />)
    fireEvent.click(await screen.findByRole('button', { name: /永和陳宅/ }))
    expect(await screen.findByText(/這個案子還沒填坪數，數量先照舊案的 28 坪，沒有換算/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '存好並換算' }))
    expect(screen.getByRole('alert')).toHaveTextContent('坪數請填大於 0 的數字')
    fireEvent.change(screen.getByLabelText('這個案子的坪數'), { target: { value: '35' } })
    fireEvent.click(screen.getByRole('button', { name: '存好並換算' }))
    expect(await screen.findAllByText('照坪數換算 10 → 12.5 坪')).toHaveLength(2)
  })

  it('takes the scope with approved changes unless the original is chosen', async () => {
    const asked = serve([{ ...source, approvedChangeOrders: 2, finalTotal: 50000, finalItemCount: 3 }])
    render(<Harness initial={[]} start />)
    fireEvent.click(await screen.findByRole('button', { name: /永和陳宅/ }))
    await screen.findByRole('button', { name: '整份帶入 3 項' })
    expect(asked.at(-1)).toContain('/quote-sources/3?changes=true')
    fireEvent.click(screen.getByRole('button', { name: '原始報價' }))
    await screen.findByRole('button', { name: '整份帶入 3 項' })
    expect(asked.at(-1)).toMatch(/\/quote-sources\/3$/)
  })

  it('says which items came from change orders and leaves them out with one tap', async () => {
    serve([{ ...source, approvedChangeOrders: 1 }], { ...past, items: [...past.items, { ...line('木作', '追加玄關櫃', '座'), fromChange: true }] })
    render(<Harness initial={[]} start />)
    fireEvent.click(await screen.findByRole('button', { name: /永和陳宅/ }))
    const sheet = within(await screen.findByRole('dialog', { name: '從過去的案件加入' }))
    expect(await sheet.findByText('其中 1 項是變更單加的，名稱可能寫著「追加」。')).toBeInTheDocument()
    expect(sheet.getByRole('checkbox', { name: /追加玄關櫃.*變更單加的/s })).toBeChecked()
    expect(sheet.getByRole('button', { name: '整份帶入 4 項' })).toBeEnabled()
    fireEvent.click(sheet.getByRole('button', { name: '不帶這 1 項' }))
    expect(sheet.getByRole('button', { name: '加入 3 項' })).toBeEnabled()
    fireEvent.click(sheet.getByRole('button', { name: '帶入這 1 項' }))
    expect(sheet.getByRole('button', { name: '整份帶入 4 項' })).toBeEnabled()
  })

  it('makes a blank item only when asked to', async () => {
    serve([])
    render(<Harness initial={[]} start />)
    expect(added()).toBe('')
    fireEvent.click(screen.getByRole('button', { name: '從空白開始' }))
    expect(screen.getByLabelText('項目名稱')).toHaveFocus()
    expect(added()).toBe(' 1')
  })
})
