import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ClientNeeds, NeedLine, ShareView } from '../../api/types.ts'
import NeedsView from './NeedsView.tsx'

const line = (id: number, space: string, text: string, change: Partial<NeedLine> = {}): NeedLine => ({ id, space, text, priority: 'must', note: '', addedByClient: false, skipReason: '', ...change })

const waiting = (lines: NeedLine[], seen = 'v1'): ClientNeeds => ({ lines, awaiting: true, seen, confirmed: null })

const confirmed = (lines: NeedLine[], version = 1): ClientNeeds => ({
  lines, awaiting: false, seen: `confirmed-${version}`, confirmed: { version, lines, confirmedAt: '2026-12-22T03:00:00Z', confirmedBy: '王太太' },
})

function Harness({ needs }: { needs: ClientNeeds }) {
  const [shown, setShown] = useState(needs)
  return <NeedsView token="tok" needs={shown} onUpdated={(view: ShareView) => setShown(view.needs!)} />
}

type Reply = { status: number; body: unknown }

function stubServer(replies: { confirm: Reply; reload?: Reply }) {
  const sent: unknown[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'POST') {
        sent.push(JSON.parse(String(init.body)))
      }
      const { status, body } = init?.method === 'POST' ? replies.confirm : replies.reload!
      return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))
    }),
  )
  return sent
}

const typeName = () => fireEvent.change(screen.getByLabelText('您的姓名'), { target: { value: '王太太' } })

function addNeed(text: string) {
  fireEvent.click(screen.getByRole('button', { name: '＋ 補上沒列到的需求' }))
  fireEvent.click(screen.getByRole('button', { name: '陽台' }))
  fireEvent.change(screen.getByLabelText('還想要什麼'), { target: { value: text } })
}

describe('NeedsView', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => vi.unstubAllGlobals())

  it('sends the note, the added need and one still being typed together with the confirmation', async () => {
    const lines = [line(1, '客廳', '大收納櫃'), line(2, '主臥', '更衣室')]
    const sent = stubServer({ confirm: { status: 200, body: { kind: 'needs', needs: confirmed(lines) } } })
    render(<Harness needs={waiting(lines)} />)
    fireEvent.click(screen.getByRole('button', { name: '寫備註：客廳：大收納櫃' }))
    fireEvent.change(screen.getByLabelText('備註（大收納櫃）'), { target: { value: ' 要放吸塵器 ' } })
    addNeed('曬衣桿')
    fireEvent.click(screen.getByRole('button', { name: '加進清單' }))
    fireEvent.click(screen.getByRole('button', { name: /^拿掉：.*曬衣桿/ }))
    expect(screen.queryByRole('region', { name: '您要補充的' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /^復原「.*曬衣桿/ }))
    expect(screen.getByRole('button', { name: /^拿掉：.*曬衣桿/ })).toHaveFocus()
    addNeed('洗衣機移到陽台')
    typeName()
    fireEvent.click(screen.getByRole('button', { name: '照這份做，備註供參考' }))
    await waitFor(() => expect(screen.getByRole('heading', { name: '需求清單（第 1 版）' })).toBeTruthy())
    expect(sent).toEqual([{
      name: '王太太', seen: 'v1', notes: [{ id: 1, note: '要放吸塵器' }],
      added: [{ space: '陽台', text: '曬衣桿', priority: 'want' }, { space: '陽台', text: '洗衣機移到陽台', priority: 'want' }],
    }])
    expect(screen.queryByLabelText('您的姓名')).toBeNull()
    await waitFor(() => expect(localStorage.getItem('needReply:tok')).toBeNull())
  })

  it('shows what the designer changed when the confirmation is refused, and keeps what was typed', async () => {
    const reload = { kind: 'needs', needs: waiting([line(1, '客廳', '小收納櫃')], 'v2') }
    const sent = stubServer({ confirm: { status: 409, body: { message: '改過了' } }, reload: { status: 200, body: reload } })
    render(<Harness needs={waiting([line(1, '客廳', '大收納櫃'), line(2, '主臥', '更衣室')])} />)
    fireEvent.click(screen.getByRole('button', { name: '寫備註：客廳：大收納櫃' }))
    fireEvent.change(screen.getByLabelText('備註（大收納櫃）'), { target: { value: '要放吸塵器' } })
    fireEvent.click(screen.getByRole('button', { name: '寫備註：主臥：更衣室' }))
    fireEvent.change(screen.getByLabelText('備註（更衣室）'), { target: { value: '要有穿衣鏡' } })
    typeName()
    fireEvent.click(screen.getByRole('button', { name: '照這份做，備註供參考' }))
    const notice = await screen.findByRole('alert')
    expect(within(notice).getByText('設計師剛改過清單，所以還沒送出')).toBeTruthy()
    expect(within(notice).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['「客廳：大收納櫃」改成「小收納櫃」', '拿掉「主臥：更衣室」'])
    expect(notice.textContent).toContain('「主臥：更衣室」的備註「要有穿衣鏡」')
    expect(screen.getByLabelText('備註（小收納櫃）')).toHaveValue('要放吸塵器')
    fireEvent.click(screen.getByRole('button', { name: '照這份做，備註供參考' }))
    await waitFor(() => expect(sent).toHaveLength(2))
    expect(sent[1]).toMatchObject({ seen: 'v2', notes: [{ id: 1, note: '要放吸塵器' }] })
  })

  it('lets the client add to a confirmed list, but not send nothing', () => {
    render(<Harness needs={confirmed([line(1, '客廳', '投影機', { skipReason: '預算先留給廚房', note: '要 100 吋' })])} />)
    expect(screen.getByText('這次不做：預算先留給廚房')).toBeTruthy()
    expect(screen.getByText('您的備註：要 100 吋')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '想補充，或有地方要改' }))
    expect(screen.getByRole('button', { name: '送出補充' })).toBeDisabled()
    addNeed('曬衣桿')
    expect(screen.getByRole('button', { name: '送出補充 1 項' })).toBeEnabled()
  })

  it('lists what changed since the version the client confirmed', () => {
    render(<Harness needs={{ ...confirmed([line(1, '客廳', '大收納櫃')]), awaiting: true, lines: [line(1, '客廳', '大收納櫃'), line(3, '廚房', '洗碗機')] }} />)
    expect(screen.getByText('新增「廚房：洗碗機」')).toBeTruthy()
    expect(screen.getByText(/^上次確認的第 1 版/)).toBeTruthy()
  })

  it('lists what changed since the list the client last read, before anything was confirmed', () => {
    render(<Harness needs={{ ...waiting([line(1, '客廳', '大收納櫃'), line(3, '廚房', '洗碗機')]), previous: [line(1, '客廳', '大收納櫃')] }} />)
    expect(screen.getByText('您上次看過之後，設計師改了：')).toBeTruthy()
    expect(screen.getByText('新增「廚房：洗碗機」')).toBeTruthy()
    expect(screen.queryByText(/^上次確認的第/)).toBeNull()
  })
})
