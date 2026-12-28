import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import BusyPhotos from './BusyPhotos.tsx'

const slow = '/api/share/abc/photos/1?size=thumb'
const other = '/api/share/abc/photos/2'

function answers(statusOf: (path: string) => number) {
  const asked: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((src: string, init?: RequestInit) => {
      const { pathname, search } = new URL(src, location.href)
      asked.push(`${init?.method} ${pathname}${search}`)
      const status = statusOf(pathname + search)
      return status === 0 ? Promise.reject(new TypeError('offline')) : Promise.resolve(new Response(null, { status }))
    }),
  )
  return asked
}

function watchReloads(photo: HTMLElement) {
  const reloads = vi.fn()
  new MutationObserver(reloads).observe(photo, { attributes: true, attributeFilter: ['src'] })
  return reloads
}

const settled = () => act(() => new Promise((done) => setTimeout(done)))

describe('BusyPhotos', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('says to wait once when photos were refused, and loads just those again without touching what was typed', async () => {
    const asked = answers(() => 429)
    render(
      <>
        <input aria-label="留言" />
        <img src={slow} alt="客廳" />
        <img src={other} alt="主臥" />
        <img src="/api/share/abc/photos/3" alt="廚房" />
        <BusyPhotos />
      </>,
    )
    fireEvent.change(screen.getByLabelText('留言'), { target: { value: '想換淺一點' } })
    const [living, bedroom, kitchen] = ['客廳', '主臥', '廚房'].map((name) => watchReloads(screen.getByAltText(name)))
    fireEvent.error(screen.getByAltText('客廳'))
    fireEvent.error(screen.getByAltText('主臥'))
    expect(await screen.findByRole('alert')).toHaveTextContent('請等一分鐘再試')
    expect(asked).toEqual([`HEAD ${slow}`])

    fireEvent.click(screen.getByRole('button', { name: '重新載入照片' }))
    expect(screen.queryByRole('alert')).toBeNull()
    await settled()
    expect([living, bedroom, kitchen].map((reloads) => reloads.mock.calls.length)).toEqual([1, 1, 0])
    expect(screen.getByLabelText('留言')).toHaveValue('想換淺一點')

    fireEvent.error(screen.getByAltText('客廳'))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
  })

  it('loads a photo again by itself once when the limit has already passed, and leaves a broken one alone', async () => {
    const asked = answers(() => 200)
    render(
      <>
        <img src={slow} alt="客廳" />
        <BusyPhotos />
      </>,
    )
    const reloads = watchReloads(screen.getByAltText('客廳'))
    fireEvent.error(screen.getByAltText('客廳'))
    await waitFor(() => expect(reloads).toHaveBeenCalledTimes(1))
    fireEvent.error(screen.getByAltText('客廳'))
    await waitFor(() => expect(asked).toHaveLength(2))
    await settled()
    expect(reloads).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('stays quiet about deleted photos, lost connections and pictures that are not from the link', async () => {
    const asked = answers((path) => (path === slow ? 404 : 0))
    render(
      <>
        <img src={slow} alt="客廳" />
        <img src={other} alt="主臥" />
        <img src="/api/studio-logo/1" alt="標誌" />
        <BusyPhotos />
      </>,
    )
    for (const name of ['標誌', '客廳', '主臥']) {
      fireEvent.error(screen.getByAltText(name))
    }
    await waitFor(() => expect(asked).toEqual([`HEAD ${slow}`, `HEAD ${other}`]))
    await settled()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('shows up inside the photo viewer that is open, and moves to the page when it closes', async () => {
    answers(() => 429)
    const page = (viewing: boolean) => (
      <>
        {viewing && (
          <div role="dialog" aria-modal="true" aria-label="看大圖">
            <img src={slow} alt="客廳" />
          </div>
        )}
        <BusyPhotos />
      </>
    )
    const { rerender } = render(page(true))
    fireEvent.error(screen.getByAltText('客廳'))
    expect(await within(screen.getByRole('dialog', { name: '看大圖' })).findByRole('alert')).toBeInTheDocument()
    rerender(page(false))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
