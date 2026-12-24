import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import CaseCover from '../CaseCover.tsx'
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
    const choices = { mode: 'auto', shown: scheme, photos: [scheme, { id: 8, source: 'site', label: '2026-12-20' }], drawings: [{ documentId: 3, title: '客廳 3D', preview: 'original' }] }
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
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('✓ 已更新 客廳 3D'))
    expect(sent).toEqual([{ url: '/api/cases/7/client-photo', body: { documentId: 3 } }])
    expect(onSaved).not.toHaveBeenCalled()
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
