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
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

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

  it('shows every invalid field at once beside the field', () => {
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)
    render(<ClientIntakeView token="tok" intake={{ ...blank, label: '' }} onUpdated={vi.fn()} />)
    const name = screen.getByLabelText('怎麼稱呼您')
    const area = screen.getByLabelText('室內坪數')
    const budget = screen.getByLabelText('裝修預算（萬元）')
    fireEvent.change(area, { target: { value: '三十坪' } })
    fireEvent.change(budget, { target: { value: '一百萬' } })
    fireEvent.click(screen.getByRole('button', { name: '送給設計師' }))

    expect(screen.getAllByRole('alert').map((alert) => alert.textContent)).toEqual([
      '請填寫怎麼稱呼您',
      '坪數請填數字，例如 28 或 28.5 坪',
      '預算請填數字，例如 120 萬或 1,200,000',
    ])
    expect(name).toHaveAttribute('aria-invalid', 'true')
    expect(area).toHaveAttribute('aria-invalid', 'true')
    expect(budget).toHaveAttribute('aria-describedby', screen.getByText(/預算請填數字/).id)
    expect(fetchSpy).not.toHaveBeenCalled()

    fireEvent.change(area, { target: { value: '28.5 坪' } })
    expect(area).not.toHaveAttribute('aria-invalid')
    expect(screen.getAllByRole('alert')).toHaveLength(2)
  })

  it('accepts 坪 and 萬 written in the answers and remembers the name on this device', async () => {
    const bodies: { areaPing: number; budget: number }[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        bodies.push(JSON.parse(String(init?.body)))
        return jsonResponse({ kind: 'client_intake', intake: { ...blank, contactName: '王美麗', submittedAt: '2026-12-02T01:00:00Z' } })
      }),
    )
    const onUpdated = vi.fn()
    render(<ClientIntakeView token="tok" intake={blank} onUpdated={onUpdated} />)
    fireEvent.change(screen.getByLabelText('怎麼稱呼您'), { target: { value: '王美麗' } })
    fireEvent.change(screen.getByLabelText('室內坪數'), { target: { value: '28坪' } })
    fireEvent.change(screen.getByLabelText('裝修預算（萬元）'), { target: { value: '1,200,000' } })
    expect(screen.getByText('約 NT$ 1,200,000')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '送給設計師' }))

    await vi.waitFor(() => expect(onUpdated).toHaveBeenCalled())
    expect(bodies[0]).toMatchObject({ areaPing: 28, budget: 1200000 })
    expect(localStorage.getItem('shareSignerLastClient')).toBe('王美麗')
  })

  it('prefills the name this device used on other links before the designer label', () => {
    localStorage.setItem('shareSignerLastClient', '王美麗')
    render(<ClientIntakeView token="tok" intake={blank} onUpdated={vi.fn()} />)
    expect(screen.getByLabelText('怎麼稱呼您')).toHaveValue('王美麗')
  })

  it('shows answers read-only once the designer made a case', () => {
    render(<ClientIntakeView token="tok" intake={{ ...blank, contactName: '王小姐', submittedAt: '2026-12-02T01:00:00Z', locked: true }} onUpdated={vi.fn()} />)
    expect(screen.getByText(/設計師已經收到並依這份需求建立案件/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '修改內容' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '送給設計師' })).not.toBeInTheDocument()
  })
})
