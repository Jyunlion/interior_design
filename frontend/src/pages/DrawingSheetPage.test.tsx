import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CaseDocument, CrewDrawingStatus } from '../api/types.ts'
import { drawing, serveDrawings } from '../test/drawings.ts'
import { findRowMenu, openRowMenu, pickFromRowMenu } from '../test/rowMenu.ts'
import DrawingSheetPage from './DrawingSheetPage.tsx'

function Place() {
  const { pathname, search } = useLocation()
  return <output data-testid="place">{pathname + search}</output>
}

function openSheet(groupId = 1) {
  return render(
    <MemoryRouter initialEntries={[`/cases/7/drawings/${groupId}`]}>
      <Routes>
        <Route path="/cases/:caseId/drawings/:groupId" element={<DrawingSheetPage />} />
        <Route path="*" element={null} />
      </Routes>
      <Place />
    </MemoryRouter>,
  )
}

const actions = () => screen.getByRole('link', { name: /標位置/ }).closest('.action-bar') as HTMLElement
const versions = (...changes: Partial<CaseDocument>[]) => changes.map((change, index) => drawing(index + 1, '水電配置圖', { groupId: 1, version: index + 1, latest: index === changes.length - 1, createdAt: `2026-12-0${index + 1}T02:00:00Z`, ...change }))
const file = (name: string) => new File(['%PDF-1.4'], name, { type: 'application/pdf' })
const signed = { requestedAt: '2026-12-01T02:00:00Z', confirmedAt: '2026-12-02T02:00:00Z', confirmedBy: '王先生', signed: true }

