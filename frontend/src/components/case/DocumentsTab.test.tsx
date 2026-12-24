import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case, CaseDocument, CrewDrawingStatus } from '../../api/types.ts'
import DocumentsTab from './DocumentsTab.tsx'
import { findRowMenu, openRowMenu, pickFromRowMenu } from '../../test/rowMenu.ts'

const caseData = { id: 7, name: '陳宅', clientName: '陳先生' } as Case

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function doc(id: number, version: number, note = ''): CaseDocument {
  return {
    id,
    caseId: 7,
    groupId: 1,
    title: '水電配置圖',
    category: 'drawing',
    version,
    contentType: 'application/pdf',
    size: 150000,
    note,
    clientVisible: true,
    createdAt: `2026-12-0${version}T02:00:00Z`,
    latest: false,
  }
}

describe('DocumentsTab', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('shows the latest version and uploads a new one into the same group', async () => {
    let documents = [doc(1, 1)]
    const uploads: FormData[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST' && String(input).endsWith('/documents')) {
          const form = init.body as FormData
          uploads.push(form)
          const created = doc(2, 2, String(form.get('note')))
          documents = [...documents, created]
          return Promise.resolve(jsonResponse(created, 201))
        }
        return Promise.resolve(jsonResponse(documents))
      }),
    )
    render(<DocumentsTab caseData={caseData} />, { wrapper: MemoryRouter })

    expect(await screen.findByText('第 1 版')).toBeInTheDocument()
    pickFromRowMenu('上傳新版本')
    expect(screen.queryByLabelText('名稱')).not.toBeInTheDocument()
    const file = new File(['%PDF-1.4'], 'v2.pdf', { type: 'application/pdf' })
    fireEvent.change(screen.getByLabelText('檔案（PDF 或照片，20 MB 以內）'), { target: { files: [file] } })
    fireEvent.change(screen.getByLabelText('這版改了什麼'), { target: { value: '廚房插座移到右側' } })
    fireEvent.click(screen.getByRole('button', { name: '上傳' }))

    expect(await screen.findByText('第 2 版')).toBeInTheDocument()
    expect(uploads[0].get('groupId')).toBe('1')
    expect(uploads[0].get('title')).toBe('水電配置圖')
    expect(within(openRowMenu()).getByRole('menuitem', { name: '舊版本（1）與刪除' })).toBeInTheDocument()
  })

  it('tags a drawing with several trades, including one typed by hand', async () => {
    let document = { ...doc(1, 1), latest: true, trades: ['水電工程'] }
    const saved: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'PUT' && String(input).endsWith('/documents/1/trades')) {
          const body = JSON.parse(String(init.body)) as { trades: string[] }
          saved.push(body)
          document = { ...document, ...body }
          return Promise.resolve(jsonResponse(document))
        }
        return Promise.resolve(jsonResponse(String(input).endsWith('/schedule') ? [{ trade: '弱電', doneAt: null }] : [document]))
      }),
    )
    render(<DocumentsTab caseData={caseData} />, { wrapper: MemoryRouter })

    expect(await screen.findByText('給水電工程看')).toBeInTheDocument()
    pickFromRowMenu('改工種')
    fireEvent.click(await screen.findByRole('button', { name: '弱電' }))
    expect(screen.getByRole('button', { name: '水電工程' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: '水電工程' }))
    fireEvent.change(screen.getByLabelText('給哪些工種看（選填，可複選）'), { target: { value: '空調' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存工種' }))

    expect(await screen.findByText('給弱電、空調看')).toBeInTheDocument()
    expect(saved).toEqual([{ trades: ['弱電', '空調'] }])
  })

  it('asks what changed and who it affects, then shows who has not seen the new drawing', async () => {
    let documents: CaseDocument[] = [{ ...doc(1, 1), latest: true, trades: ['水電'] }]
    let crews: CrewDrawingStatus[] = []
    const uploads: FormData[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'POST' && url.endsWith('/documents')) {
          const form = init.body as FormData
          uploads.push(form)
          const note = String(form.get('note'))
          const created = { ...doc(2, 2, note), latest: true, trades: ['水電'], needsCrewCheck: true }
          documents = [...documents, created]
          crews = [{ documentId: 2, groupId: 1, title: '水電配置圖', version: 2, updatedAt: created.createdAt, contentType: 'application/pdf', assignmentId: 5, trade: '水電', crewName: '阿明', startsOn: '2030-01-05', state: 'waiting', changes: [{ version: 2, updatedAt: created.createdAt, note }] }]
          return Promise.resolve(jsonResponse(created, 201))
        }
        if (url.endsWith('/drawing-views')) {
          return Promise.resolve(jsonResponse({ crews, views: [] }))
        }
        if (url.endsWith('/schedule/5/link')) {
          return Promise.resolve(jsonResponse({ token: 'crewtok' }))
        }
        return Promise.resolve(jsonResponse(url.endsWith('/documents') ? documents : []))
      }),
    )
    const onChanged = vi.fn()
    render(<DocumentsTab caseData={caseData} onChanged={onChanged} />, { wrapper: MemoryRouter })

    await findRowMenu()
    pickFromRowMenu('上傳新版本')
    expect(screen.getByRole('button', { name: '水電' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: '木作' }))
    fireEvent.click(screen.getByRole('button', { name: '位置' }))
    fireEvent.change(screen.getByLabelText('這版改了什麼'), { target: { value: '廚房插座右移' } })
    fireEvent.change(screen.getByLabelText('檔案（PDF 或照片，20 MB 以內）'), { target: { files: [new File(['%PDF-1.4'], 'v2.pdf', { type: 'application/pdf' })] } })
    fireEvent.click(screen.getByRole('button', { name: '上傳' }))

    expect(await screen.findByText('還有 1 組師傅沒看過新版')).toBeInTheDocument()
    expect(uploads[0].get('note')).toBe('位置：廚房插座右移')
    expect(uploads[0].getAll('revisionTrades')).toEqual(['水電', '木作'])
    expect(uploads[0].get('affectsCrews')).toBe('true')
    expect(onChanged).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'LINE 傳給師傅：水電 阿明' }))
    const link = await screen.findByRole('link', { name: '傳到 LINE' })
    expect(decodeURIComponent(link.getAttribute('href') ?? '')).toContain('這版改了：位置：廚房插座右移')
    expect(link.getAttribute('href')).toContain('crewtok')
  })

  it('lets a new version skip the crews and keeps versions a crew has confirmed', async () => {
    const uploads: FormData[] = []
    const documents = [doc(1, 1), { ...doc(2, 2), latest: true }]
    const views = [{ documentId: 1, groupId: 1, title: '水電配置圖', version: 1, trade: '水電', crewName: '阿明', at: '2026-12-02T03:00:00Z', by: '阿明' }]
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'POST') {
          uploads.push(init.body as FormData)
          return Promise.resolve(jsonResponse(doc(3, 3), 201))
        }
        return Promise.resolve(jsonResponse(url.endsWith('/drawing-views') ? { crews: [], views } : url.endsWith('/documents') ? documents : []))
      }),
    )
    render(<DocumentsTab caseData={caseData} />, { wrapper: MemoryRouter })

    expect(await screen.findByText('師傅看過的紀錄（1）')).toBeInTheDocument()
    pickFromRowMenu('舊版本（1）與刪除')
    expect(screen.getAllByRole('button', { name: /^刪除 .+ 第 \d+ 版$/, hidden: true })).toHaveLength(1)
    pickFromRowMenu('上傳新版本')
    fireEvent.click(screen.getByLabelText('不影響施工，師傅不用重看'))
    expect(screen.queryByLabelText('這次改版影響哪些工種（可複選）')).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('檔案（PDF 或照片，20 MB 以內）'), { target: { files: [new File(['x'], 'v3.pdf', { type: 'application/pdf' })] } })
    fireEvent.click(screen.getByRole('button', { name: '上傳' }))
    await waitFor(() => expect(uploads).toHaveLength(1))
    expect(uploads[0].get('affectsCrews')).toBe('false')
    expect(uploads[0].getAll('revisionTrades')).toEqual([])
  })

  it('names a new upload after the picked file', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse([]))))
    render(<DocumentsTab caseData={caseData} />, { wrapper: MemoryRouter })

    fireEvent.click(await screen.findByRole('button', { name: '上傳圖面或合約' }))
    const file = new File(['x'], '平面配置圖.pdf', { type: 'application/pdf' })
    fireEvent.change(screen.getByLabelText('檔案（PDF 或照片，20 MB 以內）'), { target: { files: [file] } })
    await waitFor(() => expect(screen.getByLabelText('名稱')).toHaveValue('平面配置圖'))
    expect(screen.getByLabelText('業主可在進度連結看到')).toBeChecked()
  })

  it('asks the client to confirm the latest version and shows the waiting state', async () => {
    let documents: CaseDocument[] = [{ ...doc(1, 1), approval: { requestedAt: '2026-12-01T02:00:00Z', confirmedAt: '2026-12-02T02:00:00Z', confirmedBy: '王先生', signed: true } }, { ...doc(2, 2), latest: true }]
    const calls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'POST' && url.endsWith('/documents/2/approval')) {
          calls.push(url)
          documents = [documents[0], { ...documents[1], approval: { requestedAt: new Date().toISOString(), confirmedAt: null, confirmedBy: '', signed: false, shareToken: 'tok' } }]
          return Promise.resolve(jsonResponse({ token: 'tok' }))
        }
        if (url.endsWith('/share-links/tok/sent')) {
          documents = [documents[0], { ...documents[1], approval: { ...documents[1].approval!, sentAt: new Date().toISOString() } }]
          return Promise.resolve(new Response(null, { status: 204 }))
        }
        if (url.endsWith('/link-opens')) {
          return Promise.resolve(jsonResponse([]))
        }
        return Promise.resolve(jsonResponse(documents))
      }),
    )
    render(<DocumentsTab caseData={caseData} />, { wrapper: MemoryRouter })

    expect(await screen.findByText('尚未請業主確認（業主已確認 v1（12/2））')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '請業主確認這一版' }))
    expect(await screen.findByText('還沒傳給業主')).toBeInTheDocument()
    expect(screen.queryByText('業主還沒開啟連結')).not.toBeInTheDocument()
    expect(screen.getByText('簽名確認連結：傳給業主簽名確認這一版')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'LINE 傳確認連結' })).toHaveAttribute('href', expect.stringContaining('tok'))
    expect(screen.queryByRole('link', { name: '傳到 LINE' })).not.toBeInTheDocument()
    expect(calls).toHaveLength(1)
    fireEvent.click(screen.getByRole('link', { name: 'LINE 傳確認連結' }))
    expect(await screen.findByText('等業主確認')).toBeInTheDocument()
    expect(screen.getByText('業主還沒開啟連結')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: '圖面確認提醒' })).not.toBeInTheDocument()
  })

  it('labels the file link apart from the signature confirmation link', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'POST' && url.endsWith('/documents/2/link')) {
          return Promise.resolve(jsonResponse({ token: 'filetok' }))
        }
        if (url.endsWith('/link-opens')) {
          return Promise.resolve(jsonResponse([]))
        }
        return Promise.resolve(jsonResponse([{ ...doc(2, 1), latest: true }]))
      }),
    )
    render(<DocumentsTab caseData={caseData} />, { wrapper: MemoryRouter })

    await findRowMenu()
    pickFromRowMenu('傳檔案連結')
    expect(await screen.findByText('檔案連結：只能看圖，傳給師傅或業主')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'LINE 傳檔案連結' })).toHaveAttribute('href', expect.stringContaining('filetok'))
    expect(screen.getByRole('button', { name: '請業主確認這一版' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: '傳到 LINE' })).not.toBeInTheDocument()
  })

  it('shows the confirmed version with the signature and offers a reminder after three days', async () => {
    const confirmed = { ...doc(3, 3), latest: true, approval: { requestedAt: '2026-12-01T02:00:00Z', confirmedAt: '2026-12-20T02:00:00Z', confirmedBy: '王先生', signed: true } }
    const waiting = { ...doc(4, 1), groupId: 2, title: '立面圖', latest: true, approval: { requestedAt: '2026-01-01T02:00:00Z', sentAt: '2026-01-01T02:00:00Z', confirmedAt: null, confirmedBy: '', signed: false, shareToken: 'old' } }
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(String(input).endsWith('/link-opens') ? [] : [confirmed, waiting]))))
    render(<DocumentsTab caseData={caseData} />, { wrapper: MemoryRouter })

    expect(await screen.findByText('業主已確認 v3（12/20）')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '王先生 的簽名' })).toHaveAttribute('src', '/api/signatures/drawing/3')
    expect(screen.getByRole('region', { name: '圖面確認提醒' })).toHaveTextContent('還沒簽名')
  })

  it('shows a small picture of each drawing, never the whole file, and says when there is none yet', async () => {
    const documents = [{ ...doc(1, 1), preview: 'a b' }, { ...doc(2, 1), groupId: 2, title: '合約' }]
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(String(input).endsWith('/documents') ? documents : []))))
    const { container } = render(<DocumentsTab caseData={caseData} />, { wrapper: MemoryRouter })
    await screen.findByText('合約')
    expect([...container.querySelectorAll('img')].map((image) => image.getAttribute('src'))).toEqual(['/api/documents/1/file?size=thumb&v=a%20b'])
    expect(screen.getByText('PDF')).toBeInTheDocument()
  })

  it('names the crew that has not seen new pins and tells them in LINE', async () => {
    const pins = [{ change: 'added', pinId: 4, kind: 'outlet', number: 4, space: '客廳', title: '雙插', groupId: 1, documentId: 1, drawing: '水電配置圖' }]
    const crew = { id: 5, caseName: '林宅', trade: '水電', crewName: '阿明', startsOn: '2030-01-05', endsOn: '2030-01-06', doneAt: null, contentChange: { pins } }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        return Promise.resolve(jsonResponse(url.endsWith('/schedule/5/link') ? { token: 'crewtok' } : url.endsWith('/documents') ? [doc(1, 1)] : url.endsWith('/schedule') ? [crew] : []))
      }),
    )
    render(<DocumentsTab caseData={caseData} />, { wrapper: MemoryRouter })
    expect(await screen.findByText('還有 1 組師傅沒看過圖上改的位置')).toBeInTheDocument()
    expect(screen.queryByText(/師傅都看過/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'LINE 傳給師傅：水電 阿明' }))
    const link = await screen.findByRole('link', { name: '傳到 LINE' })
    expect(decodeURIComponent(link.getAttribute('href') ?? '')).toContain('水電配置圖新增 1 個插座位置：4 號 客廳 雙插')
  })
})

