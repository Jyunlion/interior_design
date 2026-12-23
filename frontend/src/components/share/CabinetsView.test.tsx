import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CabinetLine, ClientCabinets, ShareView } from '../../api/types.ts'
import CabinetsView from './CabinetsView.tsx'

const shoes: CabinetLine = { id: 1, space: '玄關', name: '鞋櫃', kind: '系統櫃', form: '高櫃', widthCm: 120, depthCm: 40, heightCm: null, toCeiling: true, door: '平光白', board: 'E1 塑合板', hardware: '', interior: '', note: '', clientNote: '', addedByClient: false }

function Harness({ cabinets }: { cabinets: ClientCabinets }) {
  const [shown, setShown] = useState(cabinets)
  return <CabinetsView token="tok" cabinets={shown} onUpdated={(view: ShareView) => setShown(view.cabinets!)} />
}

describe('CabinetsView', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => vi.unstubAllGlobals())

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
    fireEvent.click(screen.getByRole('button', { name: '確認清單，並送出補充 2 項' }))
    await waitFor(() => expect(screen.getByRole('heading', { name: '櫃體表（第 1 版）' })).toBeInTheDocument())
    expect(sent).toEqual([{ name: '王太太', seen: 'v1', notes: [{ id: 1, note: '想放安全帽' }], added: [{ space: '全室', name: '行李箱高櫃' }] }])
  })

  it('says what the designer changed since the last confirmation', () => {
    const confirmed = { version: 1, lines: [shoes], confirmedAt: '2026-12-22T03:00:00Z', confirmedBy: '王太太' }
    render(<Harness cabinets={{ lines: [{ ...shoes, widthCm: 150 }], awaiting: true, seen: 'v2', confirmed }} />)
    expect(screen.getByText('「玄關：鞋櫃」尺寸「寬 120 × 深 40 cm × 高到頂」改成「寬 150 × 深 40 cm × 高到頂」')).toBeInTheDocument()
  })
})
