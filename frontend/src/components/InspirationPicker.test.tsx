import { fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Inspiration } from '../api/types.ts'
import { inspiration, serveJson } from '../test/inspirations.ts'
import { renderInRouter } from '../test/router.tsx'
import InspirationPicker from './InspirationPicker.tsx'

const photos = [
  inspiration(1, { room: 'living', styles: ['nordic'] }),
  inspiration(2, { room: 'living', styles: ['nordic'] }),
  inspiration(3, { room: 'living', styles: ['nordic'] }),
  inspiration(4, { room: 'bath' }),
]

function open(list: Inspiration[] = photos) {
  const sent = serveJson(({ url }) => {
    if (url.endsWith('/proposal-items-from-inspirations')) {
      return [{ photoId: 90, title: '', spec: '' }]
    }
    if (url.endsWith('/first-meeting')) {
      return { answers: [{ key: 'stylesLiked', picked: ['nordic'], value: '', note: '', skipped: false }], intake: null, photos: [] }
    }
    if (url.endsWith('/cases/7/inspirations')) {
      return [
        { photoId: 60, inspirationId: 1, liked: false, disliked: false },
        { photoId: 61, inspirationId: 2, liked: false, disliked: true },
      ]
    }
    return { photos: list, limit: 1000 }
  })
  const onAdd = vi.fn()
  const onClose = vi.fn()
  renderInRouter(<InspirationPicker caseId={7} space="客廳" placed={[60]} onAdd={onAdd} onClose={onClose} />)
  return { sent, onAdd, onClose }
}

describe('InspirationPicker', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('opens on the room and liked styles, marks earlier dislikes and adds in the tapped order', async () => {
    const { sent, onAdd, onClose } = open()
    expect(await screen.findByText('業主喜歡北歐')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '客廳' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: /已在這區$/ })).toBeDisabled()
    expect(screen.queryByRole('button', { name: /^照片 4/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '照片 3，客廳、北歐' }))
    fireEvent.click(screen.getByRole('button', { name: '照片 2，客廳、北歐，業主不要' }))
    fireEvent.click(screen.getByRole('button', { name: '加入 2 張' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(sent.at(-1)?.body).toEqual({ ids: [3, 2] })
    expect(onAdd).toHaveBeenCalledWith([{ photoId: 90, title: '', spec: '' }])
  })

  it('leads to adding photos when the library is empty', async () => {
    open([])
    expect(await screen.findByRole('link', { name: '加照片到圖庫' })).toHaveAttribute('href', '/catalog/inspiration/new')
  })
})
