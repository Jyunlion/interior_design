import { fireEvent, screen, within } from '@testing-library/react'
import { renderInRouter as render } from '../../test/router.tsx'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ClientRequest, Selection, ShareQuestions } from '../../api/types.ts'
import { formatShortDateTime } from '../../lib/format.ts'
import SelectionsView from './SelectionsView.tsx'

function selection(id: number, location: string, item: string, spec: string): Selection {
  return { id, caseId: 1, location, item, spec, note: '', trade: '', photoIds: [], status: 'draft', confirmedAt: null, confirmedBy: '', createdAt: '', fingerprint: `${location}/${item}` }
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

    expect(screen.getByText('共 2 項待您確認，可以分次回覆')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('您的姓名'), { target: { value: '林先生' } })
    for (const radio of screen.getAllByRole('radio')) {
      expect(radio).not.toBeChecked()
    }
    expect(screen.getByRole('button', { name: '送出選材回覆' })).toBeDisabled()
    expect(screen.getByText('還沒選任何一項，請至少回覆一項再送出。')).toBeTruthy()

    fireEvent.click(screen.getByRole('radio', { name: /選項 B/ }))
    expect(screen.getByText('✓ 已選')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: /就用這個/ }))
    fireEvent.click(screen.getByRole('button', { name: '確認這 2 項選材' }))
    await vi.waitFor(() => expect(onUpdated).toHaveBeenCalled())
    expect(body).toEqual({ name: '林先生', choices: [3, 2], replies: [], seen: ['主臥/地板', '浴室/壁磚'] })
  })

  it('opens the picture in the page, where the options can be compared and picked', async () => {
    const [light, dark] = [{ ...selection(1, '主臥', '地板', '白橡木'), photoIds: [8, 9] }, { ...selection(2, '主臥', '地板', '胡桃木'), photoIds: [10] }]
    render(<SelectionsView token="tok" selections={[light, dark]} onUpdated={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: '放大：主臥・地板 選項 A 樣品照片' }))
    const viewer = await screen.findByRole('dialog', { name: '看大圖' })
    expect(screen.getByRole('radio', { name: /選項 A/ })).not.toBeChecked()
    expect(viewer).toHaveTextContent('1／3')
    expect(viewer).toHaveTextContent('選項 A白橡木')
    fireEvent.keyDown(document, { key: 'ArrowRight' })
    fireEvent.keyDown(document, { key: 'ArrowRight' })
    expect(viewer).toHaveTextContent('3／3')
    fireEvent.click(within(viewer).getByRole('button', { name: '就選這個' }))
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByRole('radio', { name: /選項 B/ })).toBeChecked()
  })

  it('never shows a moved or cancelled day that has already passed', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-05T04:00:00Z') })
    const dated = (id: number, item: string, by: string, changedFrom: string) => ({ ...selection(id, '客浴', item, '白'), decision: { by, changedFrom } })
    render(<SelectionsView token="tok" selections={[dated(2, '門檻', '2027-01-03', '2027-01-01'), dated(3, '地磚', '', '2027-01-02')]} onUpdated={vi.fn()} />)
    const [passed, cancelled] = screen.getAllByRole('group', { name: /請/ })
    expect(passed).toHaveTextContent('門檻要先訂貨，麻煩您先選這項')
    expect(cancelled).toHaveTextContent('原本的決定期限取消了，不用趕')
    expect(document.body.textContent).not.toMatch(/1\/[123]（/)
    vi.useRealTimers()
  })

  it('gives what the client buys themselves a day to choose in time to buy it', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-05T04:00:00Z') })
    const own = (id: number, item: string, by: string) => ({ ...selection(id, '客廳', item, '灰'), clientBuys: true, decision: { by } })
    render(<SelectionsView token="tok" selections={[own(1, '沙發', '2027-01-10'), own(2, '茶几', '2027-01-04')]} onUpdated={vi.fn()} />)
    const [passed, ahead] = screen.getAllByRole('group', { name: /請/ })
    expect(passed).toHaveTextContent('茶几要留時間買，麻煩您先選這項')
    expect(ahead).toHaveTextContent('請在 1/10（日）前決定，才來得及買沙發')
    expect(document.body).not.toHaveTextContent('訂貨')
    vi.useRealTimers()
  })

  it('shows the most urgent item first with the day to decide it', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-05T04:00:00Z') })
    const dated = (id: number, item: string, by: string, changedFrom?: string) => ({ ...selection(id, '客浴', item, '白'), decision: { by, changedFrom } })
    render(<SelectionsView token="tok" selections={[selection(1, '客浴', '鏡櫃', '白'), dated(2, '門檻', '2027-01-20', '2027-01-18'), dated(3, '地磚', '2027-01-10'), dated(4, '壁磚', '2027-01-04')]} onUpdated={vi.fn()} />)
    const items = screen.getAllByRole('group', { name: /請/ })
    expect(items.map((item) => item.querySelector('legend')?.textContent)).toEqual(['客浴・壁磚 請確認', '客浴・地磚 請確認', '客浴・門檻 請確認', '客浴・鏡櫃 請確認'])
    expect(items[0]).toHaveTextContent('壁磚要先訂貨，麻煩您先選這項')
    expect(items[1]).toHaveTextContent('請在 1/10（日）前決定，地磚要先訂貨')
    expect(items[2]).toHaveTextContent('日期改了，1/18（一）改成 1/20（三）')
    expect(items[3]).not.toHaveTextContent('前決定')
    vi.useRealTimers()
  })

  function stubConfirm(selections: Selection[] = []) {
    const sent: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        sent.push(JSON.parse(String(init?.body)))
        return Promise.resolve(new Response(JSON.stringify({ kind: 'selections', selections }), { headers: { 'Content-Type': 'application/json' } }))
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
    expect(within(screen.getByRole('radio', { name: /選項 B/ }).closest('label')!).getByText('報價外另加 NT$ 12,000')).toBeTruthy()
    expect(total).not.toHaveTextContent('合計')
    const [tile, curtain] = screen.getAllByRole('radio', { name: /就用這個/ })
    fireEvent.click(tile)
    expect(total).toHaveTextContent('合計減 NT$ 3,000（未含 5% 營業稅）')
    fireEvent.click(curtain)
    fireEvent.click(screen.getByRole('radio', { name: /選項 B/ }))
    expect(total).toHaveTextContent('合計加 NT$ 9,000')
    expect(total).toHaveTextContent('另外 1 項設計師還沒寫價差，沒算在內。')
    expect(total).toHaveTextContent('會寫進報價，等您簽名才算數')
  })

  it('tells the client which prices they pay the shop themselves and leaves them out of the total', () => {
    const own = { ...selection(5, '客廳', '沙發', '三人座'), priceDelta: 48000, clientBuys: true }
    const { unmount } = render(<SelectionsView token="tok" selections={[own]} onUpdated={vi.fn()} />)
    expect(screen.getByText('約 NT$ 48,000，您自己買（不含在報價裡）')).toBeTruthy()
    expect(screen.queryByRole('status')).toBeNull()
    unmount()
    render(<SelectionsView token="tok" selections={[own, { ...selection(6, '客廳', '地毯', '羊毛'), priceDelta: 9000 }]} onUpdated={vi.fn()} />)
    for (const radio of screen.getAllByRole('radio', { name: /就用這個/ })) {
      fireEvent.click(radio)
    }
    expect(screen.getByRole('status')).toHaveTextContent('合計加 NT$ 9,000')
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
      { name: '林先生', choices: [2], replies: [{ selectionId: 1, none: true, comment: '想要淺一點' }, { selectionId: 2, none: false, comment: '縫隙填深灰' }], seen: ['主臥/地板', '浴室/壁磚'] },
    ])
  })

  it('says what a swap changes from and to, and lets the client keep the original', async () => {
    const original: Selection = { ...selection(1, '客廳', '地板', '超耐磨'), status: 'confirmed', confirmedAt: '2026-12-20T00:00:00Z', priceDelta: 12000 }
    const next: Selection = { ...selection(2, '客廳', '地板', '海島型'), priceDelta: 8000 }
    const kept: Selection = { ...next, status: 'declined', rejectedAt: '2026-12-22T00:00:00Z', rejectedBy: '林先生' }
    const sent = stubConfirm([original, kept])
    const view = render(<SelectionsView token="tok" selections={[original, next]} onUpdated={vi.fn()} />)
    const item = screen.getByRole('group', { name: /客廳・地板/ })
    expect(item).toHaveTextContent('原本：超耐磨')
    expect(item).toHaveTextContent('改成：海島型比原本減 NT$ 4,000')
    fireEvent.click(screen.getByRole('radio', { name: /換成這款/ }))
    expect(screen.getByRole('status')).toHaveTextContent('您選的和原本相比，合計減 NT$ 4,000')
    fireEvent.click(screen.getByRole('radio', { name: '不換了，維持原本的' }))
    fireEvent.change(screen.getByLabelText('您的姓名'), { target: { value: '林先生' } })
    expect(screen.getByText('送出後照原本的做，設計師會看到您的回覆。')).toBeTruthy()
    fireEvent.submit(screen.getByLabelText('您的姓名').closest('form')!)
    await vi.waitFor(() => expect(sent).toEqual([{ name: '林先生', choices: [], replies: [{ selectionId: 2, none: true, comment: '' }], seen: ['客廳/地板'] }]))
    view.rerender(<SelectionsView token="tok" selections={[original, kept]} onUpdated={vi.fn()} />)
    expect(await screen.findByRole('list', { name: '維持原本的選材', hidden: true })).toHaveTextContent('您看過「海島型」，決定不換。')
    expect(screen.queryByRole('list', { name: '設計師再找的選材', hidden: true })).toBeNull()
  })

  it('sends only the answered items, then says what was confirmed and what still waits', async () => {
    const scrolled = vi.fn()
    Element.prototype.scrollIntoView = scrolled
    const confirmed = { status: 'confirmed' as const, confirmedBy: '林先生', confirmedAt: '2026-12-22T00:00:00Z' }
    const floor = selection(1, '客廳', '地板', '超耐磨')
    const faucet = selection(2, '客浴', '龍頭', '霧黑')
    const tile = selection(3, '客浴', '壁磚', '亮面白')
    const after = [tile, { ...floor, ...confirmed }, { ...faucet, ...confirmed }]
    const sent = stubConfirm(after)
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
    await vi.waitFor(() => expect(scrolled).toHaveBeenCalled())
    view.rerender(<SelectionsView token="tok" selections={after} onUpdated={vi.fn()} />)
    expect(sent).toEqual([{ name: '林先生', choices: [1, 2], replies: [], seen: ['客廳/地板', '客浴/龍頭'] }])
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
  function stubReplies(...replies: { status: number; body: unknown }[]) {
    const calls: { method: string; url: string; body: unknown }[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        calls.push({ method: init?.method ?? 'GET', url: String(input), body: init?.body ? JSON.parse(String(init.body)) : null })
        const { status, body } = replies.shift()!
        return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    return calls
  }

  function LiveView({ initial }: { initial: Selection[] }) {
    const [selections, setSelections] = useState(initial)
    return <SelectionsView token="tok" selections={selections} onUpdated={(view) => setSelections(view.selections ?? [])} />
  }

  const answered = { status: 'confirmed' as const, confirmedBy: '林先生', confirmedAt: '2026-12-22T00:00:00Z' }

  it('keeps what went through, marks what the designer changed and lets the client submit that item again', async () => {
    const floor = selection(1, '客廳', '地板', '超耐磨')
    const tile = { ...selection(2, '客浴', '壁磚', '亮面白'), priceDelta: 500, photoIds: [7] }
    const edited = { ...tile, spec: '霧面灰', priceDelta: 900, photoIds: [8], fingerprint: 'edited' }
    const glossy = { ...selection(3, '客浴', '壁磚', '特白'), fingerprint: 'edited' }
    const view = (selections: Selection[]) => ({ status: 200, body: { kind: 'selections', selections } })
    const calls = stubReplies(view([edited, glossy, { ...floor, ...answered }]), view([{ ...edited, ...answered }, { ...glossy, status: 'declined' }, { ...floor, ...answered }]))
    render(<LiveView initial={[floor, tile]} />)
    for (const radio of screen.getAllByRole('radio', { name: /就用這個/ })) {
      fireEvent.click(radio)
    }
    fireEvent.click(screen.getByRole('button', { name: '留言給設計師：客浴・壁磚' }))
    fireEvent.change(screen.getByRole('textbox', { name: '留言給設計師（選填）' }), { target: { value: '縫隙填深灰' } })
    fireEvent.change(screen.getByLabelText('您的姓名'), { target: { value: '林先生' } })
    fireEvent.click(screen.getByRole('button', { name: '確認這 2 項選材' }))

    const refused = (await screen.findByText(/設計師剛改過 1 項，所以還沒送出/)).closest('[role=status]')!
    const sent = screen.getByText('已送出，設計師會收到通知').closest('[role=status]')!
    expect(refused).toHaveTextContent('客浴・壁磚。改的地方寫在下面，請看過再選一次。')
    expect(sent).toHaveTextContent('您確認了 1 項：客廳・地板：超耐磨')
    const item = screen.getByRole('group', { name: /客浴・壁磚/ })
    expect(item).toHaveTextContent('選項 A：規格從「亮面白」改成「霧面灰」選項 A：價差從「加 NT$ 500」改成「加 NT$ 900」選項 A：照片換過了多了一個選項：特白')
    expect(item).toHaveTextContent('您剛才選的是「亮面白」，還沒送出，請再選一次。')
    for (const radio of within(item).getAllByRole('radio')) {
      expect(radio).not.toBeChecked()
    }
    fireEvent.click(within(item).getByRole('radio', { name: /選項 A/ }))
    expect(within(item).getByRole('textbox')).toHaveValue('縫隙填深灰')
    fireEvent.click(screen.getByRole('button', { name: '確認這 1 項選材' }))
    expect(await screen.findByText('每一項都回覆了，沒有等您確認的選材。')).toBeTruthy()
    expect(screen.queryByText('設計師剛改過這一項')).toBeNull()
    expect(calls.map(({ body }) => body)).toEqual([
      { name: '林先生', choices: [1, 2], replies: [{ selectionId: 2, none: false, comment: '縫隙填深灰' }], seen: ['客廳/地板', '客浴/壁磚'] },
      { name: '林先生', choices: [2], replies: [{ selectionId: 2, none: false, comment: '縫隙填深灰' }], seen: ['edited'] },
    ])
  })

  it('loads the new content when everything was refused, and reports a repeated submit as sent', async () => {
    const floor = selection(1, '客廳', '地板', '超耐磨')
    const conflict = { status: 409, body: { error: 'wrong_state', message: '改過了' } }
    const now = (selections: Selection[]) => ({ status: 200, body: { kind: 'selections', selections } })
    const calls = stubReplies(conflict, now([{ ...floor, note: '人字拼' }]), conflict, now([{ ...floor, note: '人字拼', ...answered }]))
    render(<LiveView initial={[floor]} />)
    fireEvent.change(screen.getByLabelText('您的姓名'), { target: { value: '林先生' } })
    fireEvent.click(screen.getByRole('radio', { name: /就用這個/ }))
    fireEvent.click(screen.getByRole('button', { name: '確認這 1 項選材' }))
    expect(await screen.findByText('備註改成「人字拼」')).toBeTruthy()
    expect(screen.queryByText('已送出，設計師會收到通知')).toBeNull()
    fireEvent.click(screen.getByRole('radio', { name: /就用這個/ }))
    fireEvent.click(screen.getByRole('button', { name: '確認這 1 項選材' }))
    expect(await screen.findByText('已送出，設計師會收到通知')).toBeTruthy()
    expect(calls.map(({ method }) => method)).toEqual(['POST', 'GET', 'POST', 'GET'])
  })

  it('takes an answer back after asking once, and points to the designer when it cannot', async () => {
    const open = { ...selection(1, '客廳', '地板', '超耐磨'), ...answered, takeBackUntil: new Date(Date.now() + 3_600_000).toISOString() }
    const past = { ...selection(2, '客浴', '壁磚', '亮面白'), ...answered, takeBackUntil: new Date(Date.now() - 1000).toISOString() }
    const fixed = { ...selection(3, '主臥', '窗簾', '米色'), status: 'rejected' as const, rejectedAt: '2026-12-22T00:00:00Z', rejectedBy: '林先生' }
    const calls = stubReplies({ status: 200, body: { kind: 'selections', selections: [selection(1, '客廳', '地板', '超耐磨'), past, fixed] } })
    render(<LiveView initial={[open, past, fixed]} />)
    expect(screen.getAllByRole('button', { name: /收回這個回覆/ })).toHaveLength(1)
    expect(screen.getAllByText('回覆超過 24 小時，已經不能在這裡收回。要更改請用 LINE 傳訊息給設計師。')).toHaveLength(1)
    expect(screen.queryByText(/沒有「收回」按鈕/)).toBeNull()
    expect(screen.getByText(/改變主意的話，請直接跟設計師說。/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '收回這個回覆：客廳・地板' }))
    expect(calls).toHaveLength(0)
    expect(screen.getByLabelText('您的姓名')).toHaveValue('林先生')
    fireEvent.click(screen.getByRole('button', { name: '確定收回' }))
    expect(await screen.findByText('已收回「客廳・地板」的回覆，設計師會看到。請在下面重新選。')).toBeTruthy()
    expect(calls).toEqual([{ method: 'POST', url: '/api/share/tok/selections/1/take-back', body: { name: '林先生' } }])
    expect(screen.getByRole('radio', { name: /就用這個/ })).not.toBeChecked()
  })

  it('says until when the reply can be taken back and leads to it, newest confirmations first', async () => {
    const until = new Date(Date.now() + 86_400_000).toISOString()
    const older: Selection = { ...selection(1, '客廳', '地板', '超耐磨'), ...answered, confirmedAt: '2026-11-01T00:00:00Z' }
    const tile = selection(5, '客浴', '壁磚', '亮面白')
    stubReplies({ status: 200, body: { kind: 'selections', selections: [older, { ...tile, ...answered, takeBackUntil: until }] } })
    render(<LiveView initial={[tile, older]} />)
    fireEvent.change(screen.getByLabelText('您的姓名'), { target: { value: '林先生' } })
    fireEvent.click(screen.getByRole('radio', { name: /就用這個/ }))
    fireEvent.click(screen.getByRole('button', { name: '確認這 1 項選材' }))
    const sent = (await screen.findByText('已送出，設計師會收到通知')).closest<HTMLElement>('[role=status]')!
    expect(sent).toHaveTextContent(`按錯了？${formatShortDateTime(until)} 前可以收回。`)
    const list = screen.getByRole('list', { name: '已確認的選材' })
    expect(within(list).getAllByText(/・/, { selector: '.group__title' }).map((title) => title.textContent)).toEqual(['客浴・壁磚', '客廳・地板'])
    fireEvent.click(within(sent).getByRole('button', { name: '看可以收回的項目' }))
    expect(screen.getByRole('list', { name: '已確認的選材' }).parentElement).toHaveFocus()
    expect(screen.getByRole('heading', { name: '可以收回的選材' })).toBeInTheDocument()
    expect(within(screen.getByRole('list', { name: '已確認的選材' })).getAllByRole('listitem')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: '看全部已回覆的 2 項' }))
    expect(within(screen.getByRole('list', { name: '已確認的選材' })).getAllByRole('listitem')).toHaveLength(2)
  })

  it('says the designer recorded what was chosen in person, and offers to choose again', () => {
    const chosen: Selection = { ...selection(1, '客廳', '地板', '超耐磨'), ...answered, confirmedBy: '', inPersonAt: '2026-12-09T04:00:00Z', takeBackUntil: new Date(Date.now() + 3_600_000).toISOString() }
    render(<SelectionsView token="tok" selections={[chosen]} onUpdated={vi.fn()} />)
    const row = within(screen.getByRole('list', { name: '已確認的選材' })).getByRole('listitem')
    expect(row).toHaveTextContent('見面時選的')
    expect(row).toHaveTextContent('設計師 2026/12/9 12:00 記下您見面時選的')
    expect(row).not.toHaveTextContent('已確認')
    fireEvent.click(within(row).getByRole('button', { name: '我要改選：客廳・地板' }))
    expect(within(row).getByRole('button', { name: '確定收回' })).toBeInTheDocument()
  })

  it('explains why an answer can no longer be taken back', () => {
    const billed: Selection = { ...selection(1, '廚房', '檯面', '石英石'), ...answered, takeBackBlocked: 'change_order' }
    const ordered: Selection = { ...selection(2, '客廳', '地板', '超耐磨'), ...answered, takeBackBlocked: 'arranged' }
    render(<SelectionsView token="tok" selections={[billed, ordered]} onUpdated={vi.fn()} />)
    const [first, second] = within(screen.getByRole('list', { name: '已確認的選材' })).getAllByRole('listitem')
    expect(first).toHaveTextContent('這一項的變更單已經傳給您，所以不能在這裡收回。要更改請直接跟設計師說。')
    expect(second).toHaveTextContent('設計師已經照這個選擇往下安排了。想換也可以，請直接跟設計師說，時間和費用有沒有影響會先跟您確認。')
    expect(second).not.toHaveTextContent('不能在這裡收回')
    expect(screen.queryByText(/沒有「收回」按鈕/)).toBeNull()
  })

  it('puts the submit form right after the open items and folds what is already answered', () => {
    const older = Array.from({ length: 13 }, (_, index): Selection => ({ ...selection(20 + index, '主臥', `項目 ${index}`, '白'), ...answered }))
    const view = render(<SelectionsView token="tok" selections={[selection(1, '客廳', '地板', '超耐磨'), ...older]} onUpdated={vi.fn()} />)
    const form = screen.getByLabelText('您的姓名').closest('form')!
    const fold = view.container.querySelector('#selections-answered-title')!.closest('details')!
    expect(form.compareDocumentPosition(fold)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(fold.open).toBe(false)
    expect(fold.querySelector('summary')).toHaveTextContent('已回覆的選材13 項')
    view.rerender(<SelectionsView token="tok" selections={older} onUpdated={vi.fn()} />)
    expect(fold.open).toBe(true)
  })

  it('promises a take back only for the items that can still be taken back', async () => {
    const until = new Date(Date.now() + 86_400_000).toISOString()
    const floor = selection(1, '客廳', '地板', '超耐磨')
    const tile = selection(2, '客浴', '壁磚', '亮面白')
    stubReplies({ status: 200, body: { kind: 'selections', selections: [{ ...floor, ...answered, takeBackUntil: until }, { ...tile, ...answered, takeBackBlocked: 'arranged' }] } })
    render(<LiveView initial={[floor, tile]} />)
    fireEvent.change(screen.getByLabelText('您的姓名'), { target: { value: '林先生' } })
    for (const radio of screen.getAllByRole('radio', { name: /就用這個/ })) {
      fireEvent.click(radio)
    }
    fireEvent.click(screen.getByRole('button', { name: '確認這 2 項選材' }))
    const sent = (await screen.findByText('已送出，設計師會收到通知')).closest<HTMLElement>('[role=status]')!
    expect(sent).toHaveTextContent(`按錯了？其中 1 項 ${formatShortDateTime(until)} 前可以收回。`)
    expect(sent).toHaveTextContent('「客浴・壁磚」：設計師已經照這個選擇往下安排了。想換也可以，請直接跟設計師說，時間和費用有沒有影響會先跟您確認。')
  })

  it('lists only what the link was sent for, and the rest on request', () => {
    window.location.hash = '#picks-2.3'
    const old: Selection = { ...selection(9, '廚房', '檯面', '石英石'), ...answered }
    render(<SelectionsView token="tok" selections={[selection(1, '主臥', '地板', '白橡木'), selection(2, '浴室', '壁磚', '霧面白'), selection(3, '浴室', '壁磚', '霧面灰'), old]} onUpdated={vi.fn()} />)
    expect(screen.getByText(/^共 1 項待您確認/)).toBeInTheDocument()
    expect(screen.getAllByRole('radio', { name: /選項/ })).toHaveLength(2)
    expect(document.body).not.toHaveTextContent(/主臥|廚房/)
    expect(decodeURIComponent(screen.getByRole('link', { name: '傳給家人一起看' }).getAttribute('href')!)).toContain('/s/tok#picks-2.3')
    fireEvent.click(screen.getByRole('button', { name: '看這個案子的全部選材' }))
    expect(screen.getByText(/^共 2 項待您確認/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '看這個案子的全部選材' })).toBeNull()
    window.location.hash = ''
  })

  const asked: ClientRequest = {
    id: 8, caseId: 1, location: '主臥・地板', description: '會不會怕水？', requester: '林太太', status: 'received', reply: '', changeOrderId: null,
    createdAt: '2026-12-28T01:00:00Z', resolvedAt: null, photoIds: [], sourceKind: 'selections', sourceId: 1,
  }

  it('lets the client ask about an item without choosing it and keeps the picks made so far', async () => {
    const bodies: unknown[] = []
    vi.stubGlobal('fetch', vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)))
      return Promise.resolve(new Response(JSON.stringify({ kind: 'selections', selections: [], questions: { canAsk: true, items: [asked] } }), { headers: { 'Content-Type': 'application/json' } }))
    }))
    const onUpdated = vi.fn()
    render(<SelectionsView token="tok" selections={[selection(1, '主臥', '地板', '白橡木'), selection(2, '浴室', '壁磚', '霧面白')]} questions={{ canAsk: true, items: [] }} onUpdated={onUpdated} />)
    const tile = screen.getByRole('group', { name: /壁磚/ })
    fireEvent.click(within(tile).getByRole('radio', { name: /就用這個/ }))
    fireEvent.click(screen.getByRole('button', { name: '還沒決定？先問設計師：主臥・地板' }))
    const form = screen.getByRole('form', { name: '先問設計師：主臥・地板' })
    fireEvent.click(within(form).getByRole('button', { name: '送出問題' }))
    expect(within(form).getByText('請寫下想問的問題')).toBeInTheDocument()
    fireEvent.change(within(form).getByLabelText('想問什麼'), { target: { value: ' 會不會怕水？ ' } })
    fireEvent.change(within(form).getByLabelText('您的姓名'), { target: { value: '林太太' } })
    fireEvent.click(within(form).getByRole('button', { name: '送出問題' }))
    const floor = screen.getByRole('group', { name: /地板/ })
    expect(await within(floor).findByRole('list', { name: '問過設計師的' })).toHaveTextContent('會不會怕水？')
    expect(bodies).toEqual([{ location: '', description: '會不會怕水？', name: '林太太', photoIds: [], selectionId: 1 }])
    expect(floor).toHaveTextContent('設計師已收到，回覆會寫在這裡')
    expect(within(tile).getByRole('radio', { name: /就用這個/ })).toBeChecked()
    expect(within(floor).getByRole('radio', { name: /就用這個/ })).not.toBeChecked()
    expect(within(floor).getByRole('button', { name: '再問設計師：主臥・地板' })).toBeInTheDocument()
    expect(onUpdated).not.toHaveBeenCalled()
  })

  it('shows the answer under the item, also after the option asked about is replaced or decided', () => {
    const questions: ShareQuestions = { canAsk: false, items: [{ ...asked, status: 'declined', reply: '不怕，日常拖地沒問題' }] }
    const { rerender } = render(<SelectionsView token="tok" selections={[selection(5, '主臥', '地板', '胡桃木')]} questions={questions} onUpdated={vi.fn()} />)
    expect(screen.getByRole('group', { name: /地板/ })).toHaveTextContent('會不會怕水？設計師回覆：不怕，日常拖地沒問題')
    expect(screen.queryByRole('button', { name: /問設計師/ })).toBeNull()
    expect(screen.queryByRole('heading', { name: '其他問過設計師的' })).toBeNull()
    rerender(<SelectionsView token="tok" selections={[{ ...selection(5, '主臥', '地板', '胡桃木'), ...answered }]} questions={questions} onUpdated={vi.fn()} />)
    expect(screen.getByRole('heading', { name: '其他問過設計師的' }).parentElement).toHaveTextContent('主臥・地板林太太 12/28 問會不會怕水？設計師回覆：不怕，日常拖地沒問題')
  })
})
