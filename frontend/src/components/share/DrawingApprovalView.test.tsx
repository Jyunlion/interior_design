import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CaseDocument, DocumentApproval, ShareView } from '../../api/types.ts'
import SharePage from '../../pages/SharePage.tsx'

const document: CaseDocument = {
  id: 9,
  caseId: 1,
  groupId: 3,
  title: '平面配置圖',
  category: 'drawing',
  version: 2,
  contentType: 'image/png',
  size: 300000,
  note: '',
  clientVisible: true,
  createdAt: '2026-12-10T02:00:00Z',
  latest: true,
}

const pending: DocumentApproval = { requestedAt: '2026-12-10T03:00:00Z', confirmedAt: null, confirmedBy: '', signed: false }

function view(approval: DocumentApproval, superseded = false): ShareView {
  return {
    kind: 'drawing_approval',
    case: { name: '王宅', address: '', clientName: '王先生' },
    drawingApproval: { document: { ...document, approval, latest: !superseded }, latestVersion: superseded ? 3 : 2, superseded },
  }
}

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
}

function renderShare(fetchMock: ReturnType<typeof vi.fn>) {
  vi.stubGlobal('fetch', fetchMock)
  render(
    <MemoryRouter initialEntries={['/s/abc']}>
      <Routes>
        <Route path="/s/:token" element={<SharePage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('DrawingApprovalView', () => {
  afterEach(() => {
    localStorage.clear()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('says what this version changed and links to the version signed before', async () => {
    const shown = view(pending)
    shown.drawingApproval!.document = { ...shown.drawingApproval!.document, note: '插座右移', previousApproval: { version: 1, confirmedAt: '2026-12-02T02:00:00Z', confirmedBy: '王先生', shareToken: 'oldtok' } }
    renderShare(vi.fn(() => Promise.resolve(jsonResponse(shown))))
    expect(await screen.findByText('這版改了：')).toBeInTheDocument()
    expect(screen.getByText(/上次確認的是第 1 版（王先生，2026\/12\/2）/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '看上次簽的圖' })).toHaveAttribute('href', expect.stringMatching(/\/s\/oldtok$/))
  })

  it('shows the drawing and locks it after the client signs', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      scale: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
    } as unknown as CanvasRenderingContext2D)
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,c2ln')
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith('/confirm')) {
        expect(JSON.parse(String(init?.body))).toEqual({ name: '王大明', signature: 'data:image/png;base64,c2ln' })
        return Promise.resolve(jsonResponse(view({ ...pending, confirmedAt: '2026-12-20T03:00:00Z', confirmedBy: '王大明', signed: true })))
      }
      return Promise.resolve(jsonResponse(view(pending)))
    })
    renderShare(fetchMock)

    expect(await screen.findByRole('heading', { name: '平面配置圖' })).toBeInTheDocument()
    expect(screen.getByText('第 2 版')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '平面配置圖 第 2 版' })).toHaveAttribute('src', '/api/share/abc/document')
    fireEvent.click(screen.getByRole('button', { name: /放大看/ }))
    expect(await screen.findByRole('dialog', { name: '看大圖' })).toHaveTextContent('平面配置圖 第 2 版')
    fireEvent.click(screen.getByRole('button', { name: '關閉大圖' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '看大圖' })).toBeNull())
    expect(screen.getByText(/簽名後代表您同意依這一版施工/)).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('您的姓名'), { target: { value: '王大明' } })
    const pad = screen.getByRole('img', { name: '簽名區' })
    fireEvent.pointerDown(pad, { pointerId: 1, clientX: 10, clientY: 10 })
    fireEvent.pointerMove(pad, { pointerId: 1, clientX: 40, clientY: 20 })
    fireEvent.pointerUp(pad, { pointerId: 1 })
    fireEvent.click(screen.getByRole('button', { name: '我確認這一版圖面' }))

    expect(await screen.findByText(/王大明 已於 .* 確認這一版/)).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '王大明 的簽名' })).toHaveAttribute('src', '/api/share/abc/signature')
    expect(screen.queryByRole('button', { name: '我確認這一版圖面' })).not.toBeInTheDocument()
  })

  function pdfView(): ShareView {
    const pdf = view(pending)
    pdf.drawingApproval!.document.contentType = 'application/pdf'
    return pdf
  }

  function signHere() {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ scale: vi.fn(), beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), stroke: vi.fn() } as unknown as CanvasRenderingContext2D)
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,c2ln')
    fireEvent.change(screen.getByLabelText('您的姓名'), { target: { value: '王大明' } })
    const pad = screen.getByRole('img', { name: '簽名區' })
    fireEvent.pointerDown(pad, { pointerId: 1, clientX: 10, clientY: 10 })
    fireEvent.pointerMove(pad, { pointerId: 1, clientX: 40, clientY: 20 })
    fireEvent.pointerUp(pad, { pointerId: 1 })
    fireEvent.click(screen.getByRole('button', { name: '我確認這一版圖面' }))
  }

  it('leads with opening a PDF drawing, then with signing, and remembers it was opened', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(jsonResponse(pdfView())))
    renderShare(fetchMock)
    const pdfLink = await screen.findByRole('link', { name: '開啟 PDF 圖面' })
    expect(pdfLink).toHaveAttribute('href', '/api/share/abc/document')
    expect(screen.queryByRole('img', { name: '平面配置圖 第 2 版' })).not.toBeInTheDocument()
    const sign = screen.getByRole('button', { name: '我確認這一版圖面' })
    expect(pdfLink).toHaveClass('button--primary')
    expect(sign).toHaveClass('button--secondary')
    expect(sign).toBeEnabled()
    expect(screen.getByText('還沒看')).toBeInTheDocument()
    fireEvent.click(pdfLink)
    expect(await screen.findByRole('link', { name: '再看一次 PDF 圖面' })).toHaveClass('button--secondary')
    expect(screen.getByText('✓ 看過了')).toBeInTheDocument()
    expect(sign).toHaveClass('button--primary')
    cleanup()
    renderShare(fetchMock)
    expect(await screen.findByText('✓ 看過了')).toBeInTheDocument()
  })

  it('asks once before signing a drawing that was never opened, and still lets the client sign', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL) =>
      Promise.resolve(jsonResponse(String(input).endsWith('/confirm') ? view({ ...pending, confirmedAt: '2026-12-20T03:00:00Z', confirmedBy: '王大明', signed: true }) : pdfView())),
    )
    renderShare(fetchMock)
    await screen.findByRole('link', { name: '開啟 PDF 圖面' })
    signHere()
    expect(screen.getByRole('alert')).toHaveTextContent('「平面配置圖」還沒看過')
    expect(screen.getByRole('link', { name: '先看圖' })).toHaveClass('button--primary')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: '不看了，直接簽名' }))
    expect(await screen.findByText(/王大明 已於 .* 確認這一版/)).toBeInTheDocument()
  })

  it('says in the page when the drawing cannot be opened and does not count it as seen', async () => {
    renderShare(vi.fn((_input: RequestInfo | URL, init?: RequestInit) => Promise.resolve(init?.method === 'HEAD' ? new Response(null, { status: 404 }) : jsonResponse(pdfView()))))
    fireEvent.click(await screen.findByRole('link', { name: '開啟 PDF 圖面' }))
    expect(await screen.findByText(/圖面打不開/)).toBeInTheDocument()
    expect(screen.getByText('還沒看')).toBeInTheDocument()
  })

  it('falls back to LINE when questions are no longer taken in the page', async () => {
    renderShare(vi.fn(() => Promise.resolve(jsonResponse(view(pending)))))
    const tell = await screen.findByRole('link', { name: '有地方要改，用 LINE 跟設計師說' })
    expect(decodeURIComponent(tell.getAttribute('href') ?? '')).toContain('「平面配置圖」第 2 版')
  })

  it('takes a question in the page and shows it waiting, then answered, while signing stays possible', async () => {
    const asked = { id: 5, caseId: 1, location: '平面配置圖', description: '背牆可以多留插座嗎？', requester: '王先生', status: 'received', reply: '', changeOrderId: null, createdAt: '2026-12-11T01:00:00Z', resolvedAt: null, photoIds: [] } as const
    const askable = (items: object[], canAsk = true) => ({ ...view(pending), questions: { canAsk, items } })
    const fetchMock = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => Promise.resolve(jsonResponse(askable(init?.method === 'POST' ? [asked] : []))))
    renderShare(fetchMock)
    fireEvent.click(await screen.findByRole('button', { name: '有疑問或要改，先問設計師' }))
    const form = screen.getByRole('form', { name: '簽名前想問的' })
    fireEvent.change(within(form).getByLabelText('想問什麼'), { target: { value: '背牆可以多留插座嗎？' } })
    fireEvent.change(within(form).getByLabelText('您的姓名'), { target: { value: '王先生' } })
    fireEvent.click(within(form).getByRole('button', { name: '送給設計師' }))
    expect(await screen.findByText('設計師已收到，回覆會寫在這裡。')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '我確認這一版圖面' })).toBeEnabled()
    expect(screen.queryByRole('link', { name: /用 LINE 跟設計師說/ })).toBeNull()
    cleanup()
    renderShare(vi.fn(() => Promise.resolve(jsonResponse(askable([{ ...asked, status: 'declined', reply: '可以，我加上去' }])))))
    expect(await screen.findByText('設計師回覆：可以，我加上去')).toBeInTheDocument()
  })

  it('tells the client an old link is outdated and blocks signing it', async () => {
    renderShare(vi.fn(() => Promise.resolve(jsonResponse(view(pending, true)))))
    expect(await screen.findByText(/這是舊版，設計師已上傳新版（第 3 版）/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '我確認這一版圖面' })).not.toBeInTheDocument()
  })

  it('keeps an old confirmation visible next to the outdated notice', async () => {
    renderShare(vi.fn(() => Promise.resolve(jsonResponse(view({ ...pending, confirmedAt: '2026-12-12T03:00:00Z', confirmedBy: '王大明', signed: false }, true)))))
    expect(await screen.findByText(/王大明 已於 .* 確認這一版/)).toBeInTheDocument()
    expect(screen.getByText(/這是舊版，設計師已上傳新版/)).toBeInTheDocument()
  })
})
