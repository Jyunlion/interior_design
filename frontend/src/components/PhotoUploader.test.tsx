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
  const released = new Set<string>()
  let nextId = 0
  return {
    waiting: () => releases.size,
    release: (name: string) => {
      released.add(name)
      releases.get(name)?.()
    },
    upload: (file: File) => {
      const id = ++nextId
      return new Promise<{ id: number }>((resolve) => {
        releases.set(file.name, () => resolve({ id }))
        if (released.has(file.name)) {
          resolve({ id })
        }
      })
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

  it('counts photos handed over from another page as waiting until they are sent', async () => {
    const uploads = heldUploads()
    const onPending = vi.fn()
    const handed = [new File(['x'], 'b.jpg', { type: 'image/jpeg' })]
    render(<PhotoUploader upload={uploads.upload} takeChosen={() => handed.splice(0)} onPendingChange={onPending} />)
    await flush()
    expect(uploads.waiting()).toBe(1)
    expect(onPending).toHaveBeenLastCalledWith(1)
    uploads.release('b.jpg')
    await flush()
    expect(onPending).toHaveBeenLastCalledWith(0)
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

  it('sends one photo at a time so the server also numbers them in the order they were picked', async () => {
    const started: string[] = []
    const answers: (() => void)[] = []
    const upload = (file: File) =>
      new Promise<{ id: number }>((resolve) => {
        const id = started.push(file.name)
        answers.push(() => resolve({ id }))
      })
    render(<PhotoUploader upload={upload} />)
    choosePhotos('a.jpg', 'b.jpg')
    choosePhotos('c.jpg')
    await flush()
    expect(started).toEqual(['a.jpg'])
    answers[0]()
    await flush()
    answers[1]()
    await flush()
    expect(started).toEqual(['a.jpg', 'b.jpg', 'c.jpg'])
  })

  it('keeps the picking order when an earlier photo finishes last', async () => {
    const failing = new Set(['b.jpg'])
    const numbers: Record<string, number> = { 'a.jpg': 1, 'b.jpg': 2, 'c.jpg': 3, 'd.jpg': 4 }
    const upload = async (file: File) => {
      if (failing.delete(file.name)) {
        throw new TypeError('Failed to fetch')
      }
      return { id: numbers[file.name] }
    }
    const placed: number[] = []
    function Owner() {
      const [ids, setIds] = useState([90])
      return (
        <>
          <PhotoUploader upload={upload} photoIds={ids} onChange={setIds} onUploaded={(id, placeIn) => placed.splice(placeIn(placed), 0, id)} />
          <output data-testid="ids">{ids.join(',')}</output>
        </>
      )
    }
    render(<Owner />)
    choosePhotos('a.jpg', 'b.jpg', 'c.jpg')
    await flush()
    expect(screen.getByTestId('ids')).toHaveTextContent('90,1,3')
    choosePhotos('d.jpg')
    await flush(5000)
    expect(screen.getByTestId('ids')).toHaveTextContent('90,1,2,3,4')
    expect(placed).toEqual([1, 2, 3, 4])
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
    fireEvent.click(screen.getByRole('button', { name: '移除照片 site.jpg' }))
    await flush()
    expect(screen.queryByRole('figure', { name: /site\.jpg/ })).not.toBeInTheDocument()
    expect(pending.at(-1)).toBe(0)
  })

  it('puts a removed photo back in its place, tells what was removed and gives the focus back', () => {
    const Two = () => {
      const [ids, setIds] = useState([3, 4])
      return (
        <>
          <PhotoUploader caseId={7} photoIds={ids} onChange={setIds} />
          <output data-testid="ids">{ids.join(',')}</output>
        </>
      )
    }
    render(<Two />)
    const remove = screen.getByRole('button', { name: '移除照片 1' })
    remove.focus()
    fireEvent.click(remove)
    expect(screen.getByTestId('ids')).toHaveTextContent(/^4$/)
    const undo = screen.getByRole('button', { name: '復原「照片 1」' })
    expect(undo).toHaveFocus()
    expect(undo).toHaveAccessibleDescription('已刪除「照片 1」')
    expect(undo.closest('[role="status"]')).toHaveTextContent('已刪除「照片 1」')
    fireEvent.click(undo)
    expect(screen.getByTestId('ids')).toHaveTextContent(/^3,4$/)
    expect(screen.getByRole('button', { name: '移除照片 1' })).toHaveFocus()
    expect(screen.queryByRole('button', { name: /復原/ })).toBeNull()
  })

  it('offers no undo once another photo is chosen or the group is full', () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => undefined)))
    const view = render(<PhotoUploader caseId={7} photoIds={[3, 4]} onChange={() => undefined} />)
    fireEvent.click(screen.getByRole('button', { name: '移除照片 2' }))
    view.rerender(<PhotoUploader caseId={7} photoIds={[3, 5]} onChange={() => undefined} full />)
    expect(screen.queryByRole('button', { name: /復原/ })).toBeNull()
    view.rerender(<PhotoUploader caseId={7} photoIds={[3]} onChange={() => undefined} />)
    expect(screen.getByRole('button', { name: '復原「照片 2」' })).toBeInTheDocument()
    choosePhoto()
    expect(screen.queryByRole('button', { name: /復原/ })).toBeNull()
  })

  it('uploads a removed waiting photo again after an undo', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(413, { error: 'too_large', message: '照片太大' }))
      .mockResolvedValueOnce(jsonResponse(201, { id: 9 }))
    vi.stubGlobal('fetch', fetchMock)
    render(<Harness onPending={(n) => pending.push(n)} />)
    choosePhoto()
    await flush()
    fireEvent.click(screen.getByRole('button', { name: '移除照片 site.jpg' }))
    expect(pending.at(-1)).toBe(0)
    fireEvent.click(screen.getByRole('button', { name: '復原「照片 site.jpg」' }))
    await flush()
    expect(screen.getByTestId('ids')).toHaveTextContent('9')
    expect(fetchMock).toHaveBeenCalledTimes(2)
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
    await waitFor(() => expect(uploads.waiting()).toBe(1))
    uploads.release('a.jpg')
    await waitFor(() => expect(screen.getByTestId('ids')).toHaveTextContent('1,2,3'))
    await waitFor(() => expect(screen.queryByLabelText(/上傳中/)).not.toBeInTheDocument())
  })

  it('keeps every photo resumed from the phone', async () => {
    vi.stubGlobal('indexedDB', new IDBFactory())
    for (const name of ['a.jpg', 'b.jpg', 'c.jpg']) {
      await savePendingPhoto('siteLog:7', name, new File(['x'], name, { type: 'image/jpeg' }))
    }
    const uploads = heldUploads()
    render(<BusyOwner uploads={uploads} persistKey="siteLog:7" />)
    await waitFor(() => expect(uploads.waiting()).toBe(1))
    uploads.release('a.jpg')
    await waitFor(() => expect(screen.getByTestId('ids')).toHaveTextContent('1,2,3'))
    await waitFor(() => expect(screen.queryByLabelText(/上傳中/)).not.toBeInTheDocument())
    await waitFor(async () => expect(await loadPendingPhotos('siteLog:7')).toEqual([]))
  })
})

