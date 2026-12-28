import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FamilyOpinion, FirstMeeting, Inspiration, Proposal, ProposalItem, ProposalSelection } from '../api/types.ts'
import { inspiration } from '../test/inspirations.ts'
import { stubScreenWidth } from '../test/wideScreen.ts'
import ProposalPage from './ProposalPage.tsx'

const draft: Proposal = {
  id: 5, caseId: 1, groupId: 5, version: 1, latestId: 5, title: '設計提案', designerNote: '預算偏緊', status: 'draft', createdAt: '2026-12-20T01:00:00Z', updatedAt: '2026-12-20T01:00:00Z',
  sentAt: null, confirmedAt: null, confirmedBy: '', askedAt: null, askedBy: '', comment: '', superseded: false,
  options: [{ id: 1, name: '方案 A', description: '', chosen: false, sections: [{ id: 2, name: '客廳', description: '', colors: [], items: [{ id: 3, photoId: 30, title: '', spec: '', reaction: '' }] }] }],
}

type Call = { method: string; url: string; body?: { items?: unknown; title: string; options: { name: string; sections: { items: { title: string }[] }[] }[] } }

const calls: Call[] = []

const noMeeting: FirstMeeting = { case: { name: '王宅', budget: 0, areaPing: 0, startOn: '', finishOn: '', siteRules: '' }, answers: [], ownQuestions: [], needs: [], rooms: [], intake: null, photos: [], done: false }

let library: Inspiration[] = []
let meeting: FirstMeeting = noMeeting
let family: FamilyOpinion[] = []

function tasteAnswer(method: string, url: string, body?: { ids?: number[] }): unknown {
  if (url.endsWith('/api/inspirations')) {
    return { photos: library, limit: 1000 }
  }
  if (url.endsWith('/family-opinions')) {
    return family
  }
  if (url.endsWith('/first-meeting')) {
    return meeting
  }
  if (method === 'POST' && url.endsWith('/proposal-items-from-inspirations')) {
    return body?.ids?.map((id) => ({ photoId: 100 + id, title: '', spec: '' }))
  }
  if (url.endsWith('/cases/1/inspirations')) {
    const copied = calls.some((call) => call.url.endsWith('/proposal-items-from-inspirations'))
    return copied ? library.map(({ id }) => ({ photoId: 100 + id, inspirationId: id, liked: false, disliked: false })) : []
  }
  return undefined
}

function serve(proposal: Proposal, sendStatus = 200, created: ProposalSelection[] = []) {
  vi.stubGlobal('fetch', vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    calls.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined })
    const taste = tasteAnswer(method, url, init?.body ? JSON.parse(String(init.body)) : undefined)
    if (taste) {
      return new Response(JSON.stringify(taste), { status: 200 })
    }
    if (method === 'DELETE') {
      return new Response(null, { status: 204 })
    }
    if (url.endsWith('/send')) {
      return new Response(JSON.stringify({ ...proposal, status: 'sent', sentAt: '2026-12-22T01:00:00Z', shareToken: 'tok' }), { status: sendStatus })
    }
    if (url.endsWith('/proposals/5/selections')) {
      return new Response(JSON.stringify(method === 'POST' ? created : []), { status: 200 })
    }
    const body = url.includes('/proposals/') ? proposal : url.endsWith('/cases/1') ? { id: 1, name: '王宅', clientName: '林小姐' } : []
    return new Response(JSON.stringify(body), { status: 200 })
  }))
}

