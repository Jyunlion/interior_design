import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { IDBFactory } from 'fake-indexeddb'
import { useEffect, useLayoutEffect, useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadPendingPhotos, savePendingPhoto } from '../lib/pendingPhotos.ts'
import PhotoUploader from './PhotoUploader.tsx'

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function Harness({ onPending, persistKey }: { onPending: (pending: number) => void; persistKey?: string }) {
  const [ids, setIds] = useState<number[]>([])
  return (
    <>
      <PhotoUploader caseId={7} photoIds={ids} onChange={setIds} onPendingChange={onPending} persistKey={persistKey} />
      <output data-testid="ids">{ids.join(',')}</output>
    </>
  )
}

function choosePhotos(...names: string[]) {
  const files = names.map((name) => new File(['x'], name, { type: 'image/jpeg' }))
  fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, { target: { files } })
}

function heldUploads() {
  const releases = new Map<string, () => void>()
  let nextId = 0
  return {
    waiting: () => releases.size,
    release: (name: string) => releases.get(name)?.(),
    upload: (file: File) => {
      const id = ++nextId
      return new Promise<{ id: number }>((resolve) => releases.set(file.name, () => resolve({ id })))
    },
  }
}

function BusyOwner({ uploads, persistKey }: { uploads: ReturnType<typeof heldUploads>; persistKey?: string }) {
  const [ids, setIds] = useState<number[]>([])
  useLayoutEffect(() => {
    if (ids.length === 1) {
      uploads.release('b.jpg')
    }
  }, [ids, uploads])
  useEffect(() => {
    if (ids.length === 1) {
      uploads.release('c.jpg')
    }
  }, [ids, uploads])
  return (
    <>
      <PhotoUploader upload={uploads.upload} photoIds={ids} onChange={setIds} persistKey={persistKey} />
      <output data-testid="ids">{ids.join(',')}</output>
    </>
  )
}

function choosePhoto() {
  const input = document.querySelector('input[type="file"]') as HTMLInputElement
  fireEvent.change(input, { target: { files: [new File(['x'], 'site.jpg', { type: 'image/jpeg' })] } })
}

async function flush(ms = 0) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

describe('PhotoUploader', () => {
  let pending: number[]

  beforeEach(() => {
    vi.useFakeTimers()
    pending = []
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('retries a dropped upload with backoff and keeps the photo', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(jsonResponse(503, { error: 'unavailable' }))
      .mockResolvedValueOnce(jsonResponse(201, { id: 42 }))
    vi.stubGlobal('fetch', fetchMock)
    render(<Harness onPending={(n) => pending.push(n)} />)

    choosePhoto()
    await flush()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(screen.getByLabelText('site.jpg：等待重試')).toBeInTheDocument()
    expect(pending.at(-1)).toBe(1)

    await flush(2000)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    await flush(4999)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    await flush(1)
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(screen.getByTestId('ids')).toHaveTextContent('42')
    expect(screen.queryByLabelText(/site\.jpg/)).not.toBeInTheDocument()
    expect(pending.at(-1)).toBe(0)
  })

  it('reports several photos one by one while the owner keeps re-rendering', async () => {
    let nextId = 0
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => jsonResponse(201, { id: ++nextId })))
    const uploaded: number[] = []
    const view = () => <PhotoUploader caseId={7} photoIds={[]} onUploaded={(id) => uploaded.push(id)} />
    const { rerender } = render(view())
    const files = ['a.jpg', 'b.jpg', 'c.jpg'].map((name) => new File(['x'], name, { type: 'image/jpeg' }))
    fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, { target: { files } })
    rerender(view())
    await flush()
    rerender(view())
    await flush()
    expect(uploaded).toEqual([1, 2, 3])
    expect(screen.queryByLabelText(/上傳中/)).not.toBeInTheDocument()
  })

  it('does not retry a rejected photo but offers manual retry and removal', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(413, { error: 'too_large', message: '照片太大' }))
      .mockResolvedValueOnce(jsonResponse(201, { id: 9 }))
    vi.stubGlobal('fetch', fetchMock)
    render(<Harness onPending={(n) => pending.push(n)} />)

    choosePhoto()
    await flush(60_000)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(screen.getByLabelText('site.jpg：上傳失敗')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('1 張照片上傳失敗：照片太大')
    expect(pending.at(-1)).toBe(1)

    fireEvent.click(screen.getByRole('button', { name: '重試' }))
    await flush()
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(screen.getByTestId('ids')).toHaveTextContent('9')
    expect(pending.at(-1)).toBe(0)
  })

  it('removes a failed photo on request', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(400, { error: 'invalid', message: '格式不支援' })))
    render(<Harness onPending={(n) => pending.push(n)} />)
    choosePhoto()
    await flush()
    fireEvent.click(screen.getByRole('button', { name: '移除' }))
    await flush()
    expect(screen.queryByLabelText(/site\.jpg/)).not.toBeInTheDocument()
    expect(pending.at(-1)).toBe(0)
  })

  it('waits while offline and uploads once the connection returns', async () => {
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(jsonResponse(201, { id: 5 }))
    vi.stubGlobal('fetch', fetchMock)
    render(<Harness onPending={(n) => pending.push(n)} />)

    choosePhoto()
    await flush(120_000)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(screen.getByText(/目前離線，1 張照片會在恢復連線後自動上傳/)).toBeInTheDocument()

    onLine.mockReturnValue(true)
    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    await flush()
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(screen.getByTestId('ids')).toHaveTextContent('5')
  })

  it('keeps retrying after the backoff runs out once the connection returns', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    vi.stubGlobal('fetch', fetchMock)
    render(<Harness onPending={(n) => pending.push(n)} />)

    choosePhoto()
    await flush(30_000)
    expect(fetchMock).toHaveBeenCalledTimes(4)
    expect(screen.getByLabelText('site.jpg：上傳失敗')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('網路不穩，請稍後再試')

    fetchMock.mockResolvedValueOnce(jsonResponse(201, { id: 8 }))
    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    await flush()
    expect(fetchMock).toHaveBeenCalledTimes(5)
    expect(screen.getByTestId('ids')).toHaveTextContent('8')
  })
})

