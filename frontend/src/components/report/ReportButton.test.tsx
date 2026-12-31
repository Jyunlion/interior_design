import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import PageHeader from '../PageHeader.tsx'

function open() {
  render(
    <MemoryRouter initialEntries={['/']}>
      <PageHeader title="報價單" />
    </MemoryRouter>,
  )
  fireEvent.click(screen.getByRole('button', { name: '卡住了，回報這一頁' }))
  return screen.findByRole('dialog', { name: '回報卡住的地方' })
}

function answerWith(status: number, body: unknown) {
  const sent: FormData[] = []
  vi.stubGlobal('fetch', vi.fn((_: RequestInfo | URL, init?: RequestInit) => {
    sent.push(init?.body as FormData)
    return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))
  }))
  return sent
}

const saved = { id: 12, page: '/quotes/4?case=1', title: '報價單', note: '找不到怎麼改單價', screen: '390x844', device: '', hasPhoto: true, createdAt: '2026-12-31T02:00:00Z', resolvedAt: null }

describe('reporting where the designer got stuck', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/quotes/4?case=1')
    vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width: 1440, height: 720, close: () => undefined })))
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    window.history.replaceState(null, '', '/')
  })

  it('asks for a word or a picture, then sends both with the page it was opened on', async () => {
    const sent = answerWith(201, saved)
    await open()
    fireEvent.click(screen.getByRole('button', { name: '送出' }))
    expect(await screen.findByText('請寫一句或加一張圖')).toBeInTheDocument()
    expect(sent).toHaveLength(0)

    fireEvent.change(screen.getByLabelText('想做什麼、卡在哪裡'), { target: { value: ' 找不到怎麼改單價 ' } })
    const shot = new File(['x'], 'shot.png', { type: 'image/png' })
    fireEvent.change(screen.getByLabelText('＋ 加截圖或照片'), { target: { files: [shot] } })
    await waitFor(() => expect(screen.getByRole('img', { name: '要附的圖' })).toHaveAttribute('width', '720'))
    fireEvent.click(screen.getByRole('button', { name: '送出' }))
    expect(await screen.findByRole('status')).toHaveTextContent('已記下「報價單」這一頁')
    expect(Object.fromEntries([...sent[0].entries()].filter(([name]) => name !== 'photo'))).toEqual({ page: '/quotes/4?case=1', title: '報價單', note: '找不到怎麼改單價', screen: `${window.innerWidth}x${window.innerHeight}` })
    expect((sent[0].get('photo') as File).name).toBe('shot.png')
    const text = new URL(screen.getByRole('link', { name: '也用 LINE 告訴開發者' }).getAttribute('href') ?? '').searchParams.get('text')
    expect(text).toContain('回報 #12：報價單\n找不到怎麼改單價\n')
    expect(text).toContain('/quotes/4?case=1')
  })

  it('says so when this phone cannot show the picture, and still offers to take it out', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn(async () => Promise.reject(new Error('unsupported'))))
    await open()
    fireEvent.change(screen.getByLabelText('＋ 加截圖或照片'), { target: { files: [new File(['x'], 'shot.heic', { type: 'image/heic' })] } })
    expect(await screen.findByText('已附上圖片，這支手機無法預覽')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '移除' }))
    expect(screen.getByLabelText('＋ 加截圖或照片')).toBeInTheDocument()
  })

  it('keeps what was written when sending fails or the sheet is closed', async () => {
    answerWith(500, { error: 'server_error', message: '系統忙碌中，請稍後再試' })
    await open()
    fireEvent.change(screen.getByLabelText('想做什麼、卡在哪裡'), { target: { value: '看不懂毛利' } })
    fireEvent.click(screen.getByRole('button', { name: '送出' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('系統忙碌中')
    fireEvent.click(screen.getByRole('button', { name: '關閉' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    cleanup()
    await open()
    expect(screen.getByLabelText('想做什麼、卡在哪裡')).toHaveValue('看不懂毛利')
  })
})