function renderPage(state?: unknown) {
  render(
    <MemoryRouter initialEntries={[{ pathname: '/proposals/5', state }]}>
      <Routes>
        <Route path="/proposals/:proposalId" element={<ProposalPage />} />
        <Route path="/cases/:caseId" element={<p>案件頁</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

function addScheme(name: string) {
  fireEvent.click(screen.getByRole('button', { name: '＋ 方案' }))
  fireEvent.click(screen.getByRole('menuitem', { name }))
}

const updates = () => calls.filter((call) => call.method === 'PUT')

describe('ProposalPage', () => {
  beforeEach(() => {
    calls.length = 0
    library = []
    meeting = noMeeting
  })
  afterEach(() => vi.unstubAllGlobals())

  it('saves the latest edits before sending and then shows the link', async () => {
    serve(draft)
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: '客廳照片 1：加說明' }))
    fireEvent.change(screen.getByLabelText('品名（選填）'), { target: { value: '布沙發' } })
    fireEvent.click(screen.getByRole('button', { name: '完成' }))
    addScheme('複製成新方案')
    expect(screen.getByRole('button', { name: '方案 B' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: '傳給業主' }))
    expect(await screen.findByRole('region', { name: '業主連結' })).toBeInTheDocument()
    expect(updates()).toHaveLength(1)
    expect(updates()[0].body?.options.map((option) => [option.name, option.sections[0].items[0].title])).toEqual([['方案 A', '布沙發'], ['方案 B', '布沙發']])
    expect(calls.findIndex((call) => call.method === 'PUT')).toBeLessThan(calls.findIndex((call) => call.url.endsWith('/send')))
  })

  it('refuses to send an option without content and opens it', async () => {
    serve(draft)
    renderPage()
    await screen.findByLabelText('提案名稱')
    addScheme('空白方案')
    fireEvent.click(screen.getByRole('button', { name: '方案 A' }))
    fireEvent.click(screen.getByRole('button', { name: '傳給業主' }))
    expect(await screen.findByText(/「方案 B」還沒有內容/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '方案 B' })).toHaveAttribute('aria-pressed', 'true')
    expect(calls.some((call) => call.url.endsWith('/send'))).toBe(false)
  })

  it('brings a deleted section back', async () => {
    serve(draft)
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: '客廳的更多動作' }))
    fireEvent.click(screen.getByRole('menuitem', { name: '刪除這個區塊' }))
    expect(screen.queryByRole('region', { name: '客廳' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '復原「客廳」' }))
    expect(screen.getByRole('region', { name: '客廳' })).toBeInTheDocument()
  })

  it('brings a removed colour and photo back with what was written on them', async () => {
    const [option] = draft.options
    const colors = [{ name: '米白', hex: '#f3ece0' }, { name: '胡桃', hex: '#5d4432' }]
    serve({ ...draft, options: [{ ...option, sections: [{ ...option.sections[0], colors, items: [{ ...option.sections[0].items[0], title: '布沙發', spec: '亞麻' }] }] }] })
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: '客廳配色' }))
    fireEvent.click(screen.getByRole('button', { name: '移除配色 米白' }))
    expect(screen.queryByRole('button', { name: '移除配色 米白' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '復原「米白」' }))
    expect(within(screen.getByRole('list', { name: '客廳配色' })).getAllByRole('button').map((color) => color.getAttribute('aria-label'))).toEqual(['移除配色 米白', '移除配色 胡桃'])
    expect(screen.getByRole('button', { name: '移除配色 米白' })).toHaveFocus()

    fireEvent.click(screen.getByRole('button', { name: '客廳照片 1：布沙發' }))
    fireEvent.click(screen.getByRole('button', { name: '移除照片' }))
    expect(screen.queryByRole('button', { name: /^客廳照片/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '復原「布沙發」' }))
    expect(screen.getByRole('button', { name: '客廳照片 1：布沙發' })).toBeInTheDocument()
    expect(screen.getByText('亞麻')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: '客廳' })).toHaveFocus()
  })

  it('deletes a draft without saving it again', async () => {
    serve(draft)
    renderPage()
    fireEvent.change(await screen.findByLabelText('提案名稱'), { target: { value: '改名' } })
    fireEvent.click(screen.getByRole('button', { name: '刪除這一版' }))
    fireEvent.click(screen.getByRole('button', { name: '確定刪除' }))
    expect(await screen.findByText('案件頁')).toBeInTheDocument()
    expect(updates()).toHaveLength(0)
  })

  it('locks an answered version and shows what the client said', async () => {
    serve({ ...draft, status: 'confirmed', confirmedAt: '2026-12-21T01:00:00Z', confirmedBy: '林小姐', comment: '沙發再淺一點', options: [{ ...draft.options[0], chosen: true }] })
    renderPage()
    expect(await screen.findByText('業主留言：沙發再淺一點')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '改成第 2 版' })).toBeInTheDocument()
    expect(screen.queryByLabelText('提案名稱')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '刪除這一版' })).not.toBeInTheDocument()
  })

  it('puts a new version first when the client wanted none of the options', async () => {
    serve({ ...draft, status: 'asked', askedAt: '2026-12-21T01:00:00Z', askedBy: '林小姐', comment: '想調整：顏色' })
    renderPage()
    expect(await screen.findByText('業主都不要，想再調整')).toBeInTheDocument()
    expect(screen.getByText('業主請你修改')).toBeInTheDocument()
    expect(screen.getByText('業主留言：想調整：顏色')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '改成第 2 版' })).toHaveClass('button--primary')
    expect(screen.queryByRole('region', { name: '轉成選材' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '刪除這一版' })).not.toBeInTheDocument()
  })

  it('preticks liked named photos, asks for missing names and marks what became a selection', async () => {
    const items: ProposalItem[] = [
      { id: 3, photoId: 30, title: '地磚', spec: '霧面灰', reaction: 'like' },
      { id: 4, photoId: 31, title: '', spec: '', reaction: 'like' },
      { id: 5, photoId: 32, title: '布沙發', spec: '', reaction: '' },
      { id: 6, photoId: 33, title: '吊扇', spec: '', reaction: 'dislike' },
    ]
    const chosen = { ...draft.options[0], chosen: true, sections: [{ ...draft.options[0].sections[0], items }] }
    serve({ ...draft, status: 'confirmed', confirmedAt: '2026-12-21T01:00:00Z', confirmedBy: '林小姐', options: [chosen] }, 200, [{ itemId: 3, selectionId: 8 }])
    renderPage()
    const picks = within(await screen.findByRole('region', { name: '轉成選材' }))
    expect(await picks.findByRole('checkbox', { name: /地磚/ })).toBeChecked()
    for (const name of [/客廳照片 2/, /布沙發/, /吊扇/]) {
      expect(picks.getByRole('checkbox', { name })).not.toBeChecked()
    }
    fireEvent.click(picks.getByRole('checkbox', { name: /客廳照片 2/ }))
    fireEvent.click(picks.getByRole('button', { name: '建立 2 項選材' }))
    expect(picks.getByRole('alert')).toHaveTextContent('請先寫品名')
    expect(calls.some((call) => call.method === 'POST')).toBe(false)
    fireEvent.change(picks.getByLabelText('品名'), { target: { value: '吊燈' } })
    fireEvent.click(picks.getByRole('button', { name: '建立 2 項選材' }))
    expect(await picks.findByText('已轉選材')).toBeInTheDocument()
    expect(calls.find((call) => call.method === 'POST')?.body?.items).toEqual([
      { itemId: 3, name: '地磚', trade: '泥作' },
      { itemId: 4, name: '吊燈', trade: '燈具' },
    ])
    expect(picks.queryByRole('checkbox', { name: /地磚/ })).not.toBeInTheDocument()
    expect(picks.getByRole('link', { name: '到選材傳給業主' })).toHaveAttribute('href', '/cases/1?tab=selections')
  })

  it('does not offer selections while a newer version waits for the client', async () => {
    serve({ ...draft, status: 'confirmed', confirmedAt: '2026-12-21T01:00:00Z', superseded: true, latestId: 9, options: [{ ...draft.options[0], chosen: true }] })
    renderPage()
    await screen.findByRole('link', { name: /去看最新版/ })
    expect(screen.queryByRole('region', { name: '轉成選材' })).not.toBeInTheDocument()
  })

  const extra = { number: 1, name: '超過次數的修改費（第 1 次）', amount: 3150, tax: 150, includedRevisions: 2 }

  it('counts the revision without a fee while it is within the agreement', async () => {
    serve({ ...draft, version: 2, revision: { number: 1, included: 2 } })
    renderPage()
    expect(await screen.findByText('第 1 次修改，委託單包含 2 次')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /加收一次修改/ })).toBeNull()
  })

  it('offers the agreed fee past the limit and only bills on a tap', async () => {
    const proposal: Proposal = { ...draft, version: 4, revision: { number: 3, included: 2, extra } }
    serve(proposal)
    renderPage()
    expect(await screen.findByText(/第 3 次修改，委託單包含 2 次，超出 1 次/)).toBeInTheDocument()
    expect(calls.filter((call) => call.method === 'POST')).toHaveLength(0)
    serve({ ...proposal, revision: { number: 3, included: 2, billed: 1, extra: { ...extra, number: 2 } } })
    fireEvent.click(screen.getByRole('button', { name: '加收一次修改 NT$ 3,150' }))
    expect(await screen.findByText(/已加「超過次數的修改費（第 1 次）」/)).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('button', { name: /加收一次修改/ })).toBeNull())
    expect(calls.filter((call) => call.method === 'POST')).toMatchObject([{ url: '/api/cases/1/design-fees/extra-revision', body: { number: 1 } }])
  })

  it('shows no revision count without a signed agreement', async () => {
    serve({ ...draft, version: 3 })
    renderPage()
    expect(await screen.findByRole('button', { name: '傳給業主' })).toBeInTheDocument()
    expect(screen.queryByText(/次修改/)).toBeNull()
  })

  it('links an old version to the newest one instead of revising it again', async () => {
    serve({ ...draft, status: 'sent', superseded: true, latestId: 9, shareToken: 'old' })
    renderPage()
    expect(await screen.findByRole('link', { name: /去看最新版/ })).toHaveAttribute('href', '/proposals/9')
    await waitFor(() => expect(screen.queryByRole('button', { name: '改成第 2 版' })).not.toBeInTheDocument())
  })

  it('shows the reply to the last answered version and the client needs while drafting the next one', async () => {
    const section = draft.options[0].sections[0]
    const replied: Proposal = {
      ...draft, id: 4, status: 'confirmed', confirmedAt: '2026-12-21T01:00:00Z', confirmedBy: '林小姐', comment: '沙發想要淺一點',
      options: [
        { ...draft.options[0], chosen: true, sections: [{ ...section, items: [{ id: 7, photoId: 30, title: '布沙發', spec: '', reaction: 'dislike' }, { id: 8, photoId: 31, title: '', spec: '', reaction: 'like' }, { id: 9, photoId: 32, title: '吊燈', spec: '', reaction: '' }] }] },
      ],
    }
    const second: Proposal = { ...draft, version: 3 }
    const unrelated: Proposal = { ...replied, id: 3, groupId: 9, comment: '別份提案的留言' }
    meeting = { ...noMeeting, stylesFromPhotos: true, photos: [{ inspirationId: 1, reaction: 'like' }], answers: [{ key: 'stylesLiked', picked: ['cream'], value: '', note: '', skipped: false }] }
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const body = tasteAnswer('GET', url) ?? (url.endsWith('/cases/1/proposals') ? [second, { ...draft, id: 6, version: 2, status: 'sent' }, replied, unrelated] : url.includes('/proposals/') ? second : url.endsWith('/cases/1') ? { id: 1, name: '王宅', clientName: '林小姐', notes: '新客需求調查\n預算：約 180 萬\n不喜歡的風格：工業風' } : [])
      return new Response(JSON.stringify(body), { status: 200 })
    }))
    renderPage()
    const reply = (await screen.findByText('業主對第 1 版的回覆')).closest('details')
    if (!reply) {
      throw new Error('reply is not a fold')
    }
    expect(reply).toHaveAttribute('open')
    expect(reply).toHaveTextContent('同意照這個方向')
    expect(within(reply).getByText('留言：沙發想要淺一點')).toBeInTheDocument()
    expect(within(within(reply).getByRole('list', { name: '不要' })).getByRole('img', { name: '布沙發' })).toBeInTheDocument()
    expect(within(within(reply).getByRole('list', { name: '喜歡' })).getAllByRole('img')).toHaveLength(1)
    expect(screen.queryByText(/別份提案/)).toBeNull()
    const needs = (await screen.findByText('業主需求與備註')).closest('details')
    expect(needs).not.toHaveAttribute('open')
    await waitFor(() => expect(needs).toHaveTextContent('業主喜歡奶油風一起看照片選的（喜歡 1 張）'))
    expect(needs).toHaveTextContent('預算：約 180 萬')
    expect(needs).not.toHaveTextContent('工業風')
  })

  it('says a scheme was picked face to face and lets the designer take that back', async () => {
    const chosen: Proposal = { ...draft, status: 'sent', shareToken: 'tok', inPersonAt: '2026-12-21T01:00:00Z', options: [{ ...draft.options[0], chosenInPerson: true }] }
    serve(chosen)
    renderPage()
    const notice = within(await screen.findByRole('region', { name: '當面選定' }))
    expect(notice.getByText(/業主還沒從連結確認/)).toBeInTheDocument()
    expect(screen.queryByText(/回覆$/)).toBeNull()
    expect(screen.getAllByRole('region', { name: '轉成選材' })).toHaveLength(1)
    expect(screen.queryByRole('button', { name: '刪除這一版' })).toBeNull()
    serve({ ...chosen, inPersonAt: undefined, options: draft.options })
    fireEvent.click(notice.getByRole('button', { name: '改回還沒選' }))
    expect(await screen.findByRole('region', { name: '業主連結' })).toBeInTheDocument()
    expect(calls.find((call) => call.url.endsWith('/in-person-choice'))?.body).toEqual({ optionId: 0 })
    expect(screen.queryByRole('region', { name: '轉成選材' })).toBeNull()
  })

  it('shows what each family member said about this version only', async () => {
    const at = '2026-12-25T01:00:00Z'
    family = [{ member: '太太', proposalId: 5, itemId: 3, reaction: 'like', at }, { member: '太太', proposalId: 5, comment: '想亮一點', at }, { member: '先生', proposalId: 4, comment: '舊版的話', at }]
    serve({ ...draft, status: 'sent', sentAt: at, shareToken: 'tok' })
    renderPage()
    const said = await screen.findByRole('region', { name: '家人各自的意見' })
    expect(said).toHaveTextContent('家人各自的意見（還沒決定）太太：照片喜歡 1 張「想亮一點」')
    expect(said).not.toHaveTextContent('舊版的話')
    expect(screen.getByText('太太喜歡')).toBeInTheDocument()
    family = []
  })

  it('compares the schemes space by space and opens one of them', async () => {
    const [option] = draft.options
    const photos = [1, 2, 3].map((id): ProposalItem => ({ id, photoId: id, title: '參考圖', spec: '', reaction: id === 1 ? 'like' : '', reactionInPerson: id === 1 }))
    const other = { ...option, id: 7, name: '方案 B', sections: [{ ...option.sections[0], id: 8, items: photos }] }
    serve({ ...draft, status: 'sent', shareToken: 'tok', options: [option, other] })
    renderPage()
    const living = within(await screen.findByRole('region', { name: '客廳比較' }))
    expect(living.getAllByRole('button')).toHaveLength(2)
    expect(screen.getByText('簡報時當面標了喜歡 1 張')).toBeInTheDocument()
    fireEvent.click(living.getByRole('button', { name: /方案 B.*喜歡 1 張/ }))
    expect(within(screen.getByRole('region', { name: '方案 B' })).getAllByRole('button', { name: /^看大圖：客廳照片 [123]$/ })).toHaveLength(3)
    expect(screen.queryByText(/參考圖/)).toBeNull()
    expect(screen.getByText('喜歡（當面）')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '簡報給業主看' })).toHaveAttribute('href', '/proposals/5/present')
  })

  it('keeps marks made face to face while the draft is edited', async () => {
    const section = draft.options[0].sections[0]
    serve({ ...draft, options: [{ ...draft.options[0], sections: [{ ...section, items: [{ ...section.items[0], reaction: 'like', reactionInPerson: true }] }] }] })
    renderPage()
    expect(await screen.findByText('當面喜歡')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('提案名稱'), { target: { value: '改名' } })
    addScheme('複製成新方案')
    fireEvent.click(screen.getByRole('button', { name: '簡報給業主看' }))
    await waitFor(() => expect(updates()).toHaveLength(1))
    expect(updates()[0].body?.options.map(({ sections }) => sections[0].items[0])).toEqual([{ photoId: 30, title: '', spec: '', reaction: 'like' }, { photoId: 30, title: '', spec: '' }])
  })

  const emptyDraft: Proposal = { ...draft, options: [{ ...draft.options[0], sections: [] }] }

  function clientLiked() {
    library = [inspiration(1, { room: 'living' }), inspiration(2), inspiration(3, { room: 'kitchen' }), inspiration(4, { room: 'living', withoutConsent: true }), inspiration(5, { room: 'bath' })]
    meeting = { ...noMeeting, photos: [1, 2, 3, 4].map((inspirationId) => ({ inspirationId, reaction: 'like' })) }
  }

  const tiles = () => screen.queryAllByRole('button', { name: /照片 \d+：/ }).map((tile) => tile.getAttribute('aria-label'))

  it('puts the photos the client liked into spaces with one tap and one undo', async () => {
    clientLiked()
    serve(emptyDraft)
    renderPage()
    const offer = within(await screen.findByRole('region', { name: '業主喜歡的照片' }))
    expect(offer.getByText('整體風格 1、客廳 1、廚房 1')).toBeInTheDocument()
    expect(offer.getByText(/另外 1 張原案業主沒同意公開/)).toBeInTheDocument()
    fireEvent.click(offer.getByRole('button', { name: '放入業主喜歡的 3 張' }))
    await screen.findByRole('button', { name: '復原「業主喜歡的 3 張」' })
    expect(tiles()).toEqual(['整體風格照片 1：加說明', '客廳照片 1：加說明', '廚房照片 1：加說明'])
    expect(calls.find(({ url }) => url.endsWith('/proposal-items-from-inspirations'))?.body).toEqual({ ids: [1, 2, 3] })
    await waitFor(() => expect(screen.queryByRole('button', { name: /^放入業主喜歡的/ })).toBeNull())
    fireEvent.click(screen.getByRole('button', { name: '復原「業主喜歡的 3 張」' }))
    expect(tiles()).toEqual([])
    expect(await screen.findByRole('button', { name: '放入業主喜歡的 3 張' })).toBeInTheDocument()
  })

  it('places them on arrival from the photos, but only once', async () => {
    clientLiked()
    serve(emptyDraft)
    renderPage({ putLikedPhotos: true })
    await screen.findByRole('button', { name: '復原「業主喜歡的 3 張」' })
    fireEvent.click(screen.getByRole('button', { name: '復原「業主喜歡的 3 張」' }))
    expect(await screen.findByRole('button', { name: '放入業主喜歡的 3 張' })).toBeInTheDocument()
    expect(calls.filter(({ url }) => url.endsWith('/proposal-items-from-inspirations'))).toHaveLength(1)
  })

  it('moves, covers and removes a photo from its own sheet', async () => {
    const [option] = draft.options
    const items = [30, 31].map((photoId, id): ProposalItem => ({ id, photoId, title: `照${photoId}`, spec: '', reaction: '' }))
    serve({ ...draft, options: [{ ...option, sections: [{ ...option.sections[0], items }] }, { ...option, id: 8, name: '方案 B', sections: [] }] })
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: '客廳照片 2：照31' }))
    const sheet = () => within(screen.getByRole('dialog', { name: /照片 \d$/ }))
    expect(sheet().getByRole('button', { name: '往後移' })).toBeDisabled()
    fireEvent.click(sheet().getByRole('button', { name: '往前移' }))
    fireEvent.click(sheet().getByRole('button', { name: '＋ 廚房' }))
    fireEvent.click(sheet().getByRole('button', { name: '設成封面' }))
    expect(sheet().getByRole('button', { name: '這張是封面' })).toBeDisabled()
    fireEvent.click(sheet().getByRole('button', { name: '方案 B' }))
    fireEvent.click(sheet().getByRole('button', { name: '完成' }))
    expect(screen.getByRole('button', { name: '方案 B' })).toHaveAttribute('aria-pressed', 'true')
    expect(tiles()).toEqual(['廚房照片 1：照31'])
    fireEvent.click(screen.getByRole('button', { name: '廚房照片 1：照31' }))
    fireEvent.click(sheet().getByRole('button', { name: '移除照片' }))
    expect(tiles()).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: '復原「照31」' }))
    fireEvent.click(screen.getByRole('button', { name: '簡報給業主看' }))
    await waitFor(() => expect(updates()).toHaveLength(1))
    expect(updates()[0].body?.options.map(({ sections }) => sections.map((section) => section.items))).toEqual([
      [[{ photoId: 30, title: '照30', spec: '' }], []],
      [[{ photoId: 31, title: '照31', spec: '', cover: true }]],
    ])
  })

  it('shows what the client will see beside the layout on a computer', async () => {
    stubScreenWidth(1280)
    serve(draft)
    renderPage()
    fireEvent.change(await screen.findByLabelText('提案名稱'), { target: { value: '木質的家' } })
    expect(within(screen.getByRole('complementary', { name: '業主看到的畫面' })).getByText('木質的家')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '預覽' })).toBeNull()
  })
})
