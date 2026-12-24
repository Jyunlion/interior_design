import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { FirstMeeting, Inspiration } from '../api/types.ts'
import { emptyLifestyle } from '../lib/intakeLifestyle.ts'
import { inspiration, serveJson } from '../test/inspirations.ts'
import FirstMeetingPage from './FirstMeetingPage.tsx'

const cream = { styles: ['cream'], room: 'living' }
const industrial = { styles: ['industrial'], room: 'kitchen' }
const photos = [inspiration(1, cream), inspiration(2, cream), inspiration(3, cream), inspiration(4, industrial), inspiration(5, industrial), inspiration(6, industrial), inspiration(7)]

const blank: FirstMeeting = { case: { name: '林宅', budget: 0, areaPing: 0, startOn: '', finishOn: '', siteRules: '' }, answers: [], ownQuestions: [], needs: [], rooms: [], intake: null, photos: [], done: false }

function Arrived() {
  const { pathname, state } = useLocation()
  return <p>{`${pathname} ${JSON.stringify(state)}`}</p>
}

type Listed = { id: number; groupId: number; version: number; status: string }

function show({ meeting = {}, library = photos, path = '', proposals = [] }: { meeting?: Partial<FirstMeeting>; library?: Inspiration[]; path?: string; proposals?: Listed[] } = {}) {
  const sent = serveJson(({ method, url, body }) => {
    if (url.endsWith('/inspirations')) {
      return { photos: library, limit: 1000 }
    }
    if (url.endsWith('/proposals')) {
      return method === 'POST' ? { id: 77 } : proposals
    }
    return { ...blank, ...meeting, ...(method === 'POST' ? { photos: (body as { photos: FirstMeeting['photos'] }).photos } : {}) }
  })
  const page = render(
    <MemoryRouter initialEntries={[`/cases/1/first-meeting/photos${path}`]}>
      <Routes>
        <Route path="/cases/:caseId/first-meeting/:view?" element={<FirstMeetingPage />} />
        <Route path="/proposals/:proposalId" element={<Arrived />} />
      </Routes>
    </MemoryRouter>,
  )
  return { sent, page }
}

function keepDraft(marks: [number, string][], ids = photos.map(({ id }) => id)) {
  const chosen = photos.filter(({ id }) => ids.includes(id)).map(({ id, room, styles }) => ({ id, room, styles }))
  localStorage.setItem('stylePhotos:1', JSON.stringify({ photos: chosen, marks: marks.map(([id, reaction]) => ({ id, reaction })), corrected: {}, replace: false }))
}

async function answer(name: string) {
  const button = screen.getByRole('button', { name })
  await waitFor(() => expect(button).not.toHaveAttribute('aria-disabled', 'true'))
  fireEvent.click(button)
}

beforeEach(() => {
  localStorage.clear()
  vi.stubGlobal('scrollTo', vi.fn())
})
afterEach(() => vi.unstubAllGlobals())

it('leads to adding photos when the library is too small', async () => {
  show({ library: photos.slice(0, 5) })
  expect(await screen.findByText('圖庫只有 5 張，加到 6 張就能一起看。')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: '加照片到圖庫' })).toHaveAttribute('href', '/catalog/inspiration/new')
})

it('lets her take photos out and needs at least six', async () => {
  show()
  const start = await screen.findByRole('button', { name: '開始看 7 張' })
  const tiles = within(screen.getByRole('list', { name: '這次要看的照片' })).getAllByRole('button')
  fireEvent.click(tiles[0])
  expect(start).toHaveTextContent('開始看 6 張')
  fireEvent.click(tiles[1])
  expect(start).toBeDisabled()
  expect(start).toHaveTextContent('再選 1 張就能開始')
})

it('remembers every answer on the phone, takes back the last one and can stop early', async () => {
  const { page } = show()
  fireEvent.click(await screen.findByRole('button', { name: '開始看 7 張' }))
  expect(screen.getByRole('status')).toHaveTextContent('1／7')
  await answer('喜歡')
  await answer('不喜歡')
  expect(screen.getByRole('status')).toHaveTextContent('3／7')
  fireEvent.click(screen.getByRole('button', { name: '回上一張' }))
  expect(screen.getByRole('status')).toHaveTextContent('2／7')
  page.unmount()
  show({ path: '?view=look' })
  expect(screen.getByRole('status')).toHaveTextContent('2／7')
  await answer('略過')
  fireEvent.click(screen.getByRole('button', { name: '結束' }))
  expect(await screen.findByRole('heading', { name: /^喜歡 1 張/ })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: '繼續看剩下的 5 張' })).toBeInTheDocument()
})

it('offers to go on, and asks before it starts over', async () => {
  keepDraft([[1, 'like'], [2, 'skip']])
  show()
  expect(screen.getByRole('button', { name: '繼續看 5 張' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: '重新開始' }))
  expect(localStorage.getItem('stylePhotos:1')).not.toBeNull()
  fireEvent.click(screen.getByRole('button', { name: '確定重新開始' }))
  expect(await screen.findByRole('button', { name: '開始看 7 張' })).toBeInTheDocument()
  expect(localStorage.getItem('stylePhotos:1')).toBeNull()
})

