import { fireEvent, render, screen } from '@testing-library/react'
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
    expect(screen.getByText('還有 1 項要從選項中選一個。')).toBeTruthy()

    fireEvent.click(screen.getByRole('radio', { name: /選項 B/ }))
    expect(confirm).not.toBeDisabled()
    fireEvent.click(confirm)
    await vi.waitFor(() => expect(onUpdated).toHaveBeenCalled())
    expect(body).toEqual({ name: '林先生', choices: [3] })
  })
})
