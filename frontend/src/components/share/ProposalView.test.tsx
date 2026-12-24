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
  confirmedAt: null, confirmedBy: '', askedAt: null, askedBy: '', comment: '', superseded: false, latestVersion: 1, options: [option(1, '方案 A'), option(2, '方案 B')],
}

const onUpdated = vi.fn()

function renderView(change: Partial<ShareProposal> = {}) {
  return render(
    <MemoryRouter>
      <ProposalView token="tok" proposal={{ ...proposal, ...change }} masthead={{ caseName: '王宅', address: '台北市大安區', studioName: '木作日常' }} onUpdated={onUpdated} />
    </MemoryRouter>,
  )
}

describe('ProposalView', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    onUpdated.mockReset()
    localStorage.clear()
  })

  it('reminds the client what they asked for and says what changed', () => {
    renderView({
      version: 2,
      since: { version: 1, answeredAt: '2026-12-21T01:00:00Z', comment: '想調整：顏色\n太深了', disliked: 1, addedPhotos: 2, removedPhotos: 1, addedColors: [{ name: '奶茶', hex: '#d5c3ab' }], removedColors: [{ name: '', hex: '#6b4a32' }], addedOptions: ['方案 C'] },
    })
    const note = screen.getByRole('region', { name: '和第 1 版比' })
    expect(note).toHaveTextContent('第 1 版您想再調整想調整：顏色 太深了標了不要 1 張')
    expect(note).toHaveTextContent('這一版 多了「方案 C」、新增 2 張照片、拿掉 1 張照片、加了顏色「奶茶」、拿掉顏色「#6b4a32」')
  })

  it('stays quiet when nobody answered and nothing countable changed', () => {
    renderView({ version: 2, since: { version: 1 } })
    expect(screen.queryByRole('region', { name: '和第 1 版比' })).toBeNull()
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
      asksChange: false,
      comment: '再淺一點',
      reactions: [{ itemId: 100, reaction: 'dislike' }, { itemId: 200, reaction: 'like' }],
    })
  })

  it('opens like a portfolio: studio, title and case first, version small', () => {
    renderView()
    expect(screen.getByRole('heading', { level: 1, name: '設計提案' })).toBeInTheDocument()
    expect(screen.getByText('木作日常')).toBeInTheDocument()
    expect(screen.getByText('第 1 版')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '看大圖：封面' })).toBeInTheDocument()
    expect(within(screen.getAllByRole('list', { name: '客廳配色' })[0]).getByText('橡木')).toBeInTheDocument()
  })

  it('shows photos full screen, marks the one in view and goes back to the page', async () => {
    renderView()
    fireEvent.click(screen.getByRole('button', { name: '看大圖：方案 A沙發' }))
    const viewer = await screen.findByRole('dialog', { name: '看大圖' })
    expect(within(viewer).getByRole('status')).toHaveTextContent('1／2')
    fireEvent.keyDown(document, { key: 'ArrowRight' })
    expect(within(viewer).getByRole('status')).toHaveTextContent('2／2')
    fireEvent.click(within(within(viewer).getByRole('group', { name: '大圖的方案 B沙發' })).getByRole('button', { name: '喜歡' }))
    const close = within(viewer).getByRole('button', { name: '關閉大圖' })
    fireEvent.click(close)
    fireEvent.click(close)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(within(screen.getByRole('group', { name: '方案 B沙發' })).getByRole('button', { name: '喜歡' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('radio', { name: '方案 A' })).toBeInTheDocument()
  })

  it('keeps focus inside the full-screen photo', async () => {
    renderView()
    fireEvent.click(screen.getByRole('button', { name: '看大圖：方案 A沙發' }))
    const viewer = await screen.findByRole('dialog', { name: '看大圖' })
    const close = within(viewer).getByRole('button', { name: '關閉大圖' })
    expect(close).toHaveFocus()
    fireEvent.keyDown(close, { key: 'Tab', shiftKey: true })
    expect(within(within(viewer).getByRole('group', { name: '大圖的方案 A沙發' })).getByRole('button', { name: '不要' })).toHaveFocus()
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Tab' })
    expect(close).toHaveFocus()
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

  it('lets the client want none of the options after saying what to change', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => new Response(JSON.stringify({ kind: 'proposal', case: { name: '王宅', address: '', clientName: '' }, proposal }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    renderView()
    fireEvent.change(screen.getByLabelText('您的姓名'), { target: { value: '林小姐' } })
    expect(screen.queryByRole('button', { name: '顏色' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: '都不要，想再調整' }))
    const send = screen.getByRole('button', { name: '送出，請設計師修改' })
    fireEvent.click(send)
    expect(screen.getByText('請點一個想調整的地方，或寫幾個字')).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: '材質' }))
    fireEvent.click(screen.getByRole('button', { name: '顏色' }))
    fireEvent.change(screen.getByLabelText('想跟設計師說的話（選填）'), { target: { value: '太深了' } })
    fireEvent.click(send)
    await waitFor(() => expect(onUpdated).toHaveBeenCalled())
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ name: '林小姐', optionId: 0, asksChange: true, comment: '想調整：顏色、材質\n太深了', reactions: [] })
  })

  it('takes a disliked photo as the reason', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => new Response(JSON.stringify({ kind: 'proposal', case: { name: '王宅', address: '', clientName: '' }, proposal }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    renderView()
    fireEvent.click(within(screen.getByRole('group', { name: '方案 A沙發' })).getByRole('button', { name: '不要' }))
    fireEvent.change(screen.getByLabelText('您的姓名'), { target: { value: '林小姐' } })
    fireEvent.click(screen.getByRole('radio', { name: '都不要，想再調整' }))
    fireEvent.click(screen.getByRole('button', { name: '送出，請設計師修改' }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
  })

  it('asks yes or no when there is only one option, without answering for the client', () => {
    renderView({ options: [option(1, '方案 A')] })
    expect(screen.getAllByRole('radio').map((radio) => (radio as HTMLInputElement).checked)).toEqual([false, false])
    expect(screen.getByRole('radio', { name: '可以，照這個方向' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: '還要再調整' })).toBeInTheDocument()
  })

  it('never names a lone scheme that only has the default name', () => {
    const agreed = { status: 'confirmed' as const, confirmedAt: '2026-12-21T02:00:00Z', confirmedBy: '林小姐' }
    const { unmount } = renderView({ ...agreed, options: [{ ...option(1, '方案 A'), description: '木質調', chosen: true }] })
    expect(screen.getByText(/林小姐 已於 .+ 同意照這個方向/)).toBeInTheDocument()
    expect(screen.queryByText('您選這個')).toBeNull()
    expect(screen.queryByText('方案 A')).toBeNull()
    expect(screen.getByText('木質調')).toBeInTheDocument()
    unmount()
    renderView({ ...agreed, options: [{ ...option(1, '純白'), chosen: true }] })
    expect(screen.getByText(/選了「純白」/)).toBeInTheDocument()
  })

  it('shows what the client asked for and takes no second reply', () => {
    renderView({ status: 'asked', askedAt: '2026-12-21T02:00:00Z', askedBy: '林小姐', comment: '想調整：顏色' })
    expect(screen.getByRole('status')).toHaveTextContent(/已請設計師修改，還沒選方案您寫的：想調整：顏色改好會再傳新的一版給您選。林小姐 於 .+ 送出/)
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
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