it('ignores a second tap while the photo is still leaving', async () => {
  show()
  fireEvent.click(await screen.findByRole('button', { name: '開始看 7 張' }))
  fireEvent.click(screen.getByRole('button', { name: '喜歡' }))
  fireEvent.click(screen.getByRole('button', { name: '喜歡' }))
  expect(screen.getByRole('status')).toHaveTextContent('2／7')
})

it('saves photos, corrected styles and one need line each', async () => {
  keepDraft([[1, 'like'], [2, 'like'], [4, 'dislike'], [5, 'dislike'], [7, 'skip']])
  const intake = { budget: 0, budgetText: '', houseType: '', finishBy: '', spaces: '', lifestyle: { ...emptyLifestyle, stylesLiked: ['nordic'] } }
  const { sent } = show({ path: '?view=result', meeting: { intake } })
  const opinion = (style: string, name: string) => within(screen.getByRole('group', { name: style })).getByRole('button', { name })
  await screen.findByRole('group', { name: '奶油風' })
  expect(opinion('奶油風', '喜歡')).toHaveAttribute('aria-pressed', 'true')
  expect(opinion('工業風', '不喜歡')).toHaveAttribute('aria-pressed', 'true')
  expect(opinion('北歐', '喜歡')).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(opinion('工業風', '不喜歡'))
  fireEvent.click(opinion('北歐', '不喜歡'))
  fireEvent.click(screen.getByRole('button', { name: '存到「林宅」' }))
  expect(await screen.findByText('✓ 已存到「林宅」')).toBeInTheDocument()
  expect(sent.find(({ method }) => method === 'POST')).toMatchObject({
    url: '/api/cases/1/first-meeting/photos',
    body: {
      photos: [{ inspirationId: 1, reaction: 'like' }, { inspirationId: 2, reaction: 'like' }, { inspirationId: 4, reaction: 'dislike' }, { inspirationId: 5, reaction: 'dislike' }],
      replace: false,
      stylesLiked: ['cream'],
      stylesDisliked: ['nordic'],
      needs: [{ text: '喜歡的風格：奶油風' }, { text: '不要的風格：北歐' }],
    },
  })
  expect(localStorage.getItem('stylePhotos:1')).toBeNull()
  expect(localStorage.getItem('declinedNeeds:1')).toContain('intake:stylesLiked')
})

it('counts what was seen before unless she starts over', async () => {
  keepDraft([[1, 'like']])
  const { sent } = show({ path: '?view=result', meeting: { photos: [{ inspirationId: 2, reaction: 'like' }, { inspirationId: 4, reaction: 'dislike' }] } })
  const creamLiked = async () => within(await screen.findByRole('group', { name: '奶油風' })).getByRole('button', { name: '喜歡' })
  await waitFor(async () => expect(await creamLiked()).toHaveAttribute('aria-pressed', 'true'))
  fireEvent.click(screen.getByRole('checkbox', { name: '之前看的也算（喜歡 1 張、不喜歡 1 張）' }))
  expect(await creamLiked()).toHaveAttribute('aria-pressed', 'false')
  fireEvent.click(screen.getByRole('button', { name: '存到「林宅」' }))
  await screen.findByText('✓ 已存到「林宅」')
  expect(sent.find(({ method }) => method === 'POST')?.body).toMatchObject({ replace: true, stylesLiked: [], needs: [] })
})

it('keeps the answers when saving fails', async () => {
  keepDraft([[1, 'like'], [2, 'like']])
  show({ path: '?view=result' })
  const save = await screen.findByRole('button', { name: '存到「林宅」' })
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('offline'))))
  fireEvent.click(save)
  expect(await screen.findByRole('alert')).toBeInTheDocument()
  expect(localStorage.getItem('stylePhotos:1')).toContain('"like"')
})

it('goes on to a proposal with the liked photos: the newest draft, or a new one', async () => {
  const start = async (proposals: Listed[]) => {
    keepDraft([[1, 'like'], [2, 'like'], [4, 'dislike']])
    const shown = show({ path: '?view=result', proposals })
    fireEvent.click(await screen.findByRole('button', { name: '存到「林宅」' }))
    fireEvent.click(await screen.findByRole('button', { name: /做設計提案.*放入業主喜歡的 2 張/ }))
    return shown
  }
  const { sent, page } = await start([{ id: 8, groupId: 8, version: 1, status: 'draft' }, { id: 9, groupId: 9, version: 1, status: 'sent' }])
  expect(await screen.findByText('/proposals/8 {"putLikedPhotos":true}')).toBeInTheDocument()
  expect(sent.filter(({ method, url }) => method === 'POST' && url.endsWith('/proposals'))).toHaveLength(0)
  page.unmount()
  await start([{ id: 9, groupId: 9, version: 1, status: 'sent' }])
  expect(await screen.findByText('/proposals/77 {"putLikedPhotos":true}')).toBeInTheDocument()
})