describe('DrawingSheetPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    sessionStorage.clear()
  })

  it('opens the sheet large and steps through the drawings in the order of the cabinet', async () => {
    serveDrawings({ documents: [drawing(1, '客廳 3D'), drawing(2, '電視牆立面圖'), drawing(3, '平面配置圖'), drawing(4, '工程合約', { category: 'contract' })] })
    openSheet(3)
    expect(await screen.findByRole('heading', { name: '平面配置圖' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '平面配置圖 第 1 版' })).toHaveAttribute('src', '/api/documents/3/file?size=plan&v=original')
    expect(screen.getByText('1／3')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '上一張' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '下一張' }))
    expect(await screen.findByRole('heading', { name: '電視牆立面圖' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '下一張' }))
    expect(await screen.findByRole('heading', { name: '客廳 3D' })).toBeInTheDocument()
    expect(screen.getByTestId('place')).toHaveTextContent('/cases/7/drawings/1')
    expect(screen.queryByRole('button', { name: '下一張' })).not.toBeInTheDocument()
  })

  it('says so when the drawing is gone, and never opens a contract here', async () => {
    serveDrawings({ documents: [drawing(4, '工程合約', { category: 'contract' })] })
    openSheet(4)
    expect(await screen.findByText('這張圖面已經刪除了。')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '返回' })).toHaveAttribute('href', '/cases/7?tab=documents')
  })

  it('looks at an old version and lays two versions over each other', async () => {
    serveDrawings({ documents: versions({}, { preview: 'v2', note: '插座移到右側' }) })
    openSheet()
    const strip = await screen.findByRole('group', { name: '版本' })
    expect(within(strip).getByRole('button', { name: '第 2 版' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(within(strip).getByRole('button', { name: '第 1 版' }))
    expect(screen.getByRole('img', { name: '水電配置圖 第 1 版' })).toHaveAttribute('src', '/api/documents/1/file?size=plan&v=original')
    expect(screen.getByText('這是舊版。')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '看最新的第 2 版' }))
    expect(screen.getByText('插座移到右側')).toBeInTheDocument()

    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(390)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(400)
    fireEvent.click(screen.getByRole('button', { name: '比較兩版' }))
    const image = screen.getByRole('img', { name: '水電配置圖 第 2 版' })
    Object.defineProperties(image, { naturalWidth: { value: 800 }, naturalHeight: { value: 600 } })
    fireEvent.load(image)
    const slider = screen.getByRole('slider', { name: '左右拖曳，比較兩版' })
    expect(slider).toHaveAttribute('aria-valuenow', '50')
    fireEvent.keyDown(slider, { key: 'ArrowRight' })
    expect(slider).toHaveAttribute('aria-valuenow', '55')
    expect(screen.getByRole('img', { name: '第 1 版' })).toHaveAttribute('src', '/api/documents/1/file?size=plan&v=original')
    fireEvent.click(within(screen.getByRole('group', { name: '比較兩版' })).getByRole('button', { name: '第 1 版' }))
    expect(screen.queryByRole('slider')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '結束比較' }))
    expect(screen.queryByRole('img', { name: '第 1 版' })).not.toBeInTheDocument()
    vi.restoreAllMocks()
  })

  const phone = () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(400)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(300)
  }
  const load = (image: HTMLElement, width: number, height: number) => {
    Object.defineProperties(image, { naturalWidth: { value: width, configurable: true }, naturalHeight: { value: height, configurable: true } })
    fireEvent.load(image)
  }
  const dots = () => [...document.querySelectorAll<HTMLElement>('[data-dot]')].map(({ dataset }) => dataset.dot)
  const pinned = {
    marks: Array.from({ length: 7 }, (_, index) => ({ id: index + 1, number: index + 1, kind: index < 5 ? ('outlet' as const) : ('cabinet' as const), itemId: index + 1, x: (index + 1) / 10, y: 0.5 })),
    items: [{ kind: 'outlet' as const, id: 1, space: '客廳', title: '雙插 ×2', detail: '離地 30 cm' }],
  }

  it('opens with its pins on, names the tapped one and switches them off by kind', async () => {
    phone()
    serveDrawings({ documents: [drawing(1, '水電配置圖')], plan: pinned })
    openSheet()
    load(await screen.findByRole('img', { name: '水電配置圖 第 1 版' }), 800, 600)
    await waitFor(() => expect(dots()).toHaveLength(7))
    const stage = screen.getByRole('group', { name: '水電配置圖 第 1 版' })
    const tap = (clientX: number, clientY: number) => {
      const at = { clientX, clientY, pointerId: 1, isPrimary: true, button: 0 }
      fireEvent.pointerDown(stage, at)
      fireEvent.pointerUp(stage, at)
    }
    tap(40, 140)
    expect(screen.getByRole('link', { name: /雙插 ×2客廳・離地 30 cm/ })).toHaveAttribute('href', '/cases/7/drawings/1/pins?pin=1')
    tap(200, 20)
    expect(screen.queryByRole('link', { name: /雙插/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '插座 5' }))
    expect(dots()).toEqual(['6', '7'])
    fireEvent.click(screen.getByRole('button', { name: '圖釘 7' }))
    expect(dots()).toEqual([])
    vi.restoreAllMocks()
  })

  it('lists what moved between two versions, also when the pictures cannot be laid over each other', async () => {
    phone()
    const change = { kind: 'outlet' as const, space: '客廳', title: '雙插', groupId: 1, documentId: 1, drawing: '水電配置圖' }
    serveDrawings({
      documents: versions({}, { preview: 'v2', note: '插座移到右側' }),
      plan: pinned,
      earlierPins: { known: true, items: [], marks: [{ ...pinned.marks[0], x: 0.9 }, { ...pinned.marks[0], id: 99 }], changes: [{ ...change, change: 'moved', pinId: 1, number: 1 }, { ...change, change: 'removed', pinId: 99, title: '單插' }] },
    })
    openSheet()
    fireEvent.click(await screen.findByRole('button', { name: '比較兩版' }))
    const list = await screen.findByRole('region', { name: '圖釘的差別' })
    expect(within(list).getAllByRole('button').map(({ textContent }) => textContent)).toEqual(['移動1客廳 雙插插座', '拿掉客廳 單插插座'])
    expect(screen.getByText('第 2 版改了：插座移到右側')).toBeInTheDocument()
    load(screen.getByRole('img', { name: '水電配置圖 第 2 版' }), 800, 600)
    load(screen.getByRole('img', { name: '第 1 版' }), 800, 600)
    expect(screen.getByRole('button', { name: '左右對照' })).toBeInTheDocument()
    expect(dots()).toEqual(['1-before', '1-after', '99-before'])
    load(screen.getByRole('img', { name: '第 1 版' }), 600, 600)
    expect(screen.queryByRole('button', { name: '左右對照' })).not.toBeInTheDocument()
    expect(screen.getByText('兩版大小不同，疊起來對不準，請切換著看。')).toBeInTheDocument()
    fireEvent.click(within(list).getByRole('button', { name: /單插/ }))
    expect(screen.getByRole('button', { name: '第 1 版' })).toHaveAttribute('aria-pressed', 'true')
    expect(dots()).toEqual(['1-before', '99-before'])
    vi.restoreAllMocks()
  })

  it('says so when a version kept no pins, and when a PDF meets a picture', async () => {
    serveDrawings({ documents: versions({ contentType: 'application/pdf' }, { preview: 'v2' }) })
    openSheet()
    fireEvent.click(await screen.findByRole('button', { name: '比較兩版' }))
    expect(await screen.findByText('第 1 版沒有留下當時的圖釘，只能比較圖面。')).toBeInTheDocument()
    expect(screen.getByText('兩版一個是 PDF、一個是圖片，疊起來對不準，請切換著看。')).toBeInTheDocument()
  })

  it('uploads a new version into the same group', async () => {
    const server = {
      documents: versions({}),
      answer: ({ path, body }: { path: string; body: unknown }) => {
        if (path !== '/cases/7/documents') {
          return undefined
        }
        server.documents = versions({}, { note: String((body as FormData).get('note')) })
        return server.documents[1]
      },
    }
    const sent = serveDrawings(server)
    openSheet()
    await findRowMenu()
    fireEvent.click(screen.getByRole('button', { name: '上傳新版本' }))
    expect(screen.queryByLabelText('名稱')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '請業主確認這一版' })).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('選檔案'), { target: { files: [file('v2.pdf')] } })
    fireEvent.change(screen.getByLabelText('這版改了什麼'), { target: { value: '廚房插座移到右側' } })
    fireEvent.click(screen.getByRole('button', { name: '上傳' }))

    expect(await screen.findByText('✓ 已上傳第 2 版')).toBeInTheDocument()
    expect(await screen.findByText('廚房插座移到右側')).toBeInTheDocument()
    const form = sent[0].body as FormData
    expect([form.get('groupId'), form.get('title')]).toEqual(['1', '水電配置圖'])
  })

  it('tags a drawing with several trades, including one typed by hand', async () => {
    const server = {
      documents: versions({ trades: ['水電工程'] }),
      crews: [{ trade: '弱電', doneAt: null }],
      answer: ({ body }: { body: unknown }) => {
        server.documents = versions(body as { trades: string[] })
        return server.documents[0]
      },
    }
    const sent = serveDrawings(server)
    openSheet()
    expect(await screen.findByText('給水電工程看')).toBeInTheDocument()
    pickFromRowMenu('改工種')
    fireEvent.click(await screen.findByRole('button', { name: '弱電' }))
    expect(screen.getByRole('button', { name: '水電工程' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: '水電工程' }))
    fireEvent.change(screen.getByLabelText('給哪些工種看（選填，可複選）'), { target: { value: '空調' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存工種' }))

    expect(await screen.findByText('給弱電、空調看')).toBeInTheDocument()
    expect(sent).toEqual([{ method: 'PUT', path: '/documents/1/trades', body: { trades: ['弱電', '空調'] } }])
  })

  it('asks what changed and who it affects, then offers to tell the crew that has not seen it', async () => {
    const news = (note: string): CrewDrawingStatus => ({ documentId: 2, groupId: 1, title: '水電配置圖', version: 2, updatedAt: '2026-12-02T02:00:00Z', contentType: 'application/pdf', assignmentId: 5, trade: '水電', crewName: '阿明', startsOn: '2030-01-05', state: 'waiting', changes: [{ version: 2, updatedAt: '2026-12-02T02:00:00Z', note }] })
    const server = {
      documents: versions({ trades: ['水電'] }),
      crewViews: { crews: [] as CrewDrawingStatus[] },
      answer: ({ path, body }: { path: string; body: unknown }) => {
        if (path === '/schedule/5/link') {
          return { token: 'crewtok' }
        }
        const note = String((body as FormData).get('note'))
        server.documents = versions({ trades: ['水電'] }, { trades: ['水電'], note, needsCrewCheck: true })
        server.crewViews = { crews: [news(note)] }
        return server.documents[1]
      },
    }
    const sent = serveDrawings(server)
    openSheet()
    await findRowMenu()
    fireEvent.click(screen.getByRole('button', { name: '上傳新版本' }))
    expect(screen.getByRole('button', { name: '水電' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: '木作' }))
    fireEvent.click(screen.getByRole('button', { name: '位置' }))
    fireEvent.change(screen.getByLabelText('這版改了什麼'), { target: { value: '廚房插座右移' } })
    fireEvent.change(screen.getByLabelText('選檔案'), { target: { files: [file('v2.pdf')] } })
    fireEvent.click(screen.getByRole('button', { name: '上傳' }))

    expect(await screen.findByText('還有 1 組師傅沒看過新版')).toBeInTheDocument()
    const form = sent[0].body as FormData
    expect(form.get('note')).toBe('位置：廚房插座右移')
    expect(form.getAll('revisionTrades')).toEqual(['水電', '木作'])
    expect(form.get('affectsCrews')).toBe('true')
    fireEvent.click(within(actions()).getByRole('button', { name: 'LINE 傳給師傅：水電 阿明' }))
    const link = await screen.findByRole('link', { name: '傳到 LINE' })
    expect(decodeURIComponent(link.getAttribute('href') ?? '')).toContain('這版改了：位置：廚房插座右移')
    expect(link.getAttribute('href')).toContain('crewtok')
  })

  it('lets a new version skip the crews and keeps the version a crew has confirmed', async () => {
    const views = [{ documentId: 1, groupId: 1, title: '水電配置圖', version: 1, assignmentId: 5, trade: '水電', crewName: '阿明', at: '2026-12-02T03:00:00Z', by: '阿明' }]
    const sent = serveDrawings({ documents: versions({}, {}), crewViews: { views }, answer: () => versions({}, {}, {})[2] })
    openSheet()
    expect(await screen.findByText('師傅看過的紀錄（1）')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '第 1 版' }))
    expect(screen.getByText('這是舊版，師傅看過，留作紀錄。')).toBeInTheDocument()
    expect(within(openRowMenu()).queryByRole('menuitem', { name: /刪除/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '上傳新版本' }))
    fireEvent.click(screen.getByLabelText('不影響施工，師傅不用重看'))
    expect(screen.queryByLabelText('這次改版影響哪些工種（可複選）')).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('選檔案'), { target: { files: [file('v3.pdf')] } })
    fireEvent.click(screen.getByRole('button', { name: '上傳' }))
    await waitFor(() => expect(sent).toHaveLength(1))
    const form = sent[0].body as FormData
    expect(form.get('affectsCrews')).toBe('false')
    expect(form.getAll('revisionTrades')).toEqual([])
  })

  it('deletes the version on screen, and leaves the page with the last one', async () => {
    const server = {
      documents: versions({}, {}),
      answer: ({ path }: { path: string }) => {
        server.documents = server.documents.filter(({ id }) => path !== `/documents/${id}`)
      },
    }
    const sent = serveDrawings(server)
    openSheet()
    await findRowMenu()
    fireEvent.click(screen.getByRole('button', { name: '第 1 版' }))
    pickFromRowMenu('刪除第 1 版…')
    fireEvent.click(screen.getByRole('button', { name: /^確定刪除|^刪除/ }))
    await waitFor(() => expect(screen.queryByRole('group', { name: '版本' })).not.toBeInTheDocument())
    expect(sent.map(({ method, path }) => `${method} ${path}`)).toEqual(['DELETE /documents/1'])
    pickFromRowMenu('刪除第 2 版…')
    fireEvent.click(screen.getByRole('button', { name: /^確定刪除|^刪除/ }))
    await waitFor(() => expect(screen.getByTestId('place')).toHaveTextContent('/cases/7?tab=documents'))
  })

  it('asks the client to confirm the latest version and shows the waiting state', async () => {
    const asked = { requestedAt: new Date().toISOString(), confirmedAt: null, confirmedBy: '', signed: false, shareToken: 'tok' }
    const server = {
      documents: versions({ approval: signed }, {}),
      answer: ({ path }: { path: string }) => {
        const sentAt = path === '/share-links/tok/sent' ? { sentAt: new Date().toISOString() } : {}
        server.documents = versions({ approval: signed }, { approval: { ...asked, ...sentAt } })
        return path === '/documents/2/approval' ? { token: 'tok' } : undefined
      },
    }
    const sent = serveDrawings(server)
    openSheet()
    expect(await screen.findByText('尚未請業主確認（業主已確認 v1（12/2））')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '請業主確認這一版' }))
    expect(await screen.findByText('還沒傳給業主')).toBeInTheDocument()
    expect(screen.queryByText('業主還沒開啟連結')).not.toBeInTheDocument()
    expect(screen.getByText('簽名確認連結：傳給業主簽名確認這一版')).toBeInTheDocument()
    const send = screen.getByRole('link', { name: 'LINE 傳確認連結' })
    expect(actions()).toContainElement(send)
    expect(send).toHaveAttribute('href', expect.stringContaining('tok'))
    expect(sent.map(({ path }) => path)).toEqual(['/documents/2/approval'])
    fireEvent.click(send)
    expect(await screen.findByText('等業主簽名')).toBeInTheDocument()
    expect(sent.map(({ path }) => path)).toContain('/share-links/tok/sent')
    expect(within(openRowMenu()).getByRole('menuitem', { name: '再傳確認連結' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'LINE 提醒業主' })).not.toBeInTheDocument()
  })

  it('makes the reminder the main button after three days', async () => {
    const sent = serveDrawings({ documents: versions({ approval: { requestedAt: '2026-01-01T02:00:00Z', sentAt: '2026-01-01T02:00:00Z', confirmedAt: null, confirmedBy: '', signed: false, shareToken: 'old' } }) })
    openSheet()
    expect(await screen.findByText(/^傳出 \d+ 天還沒簽名$/)).toBeInTheDocument()
    fireEvent.click(within(actions()).getByRole('link', { name: 'LINE 提醒業主' }))
    await waitFor(() => expect(sent).toHaveLength(1))
  })

  it('shows the signature, and leaves marking places as the main button', async () => {
    serveDrawings({ documents: versions({ approval: signed }) })
    openSheet()
    expect(await screen.findByText('業主已確認 v1（12/2）')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '王先生 的簽名', hidden: true })).toHaveAttribute('src', '/api/signatures/drawing/1')
    expect(screen.getByRole('link', { name: /標位置/ })).toHaveClass('button--primary')
    expect(screen.queryByRole('button', { name: '請業主確認這一版' })).not.toBeInTheDocument()
  })

  it('labels the file link apart from the signature confirmation link', async () => {
    serveDrawings({ documents: versions({}), answer: () => ({ token: 'filetok' }) })
    openSheet()
    await findRowMenu()
    pickFromRowMenu('傳檔案連結')
    expect(await screen.findByText('檔案連結：只能看圖，傳給師傅或業主')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'LINE 傳檔案連結' })).toHaveAttribute('href', expect.stringContaining('filetok'))
    expect(screen.getByRole('button', { name: '請業主確認這一版' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '開原檔' })).toHaveAttribute('href', '/api/documents/1/file')
  })

  it('names the crew that has not seen new pins and tells them in LINE', async () => {
    const pins = [{ change: 'added' as const, pinId: 4, kind: 'outlet' as const, number: 4, space: '客廳', title: '雙插', groupId: 1, documentId: 1, drawing: '水電配置圖' }]
    serveDrawings({ documents: versions({}), crews: [{ id: 5, trade: '水電', crewName: '阿明', startsOn: '2030-01-05', endsOn: '2030-01-06', doneAt: null, contentChange: { pins } as never }], answer: () => ({ token: 'crewtok' }) })
    openSheet()
    expect(await screen.findByText('還有 1 組師傅沒看過圖上改的位置')).toBeInTheDocument()
    expect(screen.queryByText(/師傅都看過/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'LINE 傳給師傅：水電 阿明' }))
    const link = await screen.findByRole('link', { name: '傳到 LINE' })
    expect(decodeURIComponent(link.getAttribute('href') ?? '')).toContain('水電配置圖新增 1 個插座位置：4 號 客廳 雙插')
  })
})
