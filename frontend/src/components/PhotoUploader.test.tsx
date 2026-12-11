import { act, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import PhotoUploader from './PhotoUploader.tsx'

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function Harness({ onPending }: { onPending: (pending: number) => void }) {
  const [ids, setIds] = useState<number[]>([])
  return (
    <>
      <PhotoUploader caseId={7} photoIds={ids} onChange={setIds} onPendingChange={onPending} />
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
