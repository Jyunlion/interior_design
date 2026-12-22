import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Selection } from '../../api/types.ts'
import SelectionsView from './SelectionsView.tsx'

function selection(id: number, location: string, item: string, spec: string): Selection {
  return { id, caseId: 1, location, item, spec, note: '', trade: '', photoIds: [], status: 'draft', confirmedAt: null, confirmedBy: '', createdAt: '' }
}

describe('SelectionsView', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('asks the client to pick one option before confirming', async () => {
    let body: unknown = null
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        body = JSON.parse(String(init?.body))
        return Promise.resolve(new Response(JSON.stringify({ kind: 'selections', selections: [] }), { headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    const onUpdated = vi.fn()
    render(
      <SelectionsView
        token="tok"
        selections={[selection(1, '主臥', '地板', '白橡木'), selection(2, '浴室', '壁磚', '霧面白'), selection(3, '主臥', '地板', '胡桃木')]}
        onUpdated={onUpdated}
      />,
    )

    expect(screen.getByText('共 2 項待您確認，請對照樣品或照片看過品牌、型號、色號。可以先回覆看好的幾項，其他的之後再回。')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('您的姓名'), { target: { value: '林先生' } })
    for (const radio of screen.getAllByRole('radio')) {
      expect(radio).not.toBeChecked()
    }
    expect(screen.getByRole('button', { name: '送出選材回覆' })).toBeDisabled()
    expect(screen.getByText('還沒選任何一項，請至少回覆一項再送出。')).toBeTruthy()

    fireEvent.click(screen.getByRole('radio', { name: /選項 B/ }))
    fireEvent.click(screen.getByRole('radio', { name: /就用這個/ }))
    fireEvent.click(screen.getByRole('button', { name: '確認這 2 項選材' }))
    await vi.waitFor(() => expect(onUpdated).toHaveBeenCalled())
    expect(body).toEqual({ name: '林先生', choices: [3, 2], replies: [], priceTotal: 0 })
  })

  function stubConfirm() {
    const sent: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        sent.push(JSON.parse(String(init?.body)))
        return Promise.resolve(new Response(JSON.stringify({ kind: 'selections', selections: [] }), { headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    return sent
  }

  it('shows each price difference and the total of the picks', () => {
    render(
      <SelectionsView
        token="tok"
        taxRate={5}
        selections={[
          { ...selection(1, '客廳', '地板', '超耐磨'), priceDelta: 0 },
          { ...selection(2, '客廳', '地板', '海島型'), priceDelta: 12000 },
          { ...selection(3, '客浴', '地磚', '國產磚'), priceDelta: -3000 },
          selection(4, '主臥', '窗簾', '米色'),
        ]}
        onUpdated={vi.fn()}
      />,
    )
    const total = screen.getByRole('status')
    expect(within(screen.getByRole('radio', { name: /選項 A/ }).closest('label')!).getByText('已含在報價')).toBeTruthy()
    expect(within(screen.getByRole('radio', { name: /選項 B/ }).closest('label')!).getByText('加 NT$ 12,000')).toBeTruthy()
    expect(total).not.toHaveTextContent('合計')
    const [tile, curtain] = screen.getAllByRole('radio', { name: /就用這個/ })
    fireEvent.click(tile)
    expect(total).toHaveTextContent('合計減 NT$ 3,000（未含 5% 營業稅）')
    fireEvent.click(curtain)
    fireEvent.click(screen.getByRole('radio', { name: /選項 B/ }))
    expect(total).toHaveTextContent('合計加 NT$ 9,000')
    expect(total).toHaveTextContent('另外 1 項設計師還沒寫價差，沒算在內。')
    expect(total).toHaveTextContent('要等您在變更單上簽名才算數')
  })

  it('lets the client dislike every option of one item and confirm the others with a comment', async () => {
    const sent = stubConfirm()
    const onUpdated = vi.fn()
    render(<SelectionsView token="tok" selections={[selection(1, '主臥', '地板', '白橡木'), selection(3, '主臥', '地板', '胡桃木'), selection(2, '浴室', '壁磚', '霧面白')]} onUpdated={onUpdated} />)
    expect(screen.queryByRole('status')).toBeNull()
    fireEvent.click(screen.getByRole('radio', { name: '都不喜歡，請設計師再找' }))
    fireEvent.change(screen.getByRole('textbox', { name: /想要什麼感覺/ }), { target: { value: ' 想要淺一點 ' } })
    fireEvent.click(screen.getByRole('radio', { name: /就用這個/ }))
    fireEvent.click(screen.getByRole('button', { name: '留言給設計師：浴室・壁磚' }))
    fireEvent.change(screen.getByRole('textbox', { name: '留言給設計師（選填）' }), { target: { value: '縫隙填深灰' } })
    fireEvent.change(screen.getByLabelText('您的姓名'), { target: { value: '林先生' } })
    fireEvent.click(screen.getByRole('button', { name: '確認 1 項，另外 1 項請設計師再找' }))
    await vi.waitFor(() => expect(onUpdated).toHaveBeenCalled())
    expect(sent).toEqual([
      { name: '林先生', choices: [2], replies: [{ selectionId: 1, none: true, comment: '想要淺一點' }, { selectionId: 2, none: false, comment: '縫隙填深灰' }], priceTotal: 0 },
    ])
  })

  it('sends only the answered items, then says what was confirmed and what still waits', async () => {
    const sent = stubConfirm()
    const scrolled = vi.fn()
    Element.prototype.scrollIntoView = scrolled
    const floor = selection(1, '客廳', '地板', '超耐磨')
    const faucet = selection(2, '客浴', '龍頭', '霧黑')
    const tile = selection(3, '客浴', '壁磚', '亮面白')
    const view = render(<SelectionsView token="tok" selections={[floor, faucet, tile]} onUpdated={vi.fn()} />)
    const [pickFloor, pickFaucet, pickTile] = screen.getAllByRole('radio', { name: /就用這個/ })
    fireEvent.click(pickFloor)
    fireEvent.click(pickFaucet)
    fireEvent.click(pickTile)
    fireEvent.click(screen.getByRole('button', { name: '這項之後再回覆：客浴・壁磚' }))
    expect(pickTile).not.toBeChecked()
    expect(screen.getByText(/還有 1 項沒回覆：客浴・壁磚。沒回覆的會留著/)).toBeTruthy()
    fireEvent.change(screen.getByLabelText('您的姓名'), { target: { value: '林先生' } })
    fireEvent.click(screen.getByRole('button', { name: '先送出已回覆的 2 項' }))
    const confirmed = { status: 'confirmed' as const, confirmedBy: '林先生', confirmedAt: '2026-12-22T00:00:00Z' }
    await vi.waitFor(() => expect(scrolled).toHaveBeenCalled())
    view.rerender(<SelectionsView token="tok" selections={[tile, { ...floor, ...confirmed }, { ...faucet, ...confirmed }]} onUpdated={vi.fn()} />)
    expect(sent).toEqual([{ name: '林先生', choices: [1, 2], replies: [], priceTotal: 0 }])
    const notice = screen.getByRole('status')
    expect(notice).toHaveTextContent('已送出，設計師會收到通知您確認了 2 項：客廳・地板：超耐磨客浴・龍頭：霧黑還有 1 項等您回覆：客浴・壁磚')
    expect(view.container.querySelector('section')?.firstElementChild).toBe(notice)
    expect(screen.getByRole('button', { name: '送出選材回覆' })).toBeDisabled()
  })

  it('says on the option when it has no photo', () => {
    render(<SelectionsView token="tok" selections={[selection(1, '客廳', '地板', '超耐磨'), { ...selection(2, '客廳', '地板', '海島型'), photoIds: [9] }]} onUpdated={vi.fn()} />)
    const option = (name: RegExp) => screen.getByRole('radio', { name }).closest('label')!
    expect(option(/選項 A/)).toHaveTextContent('沒有照片，請先看實品')
    expect(option(/選項 B/)).not.toHaveTextContent('沒有照片')
  })

  it('shows what the client asked for while the designer looks, and again beside the new option', () => {
    const rejected: Selection = { ...selection(1, '主臥', '地板', '胡桃木'), status: 'rejected', rejectedAt: '2026-12-20T00:00:00Z', rejectedBy: '林先生', clientComment: '太深了' }
    const view = render(<SelectionsView token="tok" selections={[rejected]} onUpdated={vi.fn()} />)
    expect(screen.getByRole('list', { name: '設計師再找的選材' })).toHaveTextContent('您的留言：太深了')
    expect(screen.queryByRole('button')).toBeNull()
    view.rerender(<SelectionsView token="tok" selections={[selection(2, '主臥', '地板', '白橡木'), rejected]} onUpdated={vi.fn()} />)
    expect(screen.queryByRole('list', { name: '設計師再找的選材' })).toBeNull()
    expect(screen.getByText(/您上次說：太深了/)).toBeTruthy()
  })
})
