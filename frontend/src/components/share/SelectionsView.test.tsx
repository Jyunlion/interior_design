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

    expect(screen.getByText('共 2 項待您確認，請對照樣品或照片看過品牌、型號、色號。')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('您的姓名'), { target: { value: '林先生' } })
    const confirm = screen.getByRole('button', { name: '確認這 2 項選材' })
    expect(confirm).toBeDisabled()
    expect(screen.getByText('還有 1 項還沒選。')).toBeTruthy()

    fireEvent.click(screen.getByRole('radio', { name: /選項 B/ }))
    expect(confirm).not.toBeDisabled()
    fireEvent.click(confirm)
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
    expect(total).toHaveTextContent('合計減 NT$ 3,000（未含 5% 營業稅）')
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
    fireEvent.click(screen.getByRole('button', { name: '留言給設計師：浴室・壁磚' }))
    fireEvent.change(screen.getByRole('textbox', { name: '留言給設計師（選填）' }), { target: { value: '縫隙填深灰' } })
    fireEvent.change(screen.getByLabelText('您的姓名'), { target: { value: '林先生' } })
    fireEvent.click(screen.getByRole('button', { name: '確認 1 項，另外 1 項請設計師再找' }))
    await vi.waitFor(() => expect(onUpdated).toHaveBeenCalled())
    expect(sent).toEqual([
      { name: '林先生', choices: [2], replies: [{ selectionId: 1, none: true, comment: '想要淺一點' }, { selectionId: 2, none: false, comment: '縫隙填深灰' }], priceTotal: 0 },
    ])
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
