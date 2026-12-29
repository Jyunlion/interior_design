import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CabinetLine, ClientCabinets, ListAsk, ShareView } from '../../api/types.ts'
import CabinetsView from './CabinetsView.tsx'

const shoes: CabinetLine = { id: 1, space: '玄關', name: '鞋櫃', kind: '系統櫃', form: '高櫃', widthCm: 120, depthCm: 40, heightCm: null, toCeiling: true, door: '平光白', board: 'E1 塑合板', hardware: '', interior: '', note: '', clientNote: '', addedByClient: false }

const ask = (change: Partial<ListAsk<CabinetLine>>): ListAsk<CabinetLine> => ({ message: '', lines: [shoes], lineIds: [], askedAt: '2026-12-22T03:00:00Z', askedBy: '王太太', answered: false, ...change })

function stubAsk(change: Partial<ListAsk<CabinetLine>>) {
  const sent: { url: string; body: unknown }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      sent.push({ url: String(input), body: JSON.parse(String(init?.body)) })
      return Promise.resolve(new Response(JSON.stringify({ kind: 'cabinets', cabinets: { lines: [shoes], awaiting: true, seen: 'c1', confirmed: null, ask: ask(change) } }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    }),
  )
  return sent
}

function Harness({ cabinets }: { cabinets: ClientCabinets }) {
  const [shown, setShown] = useState(cabinets)
  return <CabinetsView token="tok" cabinets={shown} onUpdated={(view: ShareView) => setShown(view.cabinets!)} />
}

