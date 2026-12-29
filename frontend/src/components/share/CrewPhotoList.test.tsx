import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ShareCrew, ShareView } from '../../api/types.ts'
import CrewView from './CrewView.tsx'

vi.mock('../../lib/photoResize.ts', () => ({ shrinkPhoto: (file: File) => Promise.resolve(file) }))

const base: ShareCrew = {
  trade: '水電', crewName: '阿明', startsOn: '2026-12-14', endsOn: '2026-12-16', note: '', siteRules: '', confirmedAt: '2026-12-10T02:00:00Z', confirmedBy: '阿明',
  doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], drawings: [], reschedule: null, neighbors: [], work: { hasConfirmedQuote: false, items: [] },
  photoItems: [{ id: 5, name: '給水管走向', photoIds: [] }, { id: 6, name: '試壓表', photoIds: [] }],
}

function Harness() {
  const [crew, setCrew] = useState(base)
  return <CrewView token="abc" crew={crew} address="" onUpdated={(view) => view.kind === 'crew' && view.crew && setCrew(view.crew)} />
}

function stubServer() {
  const calls: { url: string; body: unknown }[] = []
  const after: ShareView = { kind: 'crew', case: { name: '林宅', address: '', clientName: '' }, crew: { ...base, doneAt: '2026-12-16T08:00:00Z', doneBy: '阿明' } }
  let nextId = 80
  vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    calls.push({ url, body: typeof init?.body === 'string' ? JSON.parse(init.body) : null })
    if (url.endsWith('/remove')) {
      return Promise.resolve(new Response(null, { status: 204 }))
    }
    const body = url.endsWith('/photos') ? { id: nextId++ } : after
    return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
  }))
  return calls
}

function takePhoto(name: string) {
  fireEvent.change(screen.getByLabelText(`拍照：${name}`), { target: { files: [new File(['x'], 'a.jpg', { type: 'image/jpeg' })] } })
}

