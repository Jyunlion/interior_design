import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import CaseCover from '../CaseCover.tsx'
import UnsavedEdits from '../UnsavedEdits.tsx'
import CoverSheet from './CoverSheet.tsx'

const saved = { id: 7, coverPhotoId: 12 }

function show(photos: { id: number; takenOn: string }[], status = 200) {
  const bodies: unknown[] = []
  vi.stubGlobal('fetch', vi.fn((_: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method === 'PUT') {
      bodies.push(JSON.parse(String(init.body)))
      return Promise.resolve(new Response(JSON.stringify(status === 200 ? saved : { error: 'invalid', message: '這張照片已經不在這個案件' }), { status, headers: { 'Content-Type': 'application/json' } }))
    }
    return Promise.resolve(new Response(JSON.stringify({ mode: 'auto', photos }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
  }))
  const onSaved = vi.fn()
  const onClose = vi.fn()
  render(<CoverSheet caseId={7} coverPhotoId={12} onClose={onClose} onSaved={onSaved} />)
  return { bodies, onSaved, onClose }
}

describe('CoverSheet', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('saves the tapped photo, the automatic one, or none', async () => {
    const { bodies, onSaved } = show([{ id: 12, takenOn: '2026-12-20' }, { id: 9, takenOn: '2026-12-18' }])
    expect(await screen.findByRole('button', { name: '用 2026/12/20 的照片', pressed: true })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '用 2026/12/18 的照片' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(saved))
    expect(bodies).toEqual([{ photoId: 9 }])
  })

  it('offers an upload when the case has no photo yet', async () => {
    show([])
    expect(await screen.findByLabelText('上傳封面照片')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '不放封面' })).toBeNull()
  })

  it('stays open and says why when saving failed', async () => {
    const { bodies, onSaved } = show([{ id: 12, takenOn: '2026-12-20' }], 422)
    fireEvent.click(await screen.findByRole('button', { name: '不放封面' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('這張照片已經不在這個案件')
    expect(bodies).toEqual([{ photoId: 0 }])
    expect(onSaved).not.toHaveBeenCalled()
  })
})

describe('what the client sees', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('has its own choice, shows the result, and never touches the case cover', async () => {
    const scheme = { id: 5, source: 'scheme', label: '純白' }
    const choices = { mode: 'auto', shown: scheme, photos: [scheme, { id: 8, source: 'site', label: '2026-12-20' }], drawings: [{ documentId: 3, title: '客廳 3D', preview: 'original' }], title: '', words: '', caseName: '信義住宅', clientName: '王先生' }
    const picked = { ...choices, mode: 'picked', shown: { id: 30, source: 'drawing', label: '客廳 3D' } }
    const sent: { url: string; body: unknown }[] = []
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'PUT') {
        sent.push({ url: String(input), body: JSON.parse(String(init.body)) })
      }
      return Promise.resolve(new Response(JSON.stringify(init?.method === 'PUT' ? picked : choices), { headers: { 'Content-Type': 'application/json' } }))
    }))
    const onSaved = vi.fn()
    render(<CoverSheet caseId={7} start="client" onClose={() => undefined} onSaved={onSaved} />)
    expect(await screen.findByRole('button', { name: '選定的方案 1：您選的「純白」', pressed: true })).toBeInTheDocument()
    expect(screen.queryByText('只有你看得到，業主的連結不會出現。')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '客廳 3D' }))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('✓ 已更新'))
    expect(screen.getByRole('figure', { name: '業主打開時的樣子' })).toHaveTextContent('信義住宅客廳 3D')
    expect(sent).toEqual([{ url: '/api/cases/7/client-photo', body: { documentId: 3 } }])
    expect(onSaved).not.toHaveBeenCalled()
  })

  it('previews the title, the sentence and the caption while typing, saves them, and asks before dropping them', async () => {
    const site = { id: 8, source: 'site', label: '2026-12-20' }
    const choices = { mode: 'auto', shown: site, photos: [site], drawings: [], title: '', words: '', caseName: '信義住宅', clientName: '王先生' }
    const sent: { url: string; body: Record<string, unknown> }[] = []
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method !== 'PUT') {
        return Promise.resolve(new Response(JSON.stringify(choices), { headers: { 'Content-Type': 'application/json' } }))
      }
      const body = JSON.parse(String(init.body))
      sent.push({ url: String(input), body })
      return Promise.resolve(new Response(JSON.stringify({ ...choices, title: body.title, words: body.words, shown: { ...site, caption: body.caption } }), { headers: { 'Content-Type': 'application/json' } }))
    }))
    const onClose = vi.fn()
    render(
      <UnsavedEdits>
        <CoverSheet caseId={7} start="client" onClose={onClose} onSaved={() => undefined} />
      </UnsavedEdits>,
    )
    const page = await screen.findByRole('figure', { name: '業主打開時的樣子' })
    expect(page).toHaveTextContent('信義住宅12/20（日）的工地')
    fireEvent.click(screen.getByRole('button', { name: '用「王先生的家」' }))
    fireEvent.change(screen.getByLabelText('想對業主說的一句話（選填）'), { target: { value: '廚房快好了' } })
    fireEvent.change(screen.getByLabelText('照片說明（選填）'), { target: { value: '您家的廚房' } })
    expect(page).toHaveTextContent('王先生的家您家的廚房廚房快好了')
    expect(sent).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: '關閉' }))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: '留下' }))
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '儲存文字' }))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('✓ 已更新'))
    expect(sent).toEqual([{ url: '/api/cases/7/client-cover', body: { title: '王先生的家', words: '廚房快好了', captionPhotoId: 8, caption: '您家的廚房' } }])
    fireEvent.click(screen.getByRole('button', { name: '關閉' }))
    expect(onClose).toHaveBeenCalledOnce()
  })
})

describe('CaseCover', () => {
  it('shows the stand-in instead of a broken picture', () => {
    const { container } = render(<CaseCover photoId={12} size={56}>林</CaseCover>)
    expect(screen.queryByText('林')).toBeNull()
    fireEvent.error(container.querySelector('img')!)
    expect(screen.getByText('林')).toBeInTheDocument()
    expect(container.querySelector('img')).toBeNull()
  })
})
