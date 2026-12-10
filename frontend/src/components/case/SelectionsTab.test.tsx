import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case, Selection } from '../../api/types.ts'
import SelectionsTab from './SelectionsTab.tsx'

const caseData = { id: 7, name: '陳宅' } as Case

const confirmed: Selection = {
  id: 1,
  caseId: 7,
  location: '主臥',
  item: '牆面漆',
  spec: '得利 A986 雲霧白',
  note: '',
  photoIds: [],
  status: 'confirmed',
  confirmedAt: '2026-12-09T04:00:00Z',
  confirmedBy: '陳小姐',
  createdAt: '2026-12-08T04:00:00Z',
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

describe('SelectionsTab', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('adds a selection and keeps confirmed ones locked', async () => {
    let list: Selection[] = [confirmed]
    const fetchMock = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'POST') {
        const body = JSON.parse(String(init.body))
        expect(body).toEqual({ location: '客浴', item: '地磚', spec: '冠軍 60x60 霧面灰', note: '', photoIds: [] })
        const created: Selection = { ...confirmed, ...body, id: 2, status: 'draft', confirmedAt: null, confirmedBy: '' }
        list = [created, ...list]
        return Promise.resolve(jsonResponse(created, 201))
      }
      return Promise.resolve(jsonResponse(list))
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<SelectionsTab caseData={caseData} />)

    const locked = (await screen.findByText('主臥・牆面漆')).closest('li') as HTMLElement
    expect(within(locked).getByText(/陳小姐 於/)).toBeTruthy()
    expect(within(locked).queryByRole('button', { name: '編輯' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: '＋ 新增選材' }))
    fireEvent.change(screen.getByLabelText('位置'), { target: { value: '客浴' } })
    fireEvent.change(screen.getByLabelText('項目'), { target: { value: '地磚' } })
    const submit = screen.getByRole('button', { name: '加入選材' }) as HTMLButtonElement
    expect(submit.disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('品牌、型號或色號'), { target: { value: '冠軍 60x60 霧面灰' } })
    fireEvent.click(submit)

    const added = (await screen.findByText('客浴・地磚')).closest('li') as HTMLElement
    expect(within(added).getByText('待確認')).toBeTruthy()
    expect(screen.getByText(/目前有 1 項待業主確認/)).toBeTruthy()
  })
})
