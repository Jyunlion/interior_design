import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ProposalOption, ShareProposal, ShareView } from '../../api/types.ts'
import ProposalView from './ProposalView.tsx'

function option(id: number, name: string): ProposalOption {
  return {
    id,
    name,
    description: '',
    chosen: false,
    sections: [{ id: id * 10, name: '客廳', description: '', colors: [{ name: '橡木', hex: '#c8a27a' }], items: [{ id: id * 100, photoId: id * 7, title: `${name}沙發`, spec: '布面', reaction: '' }] }],
  }
}

const proposal: ShareProposal = {
  id: 1, caseId: 1, groupId: 1, version: 1, title: '設計提案', status: 'sent', createdAt: '', updatedAt: '', sentAt: '2026-12-20T01:00:00Z',
  confirmedAt: null, confirmedBy: '', comment: '', superseded: false, latestVersion: 1, options: [option(1, '方案 A'), option(2, '方案 B')],
}

const onUpdated = vi.fn()

function renderView(change: Partial<ShareProposal> = {}) {
  return render(
    <MemoryRouter>
      <ProposalView token="tok" proposal={{ ...proposal, ...change }} onUpdated={onUpdated} />
    </MemoryRouter>,
  )
}

describe('ProposalView', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    onUpdated.mockReset()
    localStorage.clear()
  })

  it('sends the picked option, photo marks and comment', async () => {
    const answered: ShareView = { kind: 'proposal', case: { name: '王宅', address: '', clientName: '' }, proposal }
    const fetchMock = vi.fn().mockImplementation(async () => new Response(JSON.stringify(answered), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    renderView()
    fireEvent.click(within(screen.getByRole('group', { name: '方案 A沙發' })).getByRole('button', { name: '不要' }))
    fireEvent.click(within(screen.getByRole('group', { name: '方案 B沙發' })).getByRole('button', { name: '喜歡' }))
    fireEvent.change(screen.getByLabelText('您的姓名'), { target: { value: '林小姐' } })
    fireEvent.click(screen.getByRole('button', { name: '送出我的選擇' }))
    expect(screen.getByText('請選一個方案')).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('radio', { name: '方案 B' }))
    fireEvent.change(screen.getByLabelText('想跟設計師說的話（選填）'), { target: { value: '再淺一點' } })
    fireEvent.click(screen.getByRole('button', { name: '送出我的選擇' }))
    await waitFor(() => expect(onUpdated).toHaveBeenCalled())
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toContain('/share/tok/proposal-reply')
    expect(JSON.parse(init.body)).toEqual({
      name: '林小姐',
      optionId: 2,
      comment: '再淺一點',
      reactions: [{ itemId: 100, reaction: 'dislike' }, { itemId: 200, reaction: 'like' }],
    })
  })

  it('keeps unsent marks when the page is opened again', () => {
    const { unmount } = renderView()
    const like = () => within(screen.getByRole('group', { name: '方案 A沙發' })).getByRole('button', { name: '喜歡' })
    fireEvent.click(like())
    unmount()
    renderView()
    expect(like()).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(like())
    expect(like()).toHaveAttribute('aria-pressed', 'false')
  })

  it('does not ask for a choice when there is only one option', () => {
    renderView({ options: [option(1, '方案 A')] })
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '送出我的選擇' })).toBeEnabled()
  })

  it('points an old version to the new one and takes no reply', () => {
    renderView({ superseded: true, latestVersion: 2, latestToken: 'new' })
    expect(screen.getByText(/這是舊版/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '看第 2 版' })).toHaveAttribute('href', '/s/new')
    expect(screen.queryByRole('button', { name: '送出我的選擇' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '喜歡' })).not.toBeInTheDocument()
  })

  it('shows the locked answer after submitting', () => {
    const chosen = { ...option(1, '方案 A'), chosen: true }
    chosen.sections[0].items[0].reaction = 'like'
    renderView({ status: 'confirmed', confirmedAt: '2026-12-21T02:00:00Z', confirmedBy: '林小姐', comment: '就這個', options: [chosen, option(2, '方案 B')] })
    expect(screen.getByText(/林小姐 已於 .+ 選了「方案 A」/)).toBeInTheDocument()
    expect(screen.getByText('留言：就這個')).toBeInTheDocument()
    expect(screen.getByText('您選這個')).toBeInTheDocument()
    expect(screen.queryByText(/業主/)).not.toBeInTheDocument()
    expect(screen.getByText('喜歡')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '送出我的選擇' })).not.toBeInTheDocument()
  })
})
