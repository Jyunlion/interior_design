import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ClientIntakeForm } from '../../api/types.ts'
import ClientIntakeView from './ClientIntakeView.tsx'

const blank: ClientIntakeForm = {
  label: '王小姐',
  contactName: '',
  phone: '',
  address: '',
  areaPing: 0,
  budget: 0,
  houseType: '',
  spaces: '',
  finishBy: '',
  photoIds: [],
  submittedAt: null,
  locked: false,
}

function jsonResponse(body: unknown) {
  return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
}

describe('ClientIntakeView', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('says only the name is required', () => {
    render(<ClientIntakeView token="tok" intake={blank} onUpdated={vi.fn()} />)
    expect(screen.getByText('見面前先讓設計師了解您的需求。除了稱呼，其他都可以先不填，之後還能再改。')).toBeInTheDocument()
  })

  it('submits answers with the budget in NT$', async () => {
    const bodies: unknown[] = []
    const submitted = { ...blank, contactName: '王小姐', budget: 1500000, houseType: 'old', submittedAt: '2026-12-02T01:00:00Z' }
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        bodies.push(JSON.parse(String(init?.body)))
        return jsonResponse({ kind: 'client_intake', intake: submitted })
      }),
    )
    const onUpdated = vi.fn()
    render(<ClientIntakeView token="tok" intake={blank} onUpdated={onUpdated} />)

    expect(screen.getByLabelText('怎麼稱呼您')).toHaveValue('王小姐')
    fireEvent.click(screen.getByRole('button', { name: '老屋翻新' }))
    fireEvent.change(screen.getByLabelText('裝修預算（萬元）'), { target: { value: '150' } })
    fireEvent.change(screen.getByLabelText('室內坪數'), { target: { value: '28' } })
    fireEvent.click(screen.getByRole('button', { name: '送給設計師' }))

    await vi.waitFor(() => expect(onUpdated).toHaveBeenCalled())
    expect(bodies[0]).toEqual({
      contactName: '王小姐',
      phone: '',
      address: '',
      areaPing: 28,
      budget: 1500000,
      houseType: 'old',
      spaces: '',
      finishBy: '',
      photoIds: [],
    })
    expect(await screen.findByText(/已送給設計師/)).toBeInTheDocument()
  })

  it('rejects a budget that is not a number', () => {
    render(<ClientIntakeView token="tok" intake={blank} onUpdated={vi.fn()} />)
    fireEvent.change(screen.getByLabelText('裝修預算（萬元）'), { target: { value: '一百萬' } })
    fireEvent.click(screen.getByRole('button', { name: '送給設計師' }))
    expect(screen.getByText('預算請只填數字（萬元），例如 150')).toBeInTheDocument()
  })

  it('shows answers read-only once the designer made a case', () => {
    render(<ClientIntakeView token="tok" intake={{ ...blank, contactName: '王小姐', submittedAt: '2026-12-02T01:00:00Z', locked: true }} onUpdated={vi.fn()} />)
    expect(screen.getByText(/設計師已經收到並依這份需求建立案件/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '修改內容' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '送給設計師' })).not.toBeInTheDocument()
  })
})
