import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PunchItem, ShareDefectReport, ShareView } from '../../api/types.ts'
import { loadDefectDraft } from '../../lib/clientDefects.ts'
import { MemoryRouter } from 'react-router'
import { ProgressVisitContext } from '../../lib/progressVisit.ts'
import AcceptanceView from './AcceptanceView.tsx'

type Acceptance = NonNullable<ShareView['acceptance']>

const token = 'tok'
const drawer: ShareDefectReport = { id: 4, location: '廚房', description: '抽屜卡卡的', status: 'open', createdAt: '2026-12-25T02:00:00Z', photoIds: [] }

let answer: () => Response
let sent: { path: string; body: Record<string, unknown> | null }[]

function acceptanceWith(patch: Partial<Acceptance> = {}): Acceptance {
  return { acceptedBy: '', acceptedAt: null, items: [], reports: [], canReport: true, rooms: ['玄關', '廚房', '主臥'], ...patch } as Acceptance
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const show = (patch?: Partial<Acceptance>, onUpdated = vi.fn()) => {
  const view = render(<AcceptanceView token={token} acceptance={acceptanceWith(patch)} onUpdated={onUpdated} />)
  return { ...view, onUpdated }
}
const openForm = () => fireEvent.click(screen.getByRole('button', { name: '拍照圈給設計師' }))
const form = () => within(screen.getByRole('form', { name: '加一處要修的' }))
const type = (label: string, value: string) => fireEvent.change(form().getByLabelText(label), { target: { value } })

beforeEach(() => {
  sent = []
  answer = () => json({ kind: 'acceptance' }, 201)
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input)
    sent.push({ path, body: typeof init?.body === 'string' ? JSON.parse(init.body) : null })
    return path.endsWith('/photos') ? json({ id: 31 }, 201) : answer()
  }))
})

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('marking what needs fixing on the acceptance page', () => {
  it('sends a circled photo with its room, then stays open for the next spot in the same room', async () => {
    const { onUpdated } = show()
    openForm()
    fireEvent.change(form().getByLabelText('拍照或選照片'), { target: { files: [new File(['x'], 'door.png', { type: 'image/png' })] } })
    const photo = await form().findByRole('button', { name: '點照片，圈出要修的地方' })
    photo.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 100 }) as DOMRect
    fireEvent.click(photo, { detail: 1, clientX: 50, clientY: 80 })
    fireEvent.click(form().getByRole('button', { name: '主臥' }))
    type('您的姓名', '林太太')
    fireEvent.click(form().getByRole('button', { name: '送給設計師' }))

    expect(await form().findByText('✓ 已送出 1 處，可以接著加下一處')).toBeInTheDocument()
    const report = sent.find(({ path }) => path.endsWith('/share/tok/defect-reports'))?.body
    expect(report).toEqual({ key: expect.any(String), location: '主臥', description: '見照片', name: '林太太', photoIds: [31], mark: { photoId: 31, x: 0.25, y: 0.8 } })
    expect(onUpdated).toHaveBeenCalled()
    expect(form().getByRole('button', { name: '主臥' })).toHaveAttribute('aria-pressed', 'true')
    expect(form().queryByRole('button', { name: /圈/ })).not.toBeInTheDocument()
    fireEvent.click(form().getByRole('button', { name: '都加完了' }))
    expect(screen.getByRole('button', { name: '拍照圈給設計師' })).toBeInTheDocument()
  })

  it('takes the red error away as soon as a photo or a sentence is there', async () => {
    show()
    openForm()
    const send = () => fireEvent.click(form().getByRole('button', { name: '送給設計師' }))
    send()
    expect(form().getByRole('alert')).toHaveTextContent('請拍照，或寫一句哪裡要修')
    type('哪裡要修', '櫃')
    expect(form().queryByRole('alert')).toBeNull()
    type('哪裡要修', '')
    send()
    fireEvent.change(form().getByLabelText('拍照或選照片'), { target: { files: [new File(['x'], 'door.png', { type: 'image/png' })] } })
    await form().findByRole('button', { name: '點照片，圈出要修的地方' })
    expect(form().queryByRole('alert')).toBeNull()
    send()
    expect(form().getByRole('alert')).toHaveTextContent('請輸入您的姓名')
    type('您的姓名', '林太太')
    expect(form().queryByRole('alert')).toBeNull()
  })

  it('keeps what was written after a failed send, and sends it again under the same key', async () => {
    answer = () => json({ error: '系統忙碌中' }, 500)
    const { unmount } = show()
    openForm()
    type('哪裡要修', '櫃門關不緊')
    type('您的姓名', '林太太')
    fireEvent.click(form().getByRole('button', { name: '送給設計師' }))
    await form().findByRole('alert')
    const key = loadDefectDraft(token)?.key
    unmount()

    answer = () => json({ kind: 'acceptance' }, 201)
    show()
    expect(form().getByLabelText('哪裡要修')).toHaveValue('櫃門關不緊')
    type('您的姓名', '林太太')
    fireEvent.click(form().getByRole('button', { name: '送給設計師' }))
    await form().findByText(/已送出 1 處/)
    expect(sent.map(({ body }) => body?.key)).toEqual([key, key])
    expect(loadDefectDraft(token)).toBeNull()
  })

  it('asks for a photo or a sentence before anything else', () => {
    show()
    openForm()
    fireEvent.click(form().getByRole('button', { name: '送給設計師' }))
    expect(form().getByRole('alert')).toHaveTextContent('請拍照，或寫一句哪裡要修')
    expect(sent).toEqual([])
  })

  it('cannot be signed while a spot waits for an answer, and says why', () => {
    show({ reports: [drawer] })
    expect(screen.getByText('您圈的 1 處還在等設計師回覆，都回覆後就能在這裡簽認驗收。')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '我確認驗收完成' })).not.toBeInTheDocument()
    expect(screen.queryByText('目前沒有登記的缺失。')).not.toBeInTheDocument()
  })

  it('lets the client take back a spot only after a second tap', async () => {
    const { onUpdated } = show({ reports: [drawer] })
    fireEvent.click(screen.getByRole('button', { name: '撤回：抽屜卡卡的' }))
    expect(sent).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: '確定撤回' }))
    await waitFor(() => expect(onUpdated).toHaveBeenCalled())
    expect(sent[0].path).toMatch(/\/share\/tok\/defect-reports\/4\/withdraw$/)
  })

  it('shows the answer to a spot that was not taken, which no longer holds the signature', () => {
    show({ reports: [{ ...drawer, status: 'declined', reply: '這是正常現象，不影響使用' }] })
    expect(screen.getByText('這是正常現象，不影響使用')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /撤回/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '我確認驗收完成' })).toBeInTheDocument()
  })

  it('measures what is fixed, what waits for a check and what is left', () => {
    const item = (id: number, patch: Partial<PunchItem>) => ({ id, location: '廚房', trade: '木作', description: '門片歪', status: 'open', photoIds: [], ...patch }) as PunchItem
    const { container } = show({ items: [item(1, { status: 'fixed' }), item(2, { reportedFixed: true }), item(3, {})] })
    const tape = within(screen.getByRole('region', { name: '共 3 項' }))
    expect(tape.getAllByRole('definition').map((count) => count.textContent)).toEqual(['1 項', '1 項', '1 項'])
    expect(tape.getAllByRole('term').map((state) => state.textContent)).toEqual(['已改善', '師傅說改好了', '待改善'])
    expect(container.querySelectorAll('.statement-tape__part')).toHaveLength(3)
  })

  it('names a listed defect that came from the client, and has no form once signed', () => {
    const item: PunchItem = { id: 1, caseId: 1, location: '廚房', description: '抽屜卡卡的', trade: '木作', status: 'fixed', createdAt: '2026-12-25T02:00:00Z', fixedAt: '2026-12-26T02:00:00Z', photoIds: [], fixReport: null, fromClient: true }
    show({ items: [item], canReport: false, acceptedAt: '2026-12-27T02:00:00Z', acceptedBy: '林太太' })
    expect(screen.getByText('您圈的')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '拍照圈給設計師' })).not.toBeInTheDocument()
  })

  describe('a way to report a repair after signing', () => {
    const signed = { canReport: false, acceptedAt: '2026-12-27T02:00:00Z', acceptedBy: '林太太' }

    it('leads back to the warranty card when the client came from the progress page', () => {
      vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(json({ message: '' }, 410))))
      render(
        <MemoryRouter>
          <ProgressVisitContext value={{ token: 'prog', here: false, asking: false }}>
            <AcceptanceView token={token} acceptance={acceptanceWith({ ...signed, warrantyEndsOn: '2027-12-27' })} progressToken="prog" onUpdated={vi.fn()} />
          </ProgressVisitContext>
        </MemoryRouter>,
      )
      expect(screen.getByRole('link', { name: '看保固與報修' })).toHaveAttribute('href', '/s/prog#warranty-card-title')
    })

    it('goes through LINE when there is no progress page', () => {
      show(signed)
      const link = screen.getByRole('link', { name: '要報修，用 LINE 跟設計師說' })
      expect(decodeURIComponent(link.getAttribute('href') ?? '')).toContain('有東西要修')
    })

    it('is not there before signing', () => {
      show()
      expect(screen.queryByRole('link', { name: /報修/ })).not.toBeInTheDocument()
    })
  })
})
