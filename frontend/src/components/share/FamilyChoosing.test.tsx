import { fireEvent, render as renderBare, screen, waitFor, within } from '@testing-library/react'
import { renderInRouter as render } from '../../test/router.tsx'
import { useState } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { FamilyOpinion, ProposalOption, Selection, ShareProposal, ShareView } from '../../api/types.ts'
import ProposalView from './ProposalView.tsx'
import SelectionsView from './SelectionsView.tsx'

const at = '2026-12-25T01:00:00Z'
const tile = (id: number, spec: string, fingerprint = 'seen-1'): Selection => ({ id, caseId: 1, location: '浴室', item: '壁磚', spec, note: '', trade: '', photoIds: [], status: 'draft', confirmedAt: null, confirmedBy: '', createdAt: '', fingerprint })
const caseInfo = { name: '王宅', address: '', clientName: '' }

type Sent = { path: string; body: Record<string, unknown> }

function answerWith(respond: (path: string, method: string) => { status?: number; body: unknown }): Sent[] {
  const sent: Sent[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input)
    if (init?.method === 'POST') {
      sent.push({ path, body: JSON.parse(String(init.body)) as Record<string, unknown> })
    }
    const { status = 200, body } = respond(path, init?.method ?? 'GET')
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
  }))
  return sent
}

function SelectionsPage({ first }: { first: Partial<ShareView> }) {
  const [view, setView] = useState<Partial<ShareView>>(first)
  return <SelectionsView token="tok" selections={view.selections ?? []} family={view.family} onUpdated={setView} />
}

