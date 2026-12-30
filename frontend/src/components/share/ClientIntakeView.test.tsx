import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ClientIntakeForm, ClientIntakeInput } from '../../api/types.ts'
import { emptyLifestyle } from '../../lib/intakeLifestyle.ts'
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
  lifestyle: emptyLifestyle,
  photoIds: [],
  referencePhotoIds: [],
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
    expect(screen.getByText('只有稱呼必填，其他可以先空著，之後還能再改。')).toBeInTheDocument()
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
      areaText: '',
      budget: 1500000,
      budgetText: '',
      houseType: 'old',
      spaces: '',
      finishBy: '',
      lifestyle: emptyLifestyle,
      photoIds: [],
      referencePhotoIds: [],
    })
    expect(await screen.findByText(/已送給設計師/)).toBeInTheDocument()
  })

  it('sends a tapped area and budget as ranges, the finish month and the wanted rooms', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-30T02:00:00Z'), toFake: ['Date'] })
    const bodies: ClientIntakeInput[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        bodies.push(JSON.parse(String(init?.body)))
        return jsonResponse({ kind: 'client_intake', intake: { ...blank, submittedAt: '2026-12-02T01:00:00Z' } })
      }),
    )
    render(<ClientIntakeView token="tok" intake={blank} onUpdated={vi.fn()} />)
    for (const name of ['20-30 坪', '100-150 萬', '6 個月內', '主臥', '更衣室', '書房']) {
      fireEvent.click(screen.getByRole('button', { name }))
    }
    fireEvent.click(screen.getByRole('button', { name: '書房' }))
    expect(screen.getByRole('button', { name: '20-30 坪' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByLabelText('室內坪數')).toHaveValue('')
    expect(screen.getByLabelText('完工月份')).toHaveValue('2027-06')
    fireEvent.click(screen.getByRole('button', { name: '送給設計師' }))
    await vi.waitFor(() => expect(bodies).toHaveLength(1))
    expect(bodies[0]).toMatchObject({ areaPing: 0, areaText: '20-30 坪', budget: 1500000, budgetText: '100-150 萬', finishBy: '2027-06' })
    expect(bodies[0].lifestyle.rooms).toEqual(['master', 'closet'])
    vi.useRealTimers()
  })

  it('typing an exact area replaces the tapped range', () => {
    render(<ClientIntakeView token="tok" intake={{ ...blank, areaText: '30-40 坪' }} onUpdated={vi.fn()} />)
    expect(screen.getByRole('button', { name: '30-40 坪' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.change(screen.getByLabelText('室內坪數'), { target: { value: '32' } })
    expect(screen.getByRole('button', { name: '30-40 坪' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByLabelText('室內坪數')).toHaveValue('32')
  })

  it('sends the tapped household, habits and styles from the optional part', async () => {
    const bodies: { lifestyle: unknown }[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        bodies.push(JSON.parse(String(init?.body)))
        return jsonResponse({ kind: 'client_intake', intake: { ...blank, submittedAt: '2026-12-02T01:00:00Z' } })
      }),
    )
    render(<ClientIntakeView token="tok" intake={blank} onUpdated={vi.fn()} />)
    const optional = screen.getByText('生活習慣與喜歡的風格（選填）').closest('details')
    expect(optional).not.toHaveAttribute('open')
    optional?.setAttribute('open', '')
    fireEvent.click(screen.getByRole('button', { name: '大人多一位' }))
    fireEvent.click(screen.getByRole('button', { name: '大人多一位' }))
    fireEvent.click(screen.getByRole('button', { name: '大人少一位' }))
    fireEvent.click(screen.getByRole('button', { name: '貓' }))
    fireEvent.click(screen.getByRole('button', { name: '偶爾' }))
    const liked = within(screen.getByRole('group', { name: '喜歡的風格' }))
    const disliked = within(screen.getByRole('group', { name: '不喜歡的風格' }))
    fireEvent.click(liked.getByRole('button', { name: '北歐' }))
    fireEvent.click(liked.getByRole('button', { name: '美式' }))
    fireEvent.click(disliked.getByRole('button', { name: '美式' }))
    expect(liked.getByRole('button', { name: '美式' })).toHaveAttribute('aria-pressed', 'false')
    fireEvent.change(screen.getByLabelText('風格補充'), { target: { value: ' 木頭色 ' } })
    fireEvent.click(screen.getByRole('button', { name: '送給設計師' }))
    await vi.waitFor(() => expect(bodies).toHaveLength(1))
    expect(bodies[0].lifestyle).toEqual({ ...emptyLifestyle, adults: 1, pets: ['cat'], cooking: 'sometimes', stylesLiked: ['nordic'], stylesDisliked: ['american'], styleNote: '木頭色' })
  })

  it('opens the optional part when it already has answers and lets a full photo group be trimmed', () => {
    const intake = { ...blank, lifestyle: { ...emptyLifestyle, adults: 2 }, referencePhotoIds: [1, 2, 3, 4, 5, 6] }
    render(<ClientIntakeView token="tok" intake={intake} onUpdated={vi.fn()} />)
    expect(screen.getByText('生活習慣與喜歡的風格（選填）').closest('details')).toHaveAttribute('open')
    expect(screen.queryByLabelText(/參考照片（最多 6 張）/)).not.toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: '移除照片 1' })[0])
    expect(screen.getAllByRole('img', { name: '參考照片' })).toHaveLength(5)
    expect(screen.getByLabelText(/參考照片（最多 6 張）/)).toBeInTheDocument()
  })

  it('sends a typed budget range as the number to compare plus the words', async () => {
    const bodies: ClientIntakeInput[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: RequestInit) => {
        bodies.push(JSON.parse(String(init.body)) as ClientIntakeInput)
        return new Response(JSON.stringify({ kind: 'client_intake', intake: blank }), { status: 200 })
      }),
    )
    render(<ClientIntakeView token="tok" intake={{ ...blank, budget: 1500000, budgetText: '120~150萬' }} onUpdated={vi.fn()} />)
    const budget = screen.getByLabelText(/裝修預算（萬元）/)
    expect(budget).toHaveValue('120~150萬')
    expect(screen.getByText('最高 NT$ 1,500,000')).toBeInTheDocument()
    fireEvent.change(budget, { target: { value: '一百多萬' } })
    fireEvent.click(screen.getByRole('button', { name: '送給設計師' }))
    await vi.waitFor(() => expect(bodies).toHaveLength(1))
    expect(bodies[0]).toMatchObject({ budget: 1000000, budgetText: '一百多萬' })
  })

  it('shows every invalid field at once beside the field', () => {
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)
    render(<ClientIntakeView token="tok" intake={{ ...blank, label: '' }} onUpdated={vi.fn()} />)
    const name = screen.getByLabelText('怎麼稱呼您')
    const area = screen.getByLabelText('室內坪數')
    const budget = screen.getByLabelText(/裝修預算（萬元）/)
    fireEvent.change(area, { target: { value: '三十坪' } })
    fireEvent.change(budget, { target: { value: '2000000萬' } })
    fireEvent.click(screen.getByRole('button', { name: '送給設計師' }))

    expect(screen.getAllByRole('alert').map((alert) => alert.textContent)).toEqual([
      '請填寫怎麼稱呼您',
      '坪數請填數字，例如 28、28.5 或 25-30 坪',
      '這個金額太大了，請檢查有沒有多打 0',
    ])
    expect(name).toHaveAttribute('aria-invalid', 'true')
    expect(area).toHaveAttribute('aria-invalid', 'true')
    expect(budget).toHaveAttribute('aria-describedby', screen.getByText(/這個金額太大了/).id)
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
    expect(screen.getByText(/設計師已經收到，並依這份需求建立案件/)).toBeInTheDocument()
    expect(decodeURIComponent(screen.getByRole('link', { name: '要補充或修改，用 LINE 跟設計師說' }).getAttribute('href') ?? '')).toContain('需求調查，想補充或修改：')
    expect(screen.queryByRole('button', { name: '修改內容' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '送給設計師' })).not.toBeInTheDocument()
  })
})
