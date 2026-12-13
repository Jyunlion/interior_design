import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CrewRequest } from '../../api/types.ts'
import CaseCrewRequests from './CaseCrewRequests.tsx'

const open: CrewRequest = {
  id: 4,
  caseId: 7,
  crewAssignmentId: 9,
  trade: '水電',
  crewName: '阿明',
  item: '材料不夠：PVC 管',
  quantity: '20 支',
  neededOn: '2026-12-15',
  requester: '阿明',
  status: 'open',
  reply: '',
  createdAt: '2026-12-13T02:00:00Z',
  handledAt: null,
  photoIds: [5],
}

const done: CrewRequest = { ...open, id: 3, item: '需要先清場', quantity: '', neededOn: '', status: 'handled', reply: '週五清好', photoIds: [] }

function json(body: unknown) {
  return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
}

describe('CaseCrewRequests', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('renders nothing when no crew has asked for anything', async () => {
    const fetchMock = vi.fn(() => json([]))
    vi.stubGlobal('fetch', fetchMock)
    const { container } = render(<CaseCrewRequests caseId={7} />)
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })

  function stubApi(handled: (body: string) => CrewRequest, link: () => Promise<Response> = () => json({ token: 'crewtoken' })) {
    const calls: { url: string; body?: string }[] = []
    let current = [open, done]
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        const body = init?.body ? String(init.body) : undefined
        calls.push({ url, body })
        if (url.endsWith('/crew-requests/4/handle')) {
          current = [handled(body ?? ''), done]
          return json(current[0])
        }
        if (url.endsWith('/schedule/9/link')) {
          return link()
        }
        return json(current)
      }),
    )
    return calls
  }

  it('shows a confirmation with a LINE message carrying the reply right after marking handled', async () => {
    const calls = stubApi(() => ({ ...open, status: 'handled', reply: '明天早上送到' }))
    const openWindow = vi.fn()
    vi.stubGlobal('open', openWindow)
    const onChanged = vi.fn()
    render(<CaseCrewRequests caseId={7} onChanged={onChanged} />)

    expect(await screen.findByText('材料不夠：PVC 管（20 支）')).toBeInTheDocument()
    expect(screen.getByText(/1 項待處理/)).toBeInTheDocument()
    expect(screen.getByText('12/15（二） 前要')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '師傅附的照片' })).toBeInTheDocument()
    expect(screen.getByText('已處理 1 項')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '已處理' }))
    fireEvent.change(screen.getByLabelText('回覆師傅（選填，會顯示在師傅連結，也會帶進 LINE）'), { target: { value: '明天早上送到' } })
    fireEvent.click(screen.getByRole('button', { name: '標記已處理' }))

    expect(await screen.findByText('已標記處理，傳 LINE 告訴師傅')).toBeInTheDocument()
    expect(calls.find((call) => call.url.endsWith('/handle'))?.body).toBe(JSON.stringify({ reply: '明天早上送到' }))
    const line = screen.getByRole('link', { name: '傳到 LINE' })
    const message = decodeURIComponent(line.getAttribute('href') ?? '')
    expect(message).toContain('阿明師傅您好，您要的「材料不夠：PVC 管（20 支）」：明天早上送到。')
    expect(message).toContain('/s/crewtoken')
    expect(line).toHaveAttribute('target', '_blank')
    expect(openWindow).not.toHaveBeenCalled()
    expect(onChanged).not.toHaveBeenCalled()
    expect(screen.getByText('已處理 1 項')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '完成' }))
    await vi.waitFor(() => expect(onChanged).toHaveBeenCalled())
    expect(await screen.findByText('已處理 2 項')).toBeInTheDocument()
    expect(screen.queryByText('已標記處理，傳 LINE 告訴師傅')).not.toBeInTheDocument()
  })

  it('uses a default handled message when the reply is blank', async () => {
    stubApi(() => ({ ...open, status: 'handled', reply: '' }))
    render(<CaseCrewRequests caseId={7} />)

    fireEvent.click(await screen.findByRole('button', { name: '已處理' }))
    fireEvent.click(screen.getByRole('button', { name: '標記已處理' }))

    const line = await screen.findByRole('link', { name: '傳到 LINE' })
    expect(decodeURIComponent(line.getAttribute('href') ?? '')).toContain('您要的「材料不夠：PVC 管（20 支）」已經處理好了。')
  })

  it('keeps the request handled and offers a retry when the crew link fails', async () => {
    let failLink = true
    stubApi(
      () => ({ ...open, status: 'handled', reply: '送到了' }),
      () => (failLink ? Promise.resolve(new Response(JSON.stringify({ error: '連結產生失敗' }), { status: 500 })) : json({ token: 'crewtoken' })),
    )
    render(<CaseCrewRequests caseId={7} />)

    fireEvent.click(await screen.findByRole('button', { name: '已處理' }))
    fireEvent.click(screen.getByRole('button', { name: '標記已處理' }))

    expect(await screen.findByText('已標記處理，傳 LINE 告訴師傅')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: '傳到 LINE' })).not.toBeInTheDocument()
    failLink = false
    const confirm = within(screen.getByRole('status'))
    fireEvent.click(confirm.getByRole('button', { name: 'LINE 回覆師傅' }))
    const line = await confirm.findByRole('link', { name: '傳到 LINE' })
    expect(decodeURIComponent(line.getAttribute('href') ?? '')).toContain('：送到了。')
  })

  it('offers only a secondary acknowledgement before the request is handled', async () => {
    stubApi(() => open)
    render(<CaseCrewRequests caseId={7} />)

    const ack = await screen.findByRole('button', { name: '先回覆收到' })
    expect(ack).toHaveClass('button--secondary')
    expect(ack).not.toHaveClass('button--line')
    fireEvent.click(ack)
    const line = await screen.findByRole('link', { name: '傳到 LINE' })
    expect(decodeURIComponent(line.getAttribute('href') ?? '')).toContain('我收到了，處理好再跟您說')
  })
})