const family: FamilyOpinion[] = [{ member: '先生', selectionId: 2, reaction: 'like', at }]

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('choosing selections together', () => {
  it('asks nobody for a name and offers no hearts before someone says who they are', () => {
    render(<SelectionsPage first={{ selections: [tile(1, '亮面白'), tile(2, '霧面灰')] }} />)
    expect(screen.getByRole('button', { name: '太太' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^喜歡/ })).toBeNull()
    expect(screen.queryByText(/跟家人說一句/)).toBeNull()
    expect(screen.getByRole('link', { name: '傳給家人一起看' }).getAttribute('href')).toContain('line.me/R/share')
  })

  it('likes an option without choosing it, and says before sending that the family differs', async () => {
    const saved: FamilyOpinion[] = [...family, { member: '太太', selectionId: 1, reaction: 'like', at }]
    const sent = answerWith(() => ({ body: { family: saved } }))
    render(<SelectionsPage first={{ selections: [tile(1, '亮面白'), tile(2, '霧面灰')], family }} />)
    expect(screen.getByText('先生喜歡')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '太太' }))
    const heart = screen.getByRole('button', { name: '喜歡：浴室・壁磚 選項 A' })
    fireEvent.click(heart)
    expect(heart).toHaveAttribute('aria-pressed', 'true')
    await waitFor(() => expect(sent).toEqual([{ path: '/api/share/tok/selection-opinion', body: { member: '太太', seen: 'seen-1', liked: [1], comment: '' } }]))
    for (const radio of screen.getAllByRole('radio')) {
      expect(radio).not.toBeChecked()
    }
    expect(screen.queryByText(/家人喜歡的和這次要送出的不一樣/)).toBeNull()
    fireEvent.click(screen.getByRole('radio', { name: /選項 B/ }))
    expect(screen.getByRole('status')).toHaveTextContent('浴室・壁磚：先生喜歡選項 B，太太喜歡選項 A')
    expect(screen.getByRole('button', { name: '確認這 1 項選材' })).toBeEnabled()
  })

  it('keeps the words when saving fails and sends them again', async () => {
    let fail = true
    const sent = answerWith(() => (fail ? { status: 429, body: { error: 'too_many', message: '太多次了，請稍後再試' } } : { body: { family: [{ member: '太太', selectionId: 1, comment: '好清', at }] } }))
    localStorage.setItem('familyMember:tok', '太太')
    render(<SelectionsPage first={{ selections: [tile(1, '亮面白'), tile(2, '霧面灰')] }} />)
    fireEvent.click(screen.getByRole('button', { name: '＋ 跟家人說一句：浴室・壁磚' }))
    fireEvent.change(screen.getByLabelText('跟家人說一句（設計師也看得到）'), { target: { value: '好清' } })
    fireEvent.click(screen.getByRole('button', { name: '存' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('意見還沒存上。')
    expect(screen.getByLabelText('跟家人說一句（設計師也看得到）')).toHaveValue('好清')
    fail = false
    fireEvent.click(screen.getByRole('button', { name: '再存一次' }))
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
    expect(sent.at(-1)?.body).toEqual({ member: '太太', seen: 'seen-1', liked: [], comment: '好清' })
    expect(screen.getByRole('list', { name: '家人留的話' })).toHaveTextContent('太太：好清')
  })

  it('shows what the designer changed instead of saving a like for the old content', async () => {
    const latest = { kind: 'selections', case: caseInfo, selections: [tile(1, '亮面米', 'seen-2'), tile(2, '霧面灰', 'seen-2')] }
    answerWith((_path, method) => (method === 'POST' ? { status: 409, body: { error: 'content_changed', message: '改過了' } } : { body: latest }))
    localStorage.setItem('familyMember:tok', '太太')
    render(<SelectionsPage first={{ selections: [tile(1, '亮面白'), tile(2, '霧面灰')] }} />)
    fireEvent.click(screen.getByRole('radio', { name: /選項 A/ }))
    fireEvent.click(screen.getByRole('button', { name: '喜歡：浴室・壁磚 選項 A' }))
    expect(await screen.findByText('選項 A：規格從「亮面白」改成「亮面米」')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /選項 A/ })).not.toBeChecked()
    expect(screen.getByRole('button', { name: '喜歡：浴室・壁磚 選項 A' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('says so when someone answered the item first', async () => {
    const latest = { kind: 'selections', case: caseInfo, selections: [{ ...tile(1, '亮面白'), status: 'confirmed', confirmedBy: '先生', confirmedAt: at }] }
    answerWith((_path, method) => (method === 'POST' ? { status: 409, body: { error: 'content_changed', message: '改過了' } } : { body: latest }))
    localStorage.setItem('familyMember:tok', '太太')
    renderBare(<MemoryRouter><SelectionsPage first={{ selections: [tile(1, '亮面白')] }} /></MemoryRouter>)
    fireEvent.click(screen.getByRole('button', { name: '喜歡：浴室・壁磚' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('「浴室・壁磚」剛有人回覆了，或設計師拿掉了，意見沒有存。')
    expect(screen.queryByRole('region', { name: '家人一起選' })).toBeNull()
  })
})

const scheme = (id: number, name: string): ProposalOption => ({
  id, name, description: '', chosen: false,
  sections: [{ id: id * 10, name: '客廳', description: '', colors: [], items: [{ id: id * 100, photoId: id, title: `${name}沙發`, spec: '', reaction: '' }] }],
})

const proposal: ShareProposal = {
  id: 1, caseId: 1, groupId: 1, version: 1, title: '設計提案', status: 'sent', createdAt: '', updatedAt: '', sentAt: at,
  confirmedAt: null, confirmedBy: '', askedAt: null, askedBy: '', comment: '', superseded: false, latestVersion: 1, options: [scheme(1, '方案 A'), scheme(2, '方案 B')],
}

function renderProposal(opinions: FamilyOpinion[] = [], onUpdated = vi.fn()) {
  renderBare(<MemoryRouter><ProposalView token="tok" proposal={proposal} family={opinions} masthead={{ caseName: '王宅', address: '' }} onUpdated={onUpdated} /></MemoryRouter>)
  return onUpdated
}

describe('choosing a proposal together', () => {
  const liked: FamilyOpinion[] = [{ member: '先生', proposalId: 1, optionId: 2, reaction: 'like', at }, { member: '先生', proposalId: 1, itemId: 100, reaction: 'dislike', at }, { member: '先生', proposalId: 1, comment: '不要太黑', at }]

  it('turns the marks already made into the opinion of whoever says who they are', async () => {
    const sent = answerWith(() => ({ body: { family: [...liked, { member: '太太', proposalId: 1, itemId: 100, reaction: 'like', at }] } }))
    renderProposal(liked)
    expect(screen.getByText('先生不要')).toBeInTheDocument()
    expect(screen.getByRole('list', { name: '家人留的話' })).toHaveTextContent('先生：不要太黑')
    fireEvent.click(within(screen.getByRole('group', { name: '方案 A沙發' })).getByRole('button', { name: '喜歡' }))
    expect(sent).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: '太太' }))
    await waitFor(() => expect(sent).toEqual([{ path: '/api/share/tok/proposal-opinion', body: { member: '太太', liked: [], reactions: [{ itemId: 100, reaction: 'like' }], comment: '' } }]))
    fireEvent.click(screen.getByRole('radio', { name: /方案 A/ }))
    expect(screen.getByText('先生喜歡「方案 B」')).toBeInTheDocument()
    expect(screen.getByText('有 1 張照片，有人喜歡、有人不要')).toBeInTheDocument()
  })

  it('starts from the marks of the next person when the phone changes hands', () => {
    localStorage.setItem('familyMember:tok', '先生')
    renderProposal([...liked, { member: '太太', proposalId: 1, itemId: 200, reaction: 'like', at }])
    const marked = (name: string, mark: string) => within(screen.getByRole('group', { name })).getByRole('button', { name: mark })
    expect(marked('方案 A沙發', '不要')).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: '換人' }))
    fireEvent.click(screen.getByRole('button', { name: '太太' }))
    expect(marked('方案 A沙發', '不要')).toHaveAttribute('aria-pressed', 'false')
    expect(marked('方案 B沙發', '喜歡')).toHaveAttribute('aria-pressed', 'true')
  })

  it('sends the marks of the person who decides, after saving them as an opinion', async () => {
    const sent = answerWith(() => ({ body: { family: [], kind: 'proposal', case: caseInfo, proposal } }))
    localStorage.setItem('familyMember:tok', '太太')
    const onUpdated = renderProposal(liked)
    fireEvent.click(within(screen.getByRole('group', { name: '方案 B沙發' })).getByRole('button', { name: '喜歡' }))
    fireEvent.click(screen.getByRole('radio', { name: /方案 B/ }))
    fireEvent.change(screen.getByLabelText('您的姓名'), { target: { value: '王太太' } })
    fireEvent.click(screen.getByRole('button', { name: '送出我的選擇' }))
    await waitFor(() => expect(onUpdated).toHaveBeenCalled())
    expect(sent.map(({ path }) => path)).toEqual(['/api/share/tok/proposal-opinion', '/api/share/tok/proposal-reply'])
    expect(sent[1].body.reactions).toEqual([{ itemId: 200, reaction: 'like' }])
  })

  it('loads the answer when someone decided first', async () => {
    answerWith((_path, method) => (method === 'POST' ? { status: 409, body: { error: 'wrong_state', message: '已回覆' } } : { body: { kind: 'proposal', case: caseInfo, proposal: { ...proposal, status: 'confirmed' } } }))
    localStorage.setItem('familyMember:tok', '太太')
    const onUpdated = renderProposal(liked)
    fireEvent.click(screen.getByRole('button', { name: '喜歡：方案 A' }))
    await waitFor(() => expect(onUpdated).toHaveBeenCalledWith(expect.objectContaining({ proposal: expect.objectContaining({ status: 'confirmed' }) })))
  })
})