describe('CrewPhotoList', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('shows the count before the date is confirmed and marks it red only once the work started', async () => {
    stubServer()
    render(<CrewView token="abc" crew={{ ...base, confirmedAt: null, confirmedBy: '' }} address="" onUpdated={() => {}} />)
    expect(screen.getByText('還差 2 項')).not.toHaveClass('share-fold__meta--danger')
    expect(screen.getByText('還差 2 項').closest('details')).not.toHaveAttribute('open')
    takePhoto('給水管走向')
    expect(await screen.findByText('還差 1 項')).toBeInTheDocument()
    cleanup()
    render(<Harness />)
    expect(screen.getByText('還差 2 項')).toHaveClass('share-fold__meta--danger')
  })

  it('takes the answer of the crew as an answer until the designer objects', () => {
    stubServer()
    const answered = (change: object) => <CrewView token="abc" crew={{ ...base, doneAt: '2026-12-16T08:00:00Z', doneBy: '阿明', photoItems: (base.photoItems ?? []).map((item) => ({ ...item, ...change })) }} address="" onUpdated={() => {}} />
    const { rerender } = render(answered({ answer: '這次沒做這項' }))
    expect(screen.getAllByText('你說這次沒做，等設計師確認')).toHaveLength(2)
    expect(screen.getByText('等設計師確認')).not.toHaveClass('share-fold__meta--danger')
    expect(screen.queryByText(/還差/)).toBeNull()
    rerender(answered({ answer: '已經封起來了' }))
    expect(screen.getAllByText('你說「已經封起來了」，等設計師確認')).toHaveLength(2)
    rerender(answered({ askedAgain: true }))
    expect(screen.getAllByText('設計師請你補拍，拍不到請 LINE 設計師')).toHaveLength(2)
    expect(screen.getByText('還差 2 項')).toHaveClass('share-fold__meta--danger')
  })

  it('tells the covering crew to wait only while photos of the work below are missing', () => {
    const covering = (coverHolds?: ShareCrew['coverHolds']) => <CrewView token="abc" crew={{ ...base, trade: '磁磚', photoItems: [], coverHolds }} address="" onUpdated={() => {}} />
    const { rerender } = render(covering([{ trade: '防水', names: ['防水層與轉角', '試水水位'] }]))
    expect(screen.getByRole('region', { name: '先不要做' })).toHaveTextContent('先別蓋上去，等設計師通知：防水還沒拍照：防水層與轉角、試水水位')
    rerender(covering())
    expect(screen.queryByText('先別蓋上去，等設計師通知')).toBeNull()
  })

  it('takes a photo per item, lets the crew take it back, and reports done without asking once all are there', async () => {
    const calls = stubServer()
    render(<Harness />)
    expect(screen.getByText('還差 2 項')).toBeInTheDocument()
    takePhoto('給水管走向')
    expect(await screen.findByText('還差 1 項')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '刪除給水管走向照片' }))
    expect(calls).toHaveLength(1)
    const ask = screen.getByRole('alertdialog', { name: '刪除給水管走向照片' })
    expect(ask).toHaveTextContent('這一項會變回「還沒拍」')
    fireEvent.click(within(ask).getByRole('button', { name: '不刪除' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '刪除給水管走向照片' }))
    fireEvent.click(screen.getByRole('button', { name: '確定刪除' }))
    expect(await screen.findByText('還差 2 項')).toBeInTheDocument()
    expect(calls.map((call) => call.url)).toEqual(['/api/share/abc/photo-items/5/photos', '/api/share/abc/photo-items/5/photos/80/remove'])
    takePhoto('給水管走向')
    takePhoto('試壓表')
    expect(await screen.findByText('都拍好了')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '做完了，回報完工' }))
    fireEvent.click(screen.getByRole('button', { name: '送出完工回報' }))
    await screen.findByText(/已於 .* 回報完工/)
    expect(calls.at(-1)?.body).not.toHaveProperty('photosMissingReason')
  })

  it('lets the crew undo a photo from an earlier visit even after reporting done, but not one the designer relies on', async () => {
    const calls = stubServer()
    const photoItems = [{ id: 5, name: '給水管走向', photoIds: [71, 72], removableIds: [72] }]
    render(<CrewView token="abc" crew={{ ...base, doneAt: '2026-12-16T08:00:00Z', doneBy: '阿明', photoItems }} address="" onUpdated={() => {}} />)
    expect(screen.queryByRole('button', { name: '刪除給水管走向第 1 張照片' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '刪除給水管走向第 2 張照片' }))
    fireEvent.click(screen.getByRole('button', { name: '確定刪除' }))
    expect(await screen.findByText('✓ 已拍 1 張')).toBeInTheDocument()
    expect(calls.map((call) => call.url)).toEqual(['/api/share/abc/photo-items/5/photos/72/remove'])
  })

  it('keeps a photo that is still uploading when the crew confirms the entry', async () => {
    let finishUpload: (response: Response) => void = () => {}
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((resolve) => (finishUpload = resolve))))
    const view = (crew: typeof base) => <CrewView token="abc" crew={crew} address="" onUpdated={() => {}} />
    const { rerender } = render(view({ ...base, confirmedAt: null, confirmedBy: '' }))
    takePhoto('給水管走向')
    rerender(view(base))
    await waitFor(() => expect(fetch).toHaveBeenCalled())
    finishUpload(new Response(JSON.stringify({ id: 90 }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    expect(await screen.findByText('還差 1 項')).toBeInTheDocument()
  })

  it('asks once about missing items and reports done with the chosen reason', async () => {
    const calls = stubServer()
    render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: '做完了，回報完工' }))
    fireEvent.click(screen.getByRole('button', { name: '送出完工回報' }))
    const ask = screen.getByRole('alertdialog', { name: '確認回報完工' })
    expect(ask).toHaveTextContent('還有 2 項沒拍：給水管走向、試壓表')
    const confirm = within(ask).getByRole('button', { name: '確定回報' })
    expect(confirm).toBeDisabled()
    expect(calls).toEqual([])
    fireEvent.click(within(ask).getByRole('button', { name: '先去拍' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(within(screen.getByRole('form', { name: '完工回報' })).getByText('還差 2 項')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '送出完工回報' }))
    fireEvent.click(screen.getByRole('button', { name: '已經封起來了' }))
    fireEvent.click(screen.getByRole('button', { name: '確定回報' }))
    await waitFor(() => expect(calls.at(-1)?.body).toMatchObject({ name: '阿明', photosMissingReason: '已經封起來了' }))
  })
})