describe('PhotoUploader when several photos finish almost together', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('keeps every photo when the next ones finish before the owner has settled', async () => {
    const uploads = heldUploads()
    render(<BusyOwner uploads={uploads} />)
    choosePhotos('a.jpg', 'b.jpg', 'c.jpg')
    await waitFor(() => expect(uploads.waiting()).toBe(3))
    uploads.release('a.jpg')
    await waitFor(() => expect(screen.queryByLabelText(/上傳中/)).not.toBeInTheDocument())
    expect(screen.getByTestId('ids')).toHaveTextContent('1,2,3')
  })

  it('keeps every photo resumed from the phone', async () => {
    vi.stubGlobal('indexedDB', new IDBFactory())
    for (const name of ['a.jpg', 'b.jpg', 'c.jpg']) {
      await savePendingPhoto('siteLog:7', name, new File(['x'], name, { type: 'image/jpeg' }))
    }
    const uploads = heldUploads()
    render(<BusyOwner uploads={uploads} persistKey="siteLog:7" />)
    await waitFor(() => expect(uploads.waiting()).toBe(3))
    uploads.release('a.jpg')
    await waitFor(() => expect(screen.queryByLabelText(/上傳中/)).not.toBeInTheDocument())
    expect(screen.getByTestId('ids')).toHaveTextContent('1,2,3')
    await waitFor(async () => expect(await loadPendingPhotos('siteLog:7')).toEqual([]))
  })
})

describe('PhotoUploader with a persist key', () => {
  beforeEach(() => {
    vi.stubGlobal('indexedDB', new IDBFactory())
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:preview'), revokeObjectURL: vi.fn() }))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('keeps a photo that has not uploaded yet and resumes it after the page reopens', async () => {
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    const first = render(<Harness onPending={() => undefined} persistKey="siteLog:7" />)
    choosePhoto()
    await waitFor(() => expect(screen.getByText(/1 張照片已暫存在這支手機/)).toBeInTheDocument())
    expect((await loadPendingPhotos('siteLog:7')).map((p) => p.name)).toEqual(['site.jpg'])
    first.unmount()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview')

    onLine.mockReturnValue(true)
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(201, { id: 31 }))
    vi.stubGlobal('fetch', fetchMock)
    render(<Harness onPending={() => undefined} persistKey="siteLog:7" />)
    await waitFor(() => expect(screen.getByTestId('ids')).toHaveTextContent('31'))
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await waitFor(async () => expect(await loadPendingPhotos('siteLog:7')).toEqual([]))
  })

  it('forgets a kept photo the designer removes', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    render(<Harness onPending={() => undefined} persistKey="siteLog:7" />)
    choosePhoto()
    await waitFor(() => expect(screen.getByText(/已暫存在這支手機/)).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: '移除' }))
    await waitFor(async () => expect(await loadPendingPhotos('siteLog:7')).toEqual([]))
    expect(screen.queryByLabelText(/site\.jpg/)).not.toBeInTheDocument()
  })

  it('does not keep photos without a persist key', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    render(<Harness onPending={() => undefined} />)
    choosePhoto()
    await waitFor(() => expect(screen.getByText(/請先不要關閉頁面/)).toBeInTheDocument())
    expect(await loadPendingPhotos('siteLog:7')).toEqual([])
  })
})
