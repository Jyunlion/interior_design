import { fireEvent, render, screen } from '@testing-library/react'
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

  it('marks a request handled with a reply and offers a LINE reply to the crew', async () => {
    const calls: { url: string; body?: string }[] = []
    let current = [open, done]
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        calls.push({ url, body: init?.body ? String(init.body) : undefined })
        if (url.endsWith('/crew-requests/4/handle')) {
          current = [{ ...open, status: 'handled', reply: '明天早上送到' }, done]
          return json(current[0])
        }
        if (url.endsWith('/schedule/9/link')) {
          return json({ token: 'crewtoken' })
        }
        return json(current)
      }),
    )
    const onChanged = vi.fn()
    render(<CaseCrewRequests caseId={7} onChanged={onChanged} />)

    expect(await screen.findByText('材料不夠：PVC 管（20 支）')).toBeInTheDocument()
    expect(screen.getByText(/1 項待處理/)).toBeInTheDocument()
    expect(screen.getByText('12/15（二） 前要')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '師傅附的照片' })).toBeInTheDocument()
    expect(screen.getByText('已處理 1 項')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '已處理' }))
    fireEvent.change(screen.getByLabelText('回覆師傅（選填，會顯示在師傅連結）'), { target: { value: '明天早上送到' } })
    fireEvent.click(screen.getByRole('button', { name: '標記已處理' }))
    await vi.waitFor(() => expect(onChanged).toHaveBeenCalled())
    expect(calls.find((call) => call.url.endsWith('/handle'))?.body).toBe(JSON.stringify({ reply: '明天早上送到' }))
    expect(await screen.findByText('已處理 2 項')).toBeInTheDocument()

    fireEvent.click(screen.getAllByRole('button', { name: 'LINE 回覆師傅' })[0])
    const line = await screen.findByRole('link', { name: '傳到 LINE' })
    expect(decodeURIComponent(line.getAttribute('href') ?? '')).toContain('阿明師傅您好，您要的「材料不夠：PVC 管（20 支）」：明天早上送到。')
  })
})
