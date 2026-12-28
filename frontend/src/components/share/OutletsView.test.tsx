import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ClientOutlets, OutletLine, ShareView } from '../../api/types.ts'
import OutletsView from './OutletsView.tsx'

const line = (id: number, space: string, change: Partial<OutletLine> = {}): OutletLine => ({ id, space, kind: '雙插', quantity: 2, heightCm: 30, purpose: '', note: '', clientNote: '', addedByClient: false, ...change })

const waiting = (lines: OutletLine[], seen = 'v1'): ClientOutlets => ({ lines, awaiting: true, seen, confirmed: null })

function Harness({ outlets }: { outlets: ClientOutlets }) {
  const [shown, setShown] = useState(outlets)
  return <OutletsView token="tok" outlets={shown} onUpdated={(view: ShareView) => setShown(view.outlets!)} />
}

function stubServer(post: { status: number; body: unknown }, reload?: unknown) {
  const sent: unknown[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'POST') {
        sent.push(JSON.parse(String(init.body)))
      }
      const { status, body } = init?.method === 'POST' ? post : { status: 200, body: reload }
      return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))
    }),
  )
  return sent
}

function fillReply(confirm = '照這份做，備註供參考') {
  fireEvent.click(screen.getByRole('button', { name: '寫備註：主臥：雙插（床頭）' }))
  fireEvent.change(screen.getByLabelText('備註（床頭）'), { target: { value: '想再高一點' } })
  fireEvent.click(screen.getByRole('button', { name: '＋ 想多裝一個' }))
  fireEvent.click(screen.getByRole('button', { name: '餐廳' }))
  fireEvent.change(screen.getByLabelText('想在哪裡多裝、用來做什麼'), { target: { value: '餐桌下的電磁爐' } })
  fireEvent.change(screen.getByLabelText('您的姓名'), { target: { value: '王太太' } })
  fireEvent.click(screen.getByRole('button', { name: confirm }))
}

