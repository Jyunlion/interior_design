import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Proposal, ProposalOption } from '../api/types.ts'
import ProposalPresentPage from './ProposalPresentPage.tsx'

function option(id: number, name: string): ProposalOption {
  const item = { photoId: id * 10, title: `${name}沙發`, spec: '亞麻', reaction: '' as const }
  return { id, name, description: '', chosen: false, sections: [{ id: id + 100, name: '客廳', description: '', colors: [{ name: '橡木', hex: '#c8a27a' }], items: [{ ...item, id: id * 10 }] }] }
}

const sent: Proposal = {
  id: 5, caseId: 1, groupId: 5, version: 1, latestId: 5, title: '客廳風格', designerNote: '預算抓緊', status: 'sent', createdAt: '', updatedAt: '', sentAt: '2026-12-20T01:00:00Z',
  confirmedAt: null, confirmedBy: '', askedAt: null, askedBy: '', comment: '', superseded: false, options: [option(1, '方案 A'), option(2, '方案 B')],
}

const posts: { url: string; body: unknown }[] = []

function serve(proposal: Proposal, markStatus = 200) {
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      const body = JSON.parse(String(init.body)) as { optionId?: number }
      posts.push({ url, body })
      const options = proposal.options.map((shown) => ({ ...shown, chosenInPerson: shown.id === body.optionId }))
      return new Response(JSON.stringify(url.endsWith('-choice') ? { ...proposal, status: 'sent', inPersonAt: '2026-12-21T01:00:00Z', options } : proposal), { status: url.endsWith('-mark') ? markStatus : 200 })
    }
    return new Response(JSON.stringify(url.endsWith('/cases/1') ? { id: 1, name: '王宅', notes: '難溝通' } : proposal), { status: 200 })
  }))
}

async function open() {
  render(
    <MemoryRouter initialEntries={['/proposals/5/present']}>
      <Routes>
        <Route path="/proposals/:proposalId/present" element={<ProposalPresentPage />} />
        <Route path="/proposals/:proposalId" element={<p>提案頁</p>} />
      </Routes>
    </MemoryRouter>,
  )
  fireEvent.click(await screen.findByRole('button', { name: '開始看' }))
}

const place = () => screen.getByRole('status').textContent
function shown() {
  const slide = document.querySelector<HTMLElement>('section:not([inert])')
  if (!slide) {
    throw new Error('no slide is shown')
  }
  return slide
}

const press = (key: string) => fireEvent.keyDown(document.body, { key })

function swipe(from: number, to: number) {
  const target = shown()
  fireEvent.pointerDown(target, { pointerId: 1, isPrimary: true, button: 0, clientX: from, clientY: 200 })
  fireEvent.pointerMove(target, { pointerId: 1, isPrimary: true, clientX: to, clientY: 204 })
  fireEvent.pointerUp(target, { pointerId: 1, isPrimary: true, clientX: to, clientY: 204 })
}

describe('ProposalPresentPage', () => {
  beforeEach(() => {
    posts.length = 0
  })
  afterEach(() => vi.unstubAllGlobals())

  it('moves by swipe, edges and arrow keys, loads the next photo early and hides designer notes', async () => {
    serve(sent)
    await open()
    expect(place()).toBe('2／5')
    expect(screen.getByRole('main').querySelector('[inert] img[src="/api/photos/20"]')).not.toBeNull()
    swipe(300, 80)
    expect(place()).toBe('3／5')
    swipe(80, 300)
    expect(place()).toBe('2／5')
    fireEvent.click(screen.getByRole('button', { name: '下一頁' }))
    press('ArrowRight')
    expect(place()).toBe('4／5')
    expect(screen.getByRole('list', { name: '客廳比較' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /跳到其他頁/ }))
    fireEvent.click(within(screen.getByRole('navigation', { name: '跳到' })).getByRole('button', { name: '方案 B　客廳' }))
    expect(place()).toBe('3／5')
    expect(screen.getByRole('main')).not.toHaveTextContent(/預算抓緊|難溝通/)
    press('Escape')
    expect(await screen.findByText('提案頁')).toBeInTheDocument()
  })

  it('records marks and takes one back when it cannot be saved', async () => {
    serve(sent)
    await open()
    const like = () => within(shown()).getByRole('button', { name: '喜歡' })
    fireEvent.click(like())
    expect(like()).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(like())
    expect(like()).toHaveAttribute('aria-pressed', 'false')
    await waitFor(() => expect(posts.map(({ body }) => body)).toEqual([{ itemId: 10, reaction: 'like' }, { itemId: 10, reaction: '' }]))
    serve(sent, 400)
    fireEvent.click(like())
    expect(await screen.findByText(/剛才的標記沒存到/)).toBeInTheDocument()
    expect(like()).toHaveAttribute('aria-pressed', 'false')
  })

  it('asks before recording a face-to-face choice and warns that a draft gets locked', async () => {
    serve({ ...sent, status: 'draft', sentAt: null })
    await open()
    for (let i = 0; i < 3; i++) {
      press('ArrowRight')
    }
    fireEvent.click(screen.getByRole('button', { name: '選這個：方案 B' }))
    expect(screen.getByText(/不算業主簽名確認。選定後第 1 版就不能再改/)).toBeInTheDocument()
    expect(posts).toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: '確定選定' }))
    expect(await screen.findByText('當面選定')).toBeInTheDocument()
    expect(posts).toEqual([{ url: '/api/proposals/5/in-person-choice', body: { optionId: 2 } }])
  })

  it('only shows a proposal the client has answered', async () => {
    serve({ ...sent, status: 'confirmed', confirmedAt: '2026-12-21T01:00:00Z', options: [{ ...sent.options[0], chosen: true }, sent.options[1]] })
    await open()
    expect(within(shown()).queryByRole('button', { name: '喜歡' })).toBeNull()
    for (let i = 0; i < 3; i++) {
      press('ArrowRight')
    }
    expect(screen.getByText('業主已選定')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /選這個/ })).toBeNull()
  })
})