describe('CabinetsView', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => vi.unstubAllGlobals())

  it('says in plain words what a cabinet holds, only where it can be estimated', () => {
    const wardrobe: CabinetLine = { ...shoes, id: 2, space: '主臥', name: '衣櫃', widthCm: 180, depthCm: 60, holds: 'hanging' }
    render(<Harness cabinets={{ lines: [{ ...shoes, holds: 'shoes' }, wardrobe, { ...wardrobe, id: 3, name: '高櫃', holds: undefined }, { ...wardrobe, id: 4, name: '矮櫃', widthCm: null }], awaiting: true, seen: 'v1', confirmed: null }} />)
    expect(screen.getAllByText('放得下：').map((label) => label.parentElement?.textContent)).toEqual(['放得下：約 55 雙鞋（照尺寸估的）', '放得下：約 85 件吊掛的衣服、6 床棉被（照尺寸估的）'])
  })

  it('sends a note and a wished cabinet with the confirmation', async () => {
    const sent: unknown[] = []
    const confirmed = { version: 1, lines: [shoes], confirmedAt: '2026-12-22T03:00:00Z', confirmedBy: '王太太' }
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        sent.push(JSON.parse(String(init?.body)))
        return Promise.resolve(new Response(JSON.stringify({ kind: 'cabinets', cabinets: { lines: [shoes], awaiting: false, seen: 'c1', confirmed } }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    render(<Harness cabinets={{ lines: [shoes], awaiting: true, seen: 'v1', confirmed: null }} />)
    expect(within(screen.getByRole('region', { name: '玄關' })).getByText('寬 120 × 深 40 cm × 高到頂')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '寫備註：玄關：鞋櫃' }))
    fireEvent.change(screen.getByLabelText('備註（鞋櫃）'), { target: { value: '想放安全帽' } })
    fireEvent.click(screen.getByRole('button', { name: '＋ 想多做一個櫃子' }))
    fireEvent.change(screen.getByLabelText('想做什麼櫃子、收什麼'), { target: { value: '行李箱高櫃' } })
    fireEvent.change(screen.getByLabelText('您的姓名'), { target: { value: '王太太' } })
    fireEvent.click(screen.getByRole('button', { name: '照這份做，備註供參考' }))
    await waitFor(() => expect(screen.getByRole('heading', { name: '櫃體表（第 1 版）' })).toBeInTheDocument())
    expect(sent).toEqual([{ name: '王太太', seen: 'v1', notes: [{ id: 1, note: '想放安全帽' }], added: [{ space: '全室', name: '行李箱高櫃' }] }])
  })

  it('sends the list back without agreeing when a note says something is wrong', async () => {
    const sent = stubAsk({ message: '', lineIds: [1] })
    render(<Harness cabinets={{ lines: [shoes], awaiting: true, seen: 'v1', confirmed: null }} />)
    fireEvent.click(screen.getByRole('button', { name: '寫備註：玄關：鞋櫃' }))
    fireEvent.change(screen.getByLabelText('備註（鞋櫃）'), { target: { value: '太寬，門會打到' } })
    expect(screen.getByText('您寫了 1 項備註，請選一個：')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /確認/ })).toBeNull()
    fireEvent.change(screen.getByLabelText('您的姓名'), { target: { value: '王太太' } })
    fireEvent.click(screen.getByRole('button', { name: '這份還要改，請設計師修改' }))
    const result = await screen.findByRole('status')
    expect(result).toHaveTextContent('已請設計師修改，這份還沒確認')
    expect(result).toHaveTextContent('師傅不會照這份做')
    expect(sent).toEqual([{ url: '/api/share/tok/cabinets-ask-change', body: { name: '王太太', message: '', seen: 'v1', notes: [{ id: 1, note: '太寬，門會打到' }], added: [] } }])
    expect(screen.getByRole('heading', { name: '櫃體表' })).toBeInTheDocument()
    expect(screen.queryByLabelText('您的姓名')).toBeNull()
  })

  it('asks what to change when the client wrote no note', async () => {
    const sent = stubAsk({ message: '電視櫃太長', lineIds: [] })
    render(<Harness cabinets={{ lines: [shoes], awaiting: true, seen: 'v1', confirmed: null }} />)
    fireEvent.change(screen.getByLabelText('您的姓名'), { target: { value: '王太太' } })
    fireEvent.click(screen.getByRole('button', { name: '這份還要改，請設計師修改' }))
    expect(screen.queryByRole('button', { name: '確認這份櫃體表' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '送出，請設計師修改' }))
    expect(screen.getByText('請寫下哪裡要改')).toBeInTheDocument()
    expect(sent).toHaveLength(0)
    fireEvent.change(screen.getByLabelText('哪裡要改'), { target: { value: ' 電視櫃太長 ' } })
    fireEvent.click(screen.getByRole('button', { name: '送出，請設計師修改' }))
    expect(await screen.findByRole('status')).toHaveTextContent('您寫的：電視櫃太長')
    expect(sent[0]).toMatchObject({ body: { message: '電視櫃太長', notes: [], added: [] } })
  })

  it('lets the client confirm after all once the designer was asked', () => {
    render(<Harness cabinets={{ lines: [shoes], awaiting: true, seen: 'v1', confirmed: null, ask: ask({ message: '太寬' }) }} />)
    fireEvent.click(screen.getByRole('button', { name: '想再補充，或改成確認' }))
    expect(screen.getByRole('button', { name: '確認這份櫃體表' })).toBeEnabled()
  })

  it('shows what changed since the client asked for a change', () => {
    render(<Harness cabinets={{ lines: [{ ...shoes, widthCm: 90 }], awaiting: true, seen: 'v2', confirmed: null, ask: ask({ message: '太寬', answered: true }) }} />)
    const notice = screen.getByRole('region', { name: '設計師的修改' })
    expect(notice).toHaveTextContent('您請設計師修改（太寬）之後，設計師改了：')
    expect(notice).toHaveTextContent('「玄關：鞋櫃」尺寸「寬 120 × 深 40 cm × 高到頂」改成「寬 90 × 深 40 cm × 高到頂」')
    expect(screen.getByRole('button', { name: '確認這份櫃體表' })).toBeEnabled()
  })

  it('says so when the designer sent the list again without changing it', () => {
    render(<Harness cabinets={{ lines: [shoes], awaiting: true, seen: 'v2', confirmed: null, ask: ask({ message: '太寬', answered: true }) }} />)
    expect(screen.getByRole('region', { name: '設計師的修改' })).toHaveTextContent('設計師看過了，這份內容沒有改。')
    expect(decodeURIComponent(screen.getByRole('link', { name: '還有疑問，用 LINE 問設計師' }).getAttribute('href') ?? '')).toContain('，想請問：')
  })

  it('says what the designer changed since the last confirmation', () => {
    const confirmed = { version: 1, lines: [shoes], confirmedAt: '2026-12-22T03:00:00Z', confirmedBy: '王太太' }
    render(<Harness cabinets={{ lines: [{ ...shoes, widthCm: 150 }], awaiting: true, seen: 'v2', confirmed }} />)
    expect(screen.getByText('「玄關：鞋櫃」尺寸「寬 120 × 深 40 cm × 高到頂」改成「寬 150 × 深 40 cm × 高到頂」')).toBeInTheDocument()
  })
})