describe('OutletsView', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => vi.unstubAllGlobals())

  it('shows quantity, height and purpose per space, and sends notes and requests with the confirmation', async () => {
    const lines = [line(1, '主臥', { heightCm: 60, purpose: '床頭', note: '面板用黑色' }), line(2, '廚房', { kind: '專用迴路', quantity: 1, heightCm: null })]
    const sent = stubServer({ status: 200, body: { kind: 'outlets', outlets: { lines, awaiting: false, seen: 'c1', confirmed: { version: 1, lines, confirmedAt: '2026-12-22T03:00:00Z', confirmedBy: '王太太' } } } })
    render(<Harness outlets={waiting(lines)} />)
    const bedroom = screen.getByRole('region', { name: '主臥' })
    for (const text of ['雙插 ×2', '離地 60 cm', '床頭', '備註：面板用黑色']) {
      expect(within(bedroom).getByText(text)).toBeTruthy()
    }
    expect(within(screen.getByRole('region', { name: '廚房' })).getByText('高度未定')).toBeTruthy()
    fillReply('照定好的 1 項做，備註供參考')
    await waitFor(() => expect(screen.getByRole('heading', { name: '開關插座表（第 1 版）' })).toBeTruthy())
    expect(sent).toEqual([{ name: '王太太', seen: 'v1', notes: [{ id: 1, note: '想再高一點' }], added: [{ space: '餐廳', purpose: '餐桌下的電磁爐' }] }])
  })

  it('shows the designer a version not sent yet without a way to confirm it', () => {
    render(<Harness outlets={{ ...waiting([line(1, '主臥')]), unsent: true }} />)
    expect(screen.getByText(/^預覽：這一版還沒傳給業主/)).toBeTruthy()
    expect(screen.queryByLabelText('您的姓名')).toBeNull()
    expect(screen.queryByRole('button', { name: /寫備註/ })).toBeNull()
  })

  it('refuses a stale confirmation, says what changed and keeps what was typed', async () => {
    const lines = [line(1, '主臥', { heightCm: 60, purpose: '床頭' })]
    stubServer({ status: 409, body: { error: { code: 'content_changed', message: '清單剛更新' } } }, { kind: 'outlets', outlets: waiting([{ ...lines[0], quantity: 1 }], 'v2') })
    render(<Harness outlets={waiting(lines)} />)
    fillReply()
    const refused = await screen.findByRole('alert')
    expect(refused.textContent).toContain('「主臥：雙插（床頭）」數量 2 改成 1')
    expect(screen.getByDisplayValue('想再高一點')).toBeTruthy()
    expect(screen.getByDisplayValue('餐桌下的電磁爐')).toBeTruthy()
  })

  const longList = ['客廳', '主臥', '廚房'].flatMap((space, room) => Array.from({ length: 5 }, (_, index) => line(room * 10 + index + 1, space, { purpose: `用途${index + 1}` })))
  const room = (name: RegExp) => screen.getByRole('button', { name })

  it('goes through a long first version room by room, and says which rooms were not opened', () => {
    const shown = render(<Harness outlets={waiting(longList)} />)
    expect(room(/^客廳 5 項/)).toHaveAttribute('aria-expanded', 'true')
    expect(room(/^主臥 5 項/)).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByRole('button', { name: '確認這份開關插座表' })).toBeEnabled()
    expect(screen.getByRole('button', { name: '確認這份開關插座表' })).toHaveAccessibleDescription('還有 2 間沒打開看過：主臥、廚房')
    fireEvent.click(screen.getByRole('button', { name: '這間看過了，看主臥' }))
    expect(room(/^客廳 5 項.*看過/)).toHaveAttribute('aria-expanded', 'false')
    expect(room(/^主臥/)).toHaveFocus()
    expect(screen.getByText('共 3 間，看過 2 間')).toBeInTheDocument()
    shown.unmount()
    render(<Harness outlets={waiting(longList)} />)
    expect(room(/^廚房/)).toHaveAttribute('aria-expanded', 'true')
    expect(screen.queryByText(/沒打開看過/)).toBeNull()
  })

  it('opens every room on request, and the rooms left out from the reply', () => {
    render(<Harness outlets={waiting(longList)} />)
    fireEvent.click(screen.getByRole('button', { name: '打開來看' }))
    expect(room(/^主臥/)).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: '全部收合' }))
    expect(screen.queryByRole('button', { name: /^寫備註/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '全部展開' }))
    expect(screen.getAllByRole('button', { name: /^寫備註/ })).toHaveLength(15)
  })

  it('opens and marks only the changed rooms of a new version', () => {
    const before = [line(1, '主臥'), line(2, '廚房')]
    render(<Harness outlets={{ ...waiting([line(1, '主臥'), line(2, '廚房', { heightCm: 95 }), line(3, '廚房', { kind: '網路' })], 'v2'), confirmed: { version: 1, lines: before, confirmedAt: '2026-12-22T03:00:00Z', confirmedBy: '王太太' } }} />)
    expect(room(/^主臥 1 項 沒有改/)).toHaveAttribute('aria-expanded', 'false')
    expect(room(/^廚房 2 項 改了 2 項/)).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('改過')).toBeInTheDocument()
    expect(screen.getByText('新加的')).toBeInTheDocument()
    expect(screen.queryByText(/沒打開看過/)).toBeNull()
  })

  it('keeps a note on its row after the field is closed and after coming back', () => {
    const shown = render(<Harness outlets={waiting(longList)} />)
    const row = screen.getByRole('button', { name: '寫備註：客廳：雙插（用途1）' })
    fireEvent.click(row)
    expect(screen.getByLabelText('備註（用途1）')).toHaveFocus()
    fireEvent.change(screen.getByLabelText('備註（用途1）'), { target: { value: '想高一點' } })
    fireEvent.click(row)
    expect(screen.queryByLabelText('備註（用途1）')).toBeNull()
    expect(screen.getByText('您的備註（還沒送出）：想高一點')).toBeInTheDocument()
    shown.unmount()
    render(<Harness outlets={waiting(longList)} />)
    expect(room(/^客廳 5 項 備註 1/)).toHaveAttribute('aria-expanded', 'true')
    fireEvent.click(screen.getByRole('button', { name: '修改備註：客廳：雙插（用途1）' }))
    expect(screen.getByLabelText('備註（用途1）')).toHaveValue('想高一點')
  })
})
