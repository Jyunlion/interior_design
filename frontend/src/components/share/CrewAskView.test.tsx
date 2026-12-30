import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { VisitAskSheet } from '../../api/types.ts'
import CrewAskView from './CrewAskView.tsx'

const sheet: VisitAskSheet = { state: 'open', trade: '水電', crewName: '阿明', location: '台北市信義區', startsOn: '2026-12-28', endsOn: '2026-12-30', answer: '', answerStartsOn: '', answerEndsOn: '', note: '', answeredAt: null }

let sent: unknown[]
const onUpdated = vi.fn()

describe('CrewAskView', () => {
  beforeEach(() => {
    sent = []
    onUpdated.mockClear()
    vi.stubGlobal('fetch', vi.fn((_: RequestInfo | URL, init?: RequestInit) => {
      sent.push(JSON.parse(String(init?.body)))
      return Promise.resolve(Response.json({ kind: 'crew_ask' }))
    }))
  })
  afterEach(() => vi.unstubAllGlobals())

  it('answers with one tap', async () => {
    const { container } = render(<CrewAskView token="tok" sheet={sheet} onUpdated={onUpdated} />)
    const days = container.querySelector('.crew-ask__days')
    expect(days).toHaveTextContent('12/28（一）～12/30（三）')
    expect([...days!.querySelectorAll('.no-break')].map((day) => day.textContent)).toEqual(['12/28（一）', '12/30（三）'])
    fireEvent.click(screen.getByRole('button', { name: '可以' }))
    await waitFor(() => expect(onUpdated).toHaveBeenCalled())
    expect(sent).toEqual([{ answer: 'yes', startsOn: '', note: '' }])
  })

  it('marks the days the crew already works elsewhere and names the ones that clash', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-26T02:00:00Z') })
    render(<CrewAskView token="tok" sheet={{ ...sheet, bookedDays: ['2026-12-29', '2026-12-30', '2026-12-31', '2027-01-02'] }} onUpdated={onUpdated} />)
    expect(screen.getByText('12/29（二）～12/30（三）您已經排了別的案子')).toBeInTheDocument()
    const tape = screen.getByRole('region', { name: '這次和您已經排的日子' })
    expect(within(tape).getAllByRole('listitem').map((lane) => lane.textContent)).toEqual(['這次：12/28（一）～12/30（三）', '您已經排的：12/29（二）～12/31（四）、1/2（六）'])
    expect(tape.querySelectorAll('.visit-tape__cell--clash')).toHaveLength(2)
    vi.useRealTimers()
  })

  it('asks for the day before it offers another one', async () => {
    render(<CrewAskView token="tok" sheet={sheet} onUpdated={onUpdated} />)
    fireEvent.click(screen.getByRole('button', { name: '可以，但要改到…' }))
    fireEvent.click(screen.getByRole('button', { name: '送出' }))
    expect(screen.getByText('請先選可以進場的日期')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('哪天可以開始'), { target: { value: '2027-01-04' } })
    fireEvent.change(screen.getByLabelText('想補充的話（選填）'), { target: { value: '早上到' } })
    fireEvent.click(screen.getByRole('button', { name: '送出' }))
    await waitFor(() => expect(sent).toEqual([{ answer: 'other_dates', startsOn: '2027-01-04', note: '早上到' }]))
  })

  it('offers later days in one tap and keeps the date input', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-27T17:00:00Z') })
    render(<CrewAskView token="tok" sheet={{ ...sheet, startsOn: '2026-12-29', laterDays: ['2026-12-30', '2026-12-31', '2027-01-02', '2027-01-04'] }} onUpdated={onUpdated} />)
    fireEvent.click(screen.getByRole('button', { name: '可以，但要改到…' }))
    expect(screen.getByText('原訂 12/29（二），改到')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '下週一 1/4（一）' }))
    expect(screen.getByLabelText('哪天可以開始')).toHaveValue('2027-01-04')
    fireEvent.click(screen.getByRole('button', { name: '晚 3 天 1/2（六）' }))
    expect(screen.getByRole('button', { name: '晚 3 天 1/2（六）' })).toHaveAttribute('aria-pressed', 'true')
    vi.useRealTimers()
    fireEvent.click(screen.getByRole('button', { name: '送出' }))
    await waitFor(() => expect(sent).toEqual([{ answer: 'other_dates', startsOn: '2027-01-02', note: '' }]))
  })

  it.each([
    ['chosen', '就麻煩您了'],
    ['filled', '這次已經找到人了，謝謝您'],
    ['changed', '日期有改'],
    ['off', '這次先不進場了'],
    ['over', '日期已經過了'],
  ] as const)('closes politely when %s', (state, text) => {
    render(<CrewAskView token="tok" sheet={{ ...sheet, state }} onUpdated={onUpdated} />)
    expect(screen.getByRole('status')).toHaveTextContent(text)
    expect(screen.queryByRole('button')).toBeNull()
  })
})
