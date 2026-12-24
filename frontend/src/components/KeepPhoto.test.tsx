import { fireEvent, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useKeptPhotos } from '../lib/useKeptPhotos.ts'
import { serveJson } from '../test/inspirations.ts'
import { renderInRouter } from '../test/router.tsx'
import KeepPhoto, { KeepPhotoNotice } from './KeepPhoto.tsx'

function Photos() {
  const kept = useKeptPhotos(7)
  return (
    <>
      <KeepPhoto kept={kept} photoId={1} label="客廳完工後" room="living" />
      <KeepPhoto kept={kept} photoId={2} label="浴室完工後" room="bath" />
      <KeepPhotoNotice kept={kept} photoIds={[1, 2]} />
    </>
  )
}

describe('KeepPhoto', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('saves with one tap and then leads to the library photo', async () => {
    const sent = serveJson(({ method }) => (method === 'POST' ? { id: 31, created: true } : [{ photoId: 2, inspirationId: 30, liked: false, disliked: false }]))
    renderInRouter(<Photos />)
    expect(await screen.findByRole('link', { name: '看靈感圖庫裡的浴室完工後' })).toHaveAttribute('href', '/catalog/inspiration?photo=30')
    fireEvent.click(screen.getByRole('button', { name: '存到靈感圖庫：客廳完工後' }))
    expect(await screen.findByRole('status')).toHaveTextContent('✓ 已存到靈感圖庫')
    expect(sent.at(-1)).toEqual({ method: 'POST', url: '/api/photos/1/inspiration', body: { room: 'living' } })
    expect(screen.getByRole('link', { name: '看靈感圖庫裡的客廳完工後' })).toHaveAttribute('href', '/catalog/inspiration?photo=31')
  })

  it('says why saving failed', async () => {
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => (init?.method === 'POST' ? new Response(JSON.stringify({ error: 'limit', message: '靈感圖庫滿了' }), { status: 409, headers: { 'Content-Type': 'application/json' } }) : new Response('[]', { status: 200 }))))
    renderInRouter(<Photos />)
    fireEvent.click(await screen.findByRole('button', { name: '存到靈感圖庫：客廳完工後' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('靈感圖庫滿了')
  })
})
