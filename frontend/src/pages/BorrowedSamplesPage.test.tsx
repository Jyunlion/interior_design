import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BorrowedSample, BorrowedSamplesInput } from '../api/types.ts'
import BorrowedSamplesPage from './BorrowedSamplesPage.tsx'

function sample(id: number, vendor: string, returnOn: string, name: string): BorrowedSample {
  return { id, vendor, returnOn, name, photoId: 0, borrowedOn: '2026-12-01', caseId: 3, caseName: '林宅', selectionId: 0, selectionName: '', materialId: 0, materialName: '', returnedAt: null }
}

const reply = (body: unknown, status = 200) => new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

let samples: BorrowedSample[]
let sent: { method: string; url: string; body: unknown }[]
let nextPhoto: number

function answer(url: string, method: string, body: Record<string, unknown>): Response {
  if (url.endsWith('/borrowed-sample-photos')) {
    return reply({ id: nextPhoto++ }, 201)
  }
  if (url.endsWith('/borrowed-samples/return')) {
    samples = samples.map((one) => ((body.ids as number[]).includes(one.id) ? { ...one, returnedAt: body.returned ? '2026-12-10T04:00:00Z' : null } : one))
    return reply(samples.filter(({ id }) => (body.ids as number[]).includes(id)))
  }
  if (url.endsWith('/borrowed-samples/extend')) {
    return reply(samples.filter(({ id }) => (body.ids as number[]).includes(id)).map((one) => ({ ...one, returnOn: body.returnOn })))
  }
  if (method === 'POST') {
    const input = body as unknown as BorrowedSamplesInput
    return reply(input.samples.map((piece, index) => ({ ...sample(20 + index, input.vendor, input.returnOn, piece.name), photoId: piece.photoId })), 201)
  }
  if (method === 'DELETE') {
    return reply(null, 204)
  }
  if (url.endsWith('/borrowed-samples')) {
    return reply({ samples, vendors: ['冠軍建材', '森木'] })
  }
  return reply(url.endsWith('/cases') ? [{ id: 3, name: '林宅' }, { id: 4, name: '陳宅' }] : [])
}

function open(path = '/catalog/materials/samples') {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/catalog/materials/samples" element={<BorrowedSamplesPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('BorrowedSamplesPage', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-12-10T04:00:00Z'), toFake: ['Date'] })
    localStorage.clear()
    nextPhoto = 71
    sent = []
    samples = [sample(1, '森木', '2026-12-24', '橡木皮'), sample(2, '冠軍建材', '2026-12-09', '灰色霧面'), sample(3, '冠軍建材', '2026-12-20', '米色亮面')]
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        const method = init?.method ?? 'GET'
        const body = typeof init?.body === 'string' ? JSON.parse(init.body) : {}
        if (method !== 'GET') {
          sent.push({ method, url, body })
        }
        return Promise.resolve(answer(url, method, body))
      }),
    )
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('lists the vendor waiting longest first and returns one sample with an undo in place', async () => {
    open()
    const late = await screen.findByRole('region', { name: '冠軍建材' })
    expect(screen.getAllByRole('region').map((shelf) => shelf.getAttribute('aria-label'))).toEqual(['冠軍建材', '森木'])
    expect(within(late).getByText('2 件・過了 1 天還沒還')).toBeTruthy()
    expect(within(late).getByRole('link', { name: 'LINE 約時間還：冠軍建材' }).getAttribute('href')).toContain(encodeURIComponent('灰色霧面'))
    fireEvent.click(within(late).getByRole('button', { name: '還了：灰色霧面' }))
    fireEvent.click(await within(late).findByRole('button', { name: '復原：灰色霧面' }))
    await within(late).findByRole('button', { name: '還了：灰色霧面' })
    expect(sent.map(({ body }) => body)).toEqual([
      { ids: [2], returned: true },
      { ids: [2], returned: false },
    ])
  })

  it('returns everything of a vendor in one tap and can take it back', async () => {
    open()
    fireEvent.click(await screen.findByRole('button', { name: '全部還了：冠軍建材' }))
    fireEvent.click(await screen.findByRole('button', { name: '復原：冠軍建材都還了' }))
    expect(await screen.findByRole('region', { name: '冠軍建材' })).toBeTruthy()
    expect(sent.map(({ body }) => body)).toEqual([
      { ids: [2, 3], returned: true },
      { ids: [2, 3], returned: false },
    ])
  })

  it('asks the vendor for more time and writes the new day down', async () => {
    open()
    fireEvent.click(await screen.findByRole('button', { name: '晚點還：冠軍建材' }))
    fireEvent.click(screen.getByRole('button', { name: /^兩週後/ }))
    expect(screen.getByRole('link', { name: 'LINE 問能不能延：冠軍建材' }).getAttribute('href')).toContain(encodeURIComponent('12/24（四）'))
    fireEvent.click(screen.getByRole('button', { name: '改成 12/24（四）' }))
    await waitFor(() => expect(sent).toEqual([{ method: 'POST', url: '/api/borrowed-samples/extend', body: { ids: [2, 3], returnOn: '2026-12-24' } }]))
    expect(await screen.findByRole('button', { name: '晚點還：冠軍建材' })).toBeTruthy()
  })

  it('saves two photos as two samples of the same vendor, two weeks by default', async () => {
    open()
    const camera = await screen.findByLabelText('拍樣品')
    fireEvent.change(camera, { target: { files: [new File(['a'], 'a.jpg', { type: 'image/jpeg' })] } })
    await screen.findByRole('textbox', { name: '樣品 1是什麼' })
    fireEvent.change(screen.getByLabelText('選照片'), { target: { files: [new File(['b'], 'b.jpg', { type: 'image/jpeg' })] } })
    fireEvent.change(await screen.findByRole('textbox', { name: '樣品 2是什麼' }), { target: { value: '黑色六角' } })
    fireEvent.click(screen.getByRole('button', { name: '冠軍建材' }))
    fireEvent.click(await screen.findByRole('button', { name: '林宅' }))
    fireEvent.click(screen.getByRole('button', { name: '存 2 件' }))
    await screen.findByText('已記下 2 件，冠軍建材 12/24（四）要還')
    expect(sent.at(-1)?.body).toEqual({
      vendor: '冠軍建材',
      returnOn: '2026-12-24',
      caseId: 3,
      selectionId: 0,
      materialId: 0,
      samples: [
        { photoId: 71, name: '' },
        { photoId: 72, name: '黑色六角' },
      ],
    })
  })

  it('says what is missing before saving', async () => {
    open('/catalog/materials/samples?item=new')
    fireEvent.click(await screen.findByRole('button', { name: '存' }))
    expect(screen.getByText('請拍一張照片，或寫是什麼樣品')).toBeTruthy()
    fireEvent.change(screen.getByRole('textbox', { name: '樣品 1是什麼' }), { target: { value: '布樣' } })
    fireEvent.click(screen.getByRole('button', { name: '存' }))
    expect(screen.getByText('請選或填跟誰借的')).toBeTruthy()
    expect(sent).toEqual([])
  })

  it('asks before deleting a sample', async () => {
    open('/catalog/materials/samples?item=2')
    fireEvent.click(await screen.findByRole('button', { name: '刪除這件樣品' }))
    fireEvent.click(screen.getByRole('button', { name: '確定刪除' }))
    await screen.findByText('已刪除')
    expect(sent).toEqual([{ method: 'DELETE', url: '/api/borrowed-samples/2', body: {} }])
    expect(screen.queryByText('灰色霧面')).toBeNull()
  })
})