function holdNextDatabaseOpen() {
  const database = indexedDB
  const held = {} as { result: IDBDatabase; onsuccess: () => void }
  let waiting = true
  vi.stubGlobal('indexedDB', {
    open: (name: string, version: number) => {
      if (!waiting) {
        return database.open(name, version)
      }
      waiting = false
      return held
    },
  })
  return () => {
    const opening = database.open('pendingPhotos', 1)
    opening.onsuccess = () => {
      held.result = opening.result
      held.onsuccess()
    }
  }
}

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
    await waitFor(() => expect(screen.getByText(/1 張照片已暫存在這台裝置/)).toBeInTheDocument())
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

  it('shows a photo once when it was chosen before the photos kept earlier were read', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    await savePendingPhoto('siteLog:7', 'earlier.jpg', new File(['x'], 'earlier.jpg', { type: 'image/jpeg' }))
    const release = holdNextDatabaseOpen()
    render(<Harness onPending={() => undefined} persistKey="siteLog:7" />)
    choosePhoto()
    await waitFor(() => expect(screen.getByText(/1 張照片已暫存在這台裝置/)).toBeInTheDocument())
    release()
    expect(await screen.findByRole('button', { name: '移除照片 earlier.jpg' })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: '移除照片 site.jpg' })).toHaveLength(1)
  })

  it('forgets a kept photo the designer removes', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    render(<Harness onPending={() => undefined} persistKey="siteLog:7" />)
    choosePhoto()
    await waitFor(() => expect(screen.getByText(/已暫存在這台裝置/)).toBeInTheDocument())
    fireEvent.click(await screen.findByRole('button', { name: '移除照片 site.jpg' }))
    await waitFor(async () => expect(await loadPendingPhotos('siteLog:7')).toEqual([]))
    await waitFor(() => expect(screen.queryByRole('figure', { name: /site\.jpg/ })).not.toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: '復原「照片 site.jpg」' }))
    await waitFor(async () => expect((await loadPendingPhotos('siteLog:7')).map((p) => p.name)).toEqual(['site.jpg']))
    expect(await screen.findByRole('figure', { name: /site\.jpg/ })).toBeInTheDocument()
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
