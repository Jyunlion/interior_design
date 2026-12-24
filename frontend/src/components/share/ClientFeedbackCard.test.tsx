import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ShareFeedback } from '../../api/types.ts'
import ClientFeedbackCard from './ClientFeedbackCard.tsx'

const waiting: ShareFeedback = { submitted: false, rating: 0, comment: '', displayName: '', consentPhotos: false, consentQuote: false, submittedAt: null, editableUntil: null, editable: false }
const submitted: ShareFeedback = {
  submitted: true,
  rating: 5,
  comment: '收尾很乾淨',
  displayName: '王小姐',
  consentPhotos: true,
  consentQuote: false,
  submittedAt: '2026-12-19T02:00:00Z',
  editableUntil: '2026-12-26T02:00:00Z',
  editable: true,
}

describe('ClientFeedbackCard', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('renders nothing before acceptance', () => {
    const { container } = render(<ClientFeedbackCard token="t" feedback={null} onUpdated={() => undefined} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('needs a rating, then submits stars, comment, name and both consents separately', async () => {
    const view = { kind: 'progress' }
    const fetchMock = vi.fn(() => Promise.resolve(new Response(JSON.stringify(view), { status: 200, headers: { 'Content-Type': 'application/json' } })))
    vi.stubGlobal('fetch', fetchMock)
    const onUpdated = vi.fn()
    render(<ClientFeedbackCard token="tok" feedback={waiting} onUpdated={onUpdated} />)

    const card = screen.getByRole('region', { name: '完工回饋' })
    const submit = within(card).getByRole('button', { name: '送出回饋' })
    expect(submit).toBeDisabled()
    fireEvent.click(within(card).getByRole('button', { name: '4 星' }))
    expect(within(card).getByRole('button', { name: '4 星' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(card).getByText('4 星・滿意')).toBeInTheDocument()
    fireEvent.change(within(card).getByLabelText('想對我們說的話（選填）'), { target: { value: ' 工班很準時 ' } })
    expect(within(card).getByText('7／500 字')).toBeInTheDocument()
    fireEvent.change(within(card).getByLabelText('引用時怎麼稱呼您（選填）'), { target: { value: '陳先生' } })
    fireEvent.click(within(card).getByLabelText('同意設計師公開完工照片與前後對照照片（不含地址與姓名）作為作品'))
    fireEvent.click(submit)

    await vi.waitFor(() => expect(onUpdated).toHaveBeenCalledWith(view))
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/share/tok/feedback')
    expect(JSON.parse(String(init.body))).toEqual({ rating: 4, comment: '工班很準時', displayName: '陳先生', consentPhotos: true, consentQuote: false })
  })

  it('shows the submitted feedback and lets the client edit it within the window', () => {
    render(<ClientFeedbackCard token="tok" feedback={submitted} onUpdated={() => undefined} />)
    const card = screen.getByRole('region', { name: '完工回饋' })
    expect(within(card).getByText('收尾很乾淨')).toBeInTheDocument()
    expect(within(card).getByText('公開作品照片：同意・引用回饋文字：未同意')).toBeInTheDocument()
    expect(within(card).getByText('可修改到 12/26（六）')).toBeInTheDocument()

    fireEvent.click(within(card).getByRole('button', { name: '修改回饋' }))
    expect(within(card).getByRole('button', { name: '5 星' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(card).getByLabelText('想對我們說的話（選填）')).toHaveValue('收尾很乾淨')
    expect(within(card).getByLabelText('同意引用我的回饋文字')).not.toBeChecked()
    fireEvent.click(within(card).getByRole('button', { name: '取消' }))
    expect(within(card).getByRole('button', { name: '修改回饋' })).toBeInTheDocument()
  })

  it('is read-only after the edit window', () => {
    render(<ClientFeedbackCard token="tok" feedback={{ ...submitted, editable: false }} onUpdated={() => undefined} />)
    expect(screen.queryByRole('button', { name: '修改回饋' })).not.toBeInTheDocument()
    expect(screen.getByText('已超過修改期限，想更改請直接跟設計師說。')).toBeInTheDocument()
  })
})
