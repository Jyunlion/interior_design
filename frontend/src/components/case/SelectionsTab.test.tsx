import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case, Selection } from '../../api/types.ts'
import SelectionsTab from './SelectionsTab.tsx'
import { inspiration } from '../../test/inspirations.ts'
import { findRowMenu, pickFromRowMenu } from '../../test/rowMenu.ts'

vi.mock('../../lib/caseRooms.ts', () => ({ useCaseRooms: () => ({ rooms: ['主臥', '主浴'], ready: true }) }))

const caseData = { id: 7, name: '陳宅' } as Case
const signedCase = { ...caseData, summary: { confirmedQuoteTotal: 900_000 } } as Case

const confirmed: Selection = {
  id: 1,
  caseId: 7,
  location: '主臥',
  item: '牆面漆',
  spec: '得利 A986 雲霧白',
  note: '',
  trade: '',
  photoIds: [],
  status: 'confirmed',
  confirmedAt: '2026-12-09T04:00:00Z',
  confirmedBy: '陳小姐',
  createdAt: '2026-12-08T04:00:00Z',
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

async function openTile(name: RegExp) {
  fireEvent.click(await screen.findByRole('link', { name }))
  return screen.findByRole('dialog')
}

async function openReminders() {
  fireEvent.click(await screen.findByRole('button', { name: /共 \d+ 件/, expanded: false }))
}

async function withoutPicture() {
  fireEvent.click(await screen.findByRole('button', { name: '沒有照片，直接填' }))
}

function showing(name: string) {
  return screen.findByRole('dialog', { name })
}

describe('SelectionsTab', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.removeItem('selectionsWallBy')
  })

  it('opens the item a link names, turns to the next one and closes back to the wall', async () => {
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(String(input).endsWith('/selections') ? [confirmed, { ...confirmed, id: 31, item: '地板' }] : []))))
    render(
      <MemoryRouter initialEntries={['/cases/1?tab=selections#selection-31']}>
        <SelectionsTab caseData={caseData} />
      </MemoryRouter>,
    )
    const floor = await showing('主臥・地板')
    expect(floor).toHaveTextContent('全部選材 2／2')
    expect(within(floor).getByRole('button', { name: '下一項' })).toBeDisabled()
    fireEvent.click(within(floor).getByRole('button', { name: '上一項：主臥・牆面漆' }))
    await showing('主臥・牆面漆')
    fireEvent.keyDown(document.body, { key: 'ArrowRight' })
    fireEvent.click(within(await showing('主臥・地板')).getByRole('button', { name: /^全部選材/ }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByRole('link', { name: /主臥・地板/ })).not.toHaveAttribute('aria-current')
  })

  it('starts a new item with the room, name and trade the furnishing list asks for', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse([]))))
    render(
      <MemoryRouter initialEntries={[`/cases/7?${new URLSearchParams({ tab: 'selections', add: '主臥', item: '床架', trade: '軟裝' })}`]}>
        <SelectionsTab caseData={caseData} />
      </MemoryRouter>,
    )
    expect(await screen.findByText('主臥・床架')).toBeInTheDocument()
    await withoutPicture()
    expect(screen.getByText('主臥・床架')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '改位置或項目' }))
    expect(screen.getByDisplayValue('床架')).toBeTruthy()
    expect(screen.getByDisplayValue('主臥')).toBeTruthy()
    expect(screen.getByDisplayValue('軟裝')).toBeTruthy()
    expect(screen.getByRole('link', { name: /軟裝採購/ })).toHaveAttribute('href', '/cases/7/furnishings?from=selections')
  })

  it('shows who in the family likes which option, on open and answered items', async () => {
    const at = '2026-12-25T01:00:00Z'
    const tile = { ...confirmed, id: 41, item: '壁磚', spec: '亮面白', status: 'draft', confirmedAt: null, confirmedBy: '' }
    const opinions = [{ member: '太太', selectionId: 41, reaction: 'like', at }, { member: '先生', selectionId: 42, reaction: 'like', at }, { member: '先生', selectionId: 41, comment: '灰的耐髒', at }, { member: '媽媽', proposalId: 9, comment: '提案說的話', at }]
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(String(input).endsWith('/selections') ? [tile, { ...tile, id: 42, spec: '霧面灰' }] : String(input).endsWith('/family-opinions') ? opinions : []))))
    render(
      <MemoryRouter initialEntries={['/cases/7?tab=selections#selection-41']}>
        <SelectionsTab caseData={caseData} />
      </MemoryRouter>,
    )
    const pane = await showing('主臥・壁磚')
    expect(await within(pane).findByText('太太喜歡')).toBeInTheDocument()
    const [white, gray] = within(within(pane).getByRole('list', { name: '主臥・壁磚的選項' })).getAllByRole('listitem')
    expect(white).toHaveTextContent('太太喜歡')
    expect(gray).toHaveTextContent('先生喜歡')
    expect(within(pane).getByRole('list', { name: '家人留的話' })).toHaveTextContent('先生：灰的耐髒')
    expect(pane).not.toHaveTextContent('提案說的話')
  })

  it('goes back to the space or the meeting record that opened an item', async () => {
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(String(input).endsWith('/selections') ? [confirmed] : []))))
    const { unmount } = render(
      <MemoryRouter initialEntries={['/cases/7?tab=selections&space=主臥#selection-1']}>
        <SelectionsTab caseData={caseData} />
      </MemoryRouter>,
    )
    expect(within(await showing('主臥・牆面漆')).getByRole('link', { name: '主臥' })).toHaveAttribute('href', '/cases/7/spaces/%E4%B8%BB%E8%87%A5')
    unmount()
    render(
      <MemoryRouter initialEntries={['/cases/7?tab=selections&via=agenda#selection-1']}>
        <SelectionsTab caseData={caseData} />
      </MemoryRouter>,
    )
    expect(within(await showing('主臥・牆面漆')).getByRole('link', { name: '會議記錄' })).toHaveAttribute('href', '/cases/7/agenda?view=record')
  })

  it('compares the options of an item and adds a photo to the one without', async () => {
    const draft = (id: number, spec: string, more: Partial<Selection>): Selection => ({ ...confirmed, id, item: '地板', spec, status: 'draft', confirmedAt: null, confirmedBy: '', ...more })
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(String(input).endsWith('/selections') ? [draft(2, '白橡木', { photoIds: [8], priceDelta: 0, leadDays: 14 }), draft(3, '胡桃木', {})] : []))))
    render(<SelectionsTab caseData={caseData} />, { wrapper: MemoryRouter })
    const pane = await openTile(/主臥・地板/)
    const [first, second] = within(within(pane).getByRole('list', { name: '主臥・地板的選項' })).getAllByRole('listitem')
    expect(within(first).getByRole('img', { name: '主臥・地板 樣品照片' })).toHaveAttribute('src', '/api/photos/8?size=screen')
    expect(first).toHaveTextContent('選項 A')
    expect(first).toHaveTextContent('已含在報價交期 14 天')
    expect(second).toHaveTextContent('沒寫價差沒填交期')
    expect(within(second).getByLabelText('＋ 照片：主臥・地板（胡桃木）')).toHaveAttribute('type', 'file')
  })

  it('remembers whether the wall goes by space or by trade', async () => {
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(String(input).endsWith('/selections') ? [{ ...confirmed, trade: '油漆' }] : []))))
    const { unmount } = render(<SelectionsTab caseData={caseData} />, { wrapper: MemoryRouter })
    expect(await screen.findByRole('region', { name: '主臥' })).toHaveTextContent('都定了')
    fireEvent.click(screen.getByRole('button', { name: '依工種' }))
    expect(screen.getByRole('region', { name: '油漆' })).toBeInTheDocument()
    unmount()
    render(<SelectionsTab caseData={caseData} />, { wrapper: MemoryRouter })
    expect(await screen.findByRole('region', { name: '油漆' })).toBeInTheDocument()
  })

  it('records a choice made in person, marked as hers, and takes it back', async () => {
    let list: Selection[] = [{ ...confirmed, id: 5, status: 'draft', confirmedAt: null, confirmedBy: '' }]
    const sent: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input).endsWith('/selections/5/in-person')) {
          const { chosen } = JSON.parse(String(init?.body))
          sent.push(chosen)
          list = [chosen ? { ...confirmed, id: 5, confirmedBy: '', inPersonAt: '2026-12-09T04:00:00Z', inPersonUndo: true } : { ...confirmed, id: 5, status: 'draft', confirmedAt: null, confirmedBy: '' }]
          return Promise.resolve(jsonResponse(list[0]))
        }
        return Promise.resolve(jsonResponse(String(input).endsWith('/selections') ? list : []))
      }),
    )
    render(<SelectionsTab caseData={caseData} />, { wrapper: MemoryRouter })
    await openTile(/牆面漆/)
    fireEvent.click(await screen.findByRole('button', { name: '業主當面選定：主臥・牆面漆（得利 A986 雲霧白）' }))
    expect(await screen.findByText('✓ 已記成當面選定')).toBeInTheDocument()
    expect(await screen.findByText(/當面記下$/)).toBeInTheDocument()
    expect(screen.getByText('已定・當面選定')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '改回待確認：主臥・牆面漆' }))
    expect(await screen.findByRole('button', { name: /^業主當面選定：/ })).toBeInTheDocument()
    expect(sent).toEqual([true, false])
  })

  it('adds a selection and keeps confirmed ones locked', async () => {
    let list: Selection[] = [confirmed]
    const fetchMock = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'POST') {
        const body = JSON.parse(String(init.body))
        expect(body).toEqual({ location: '客浴', item: '地磚', spec: '冠軍 60x60 霧面灰', note: '', trade: '泥作', photoIds: [], priceDelta: null })
        const created: Selection = { ...confirmed, ...body, id: 2, status: 'draft', confirmedAt: null, confirmedBy: '' }
        list = [created, ...list]
        return Promise.resolve(jsonResponse(created, 201))
      }
      return Promise.resolve(jsonResponse(list))
    })
    vi.stubGlobal('fetch', fetchMock)
    const scrolled: string[] = []
    HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) {
      scrolled.push(this.dataset.tile ?? this.id)
    }
    const onChanged = vi.fn()
    render(<SelectionsTab caseData={caseData} onChanged={onChanged} />, { wrapper: MemoryRouter })

    const locked = await openTile(/牆面漆/)
    expect(within(locked).getByText(/陳小姐 於/)).toBeTruthy()
    fireEvent.click(await findRowMenu('主臥・牆面漆'))
    expect(screen.queryByRole('menuitem', { name: '編輯' })).toBeNull()
    fireEvent.click(within(locked).getByRole('button', { name: '選材' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    fireEvent.click(screen.getByRole('button', { name: '新增選材' }))
    await withoutPicture()
    expect(screen.queryByRole('button', { name: '拍照' })).toBeNull()
    expect(screen.getByRole('button', { name: '＋ 加照片' })).toBeInTheDocument()
    expect(screen.getByLabelText('品牌、型號或色號')).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: '還缺項目' }))
    expect(screen.getByLabelText('項目')).toHaveFocus()
    fireEvent.change(screen.getByLabelText('位置'), { target: { value: '客浴' } })
    fireEvent.click(within(screen.getByRole('group', { name: '常選的材料' })).getByRole('button', { name: '地磚' }))
    expect(screen.getByLabelText('項目')).toHaveValue('地磚')
    fireEvent.click(screen.getByRole('button', { name: '還缺品牌或照片' }))
    expect(screen.getByRole('alert')).toHaveTextContent('沒有照片時，請寫品牌、型號或色號')
    fireEvent.change(screen.getByLabelText('品牌、型號或色號'), { target: { value: '冠軍 60x60 霧面灰' } })
    fireEvent.click(screen.getByRole('button', { name: '加入選材' }))

    const added = (await screen.findByRole('link', { name: /客浴・地磚/ })).closest('li') as HTMLElement
    await waitFor(() => expect(within(added).getByRole('status')).toHaveTextContent('已加入'))
    await waitFor(() => expect(scrolled).toContain('2'))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByRole('button', { name: /1 項還沒請業主選/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: '請業主選' })).toHaveClass('button--primary')
    expect(onChanged).toHaveBeenCalledTimes(1)
  })

  describe('starting from a picture', () => {
    function stubPictures() {
      const posts: Record<string, unknown>[] = []
      vi.stubGlobal(
        'fetch',
        vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
          const url = String(input)
          if (init?.method === 'POST' && url.endsWith('/photos')) {
            return Promise.resolve(jsonResponse({ id: 41 }, 201))
          }
          if (init?.method === 'POST' && url.endsWith('/proposal-items-from-inspirations')) {
            return Promise.resolve(jsonResponse([{ photoId: 52, title: '', spec: '' }]))
          }
          if (init?.method === 'POST' && url.endsWith('/selections')) {
            posts.push(JSON.parse(String(init.body)))
            return Promise.resolve(jsonResponse({ ...confirmed, id: 2, status: 'draft', confirmedAt: null, confirmedBy: '' }, 201))
          }
          if (url.endsWith('/inspirations') && !url.includes('/cases/')) {
            return Promise.resolve(jsonResponse({ photos: [inspiration(5, { room: 'bath' })], limit: 1000 }))
          }
          if (url.endsWith('/first-meeting')) {
            return Promise.resolve(jsonResponse({ answers: [], intake: null, photos: [] }))
          }
          return Promise.resolve(jsonResponse([]))
        }),
      )
      return posts
    }

    const more = () => screen.getByText('更多').closest('details') as HTMLDetailsElement

    it('takes a photo, a room and an item, and needs no words', async () => {
      const posts = stubPictures()
      render(<SelectionsTab caseData={caseData} />, { wrapper: MemoryRouter })
      fireEvent.click(await screen.findByRole('button', { name: '新增選材' }))
      expect(screen.queryByLabelText('項目')).toBeNull()
      fireEvent.change(screen.getByLabelText('拍照'), { target: { files: [new File(['x'], 'tile.gif', { type: 'image/gif' })] } })
      expect(await screen.findByRole('img', { name: '已上傳照片' })).toHaveAttribute('src', '/api/photos/41?size=thumb')
      expect(more()).not.toHaveAttribute('open')
      expect(within(more()).getByText('品牌、價差、工種、期限')).toBeVisible()
      fireEvent.click(screen.getByRole('button', { name: '主浴' }))
      const items = within(screen.getByRole('group', { name: '常選的材料' }))
      expect(items.getAllByRole('button').slice(0, 5).map(({ textContent }) => textContent)).toEqual(['地磚', '壁磚', '面盆', '龍頭', '馬桶'])
      fireEvent.click(items.getByRole('button', { name: '壁磚' }))
      expect(more().querySelector('summary')).toHaveTextContent('更多泥作')
      fireEvent.click(screen.getByRole('button', { name: '加入選材' }))
      await waitFor(() => expect(posts).toEqual([{ location: '主浴', item: '壁磚', spec: '如照片', note: '', trade: '泥作', photoIds: [41], priceDelta: null }]))
    })

    it('asks for the brand again when the only photo is taken away, and gives the photo back', async () => {
      stubPictures()
      render(<SelectionsTab caseData={caseData} />, { wrapper: MemoryRouter })
      fireEvent.click(await screen.findByRole('button', { name: '新增選材' }))
      fireEvent.change(screen.getByLabelText('從相簿選'), { target: { files: [new File(['x'], 'tile.gif', { type: 'image/gif' })] } })
      fireEvent.click(await screen.findByRole('button', { name: '移除照片 1' }))
      expect(more()).not.toContainElement(screen.getByLabelText('品牌、型號或色號'))
      fireEvent.click(screen.getByRole('button', { name: /^復原/ }))
      expect(await screen.findByRole('img', { name: '已上傳照片' })).toBeInTheDocument()
      expect(more()).toContainElement(screen.getByLabelText('品牌、型號或色號'))
    })

    it('takes a picture from the inspiration library', async () => {
      const posts = stubPictures()
      render(<SelectionsTab caseData={caseData} />, { wrapper: MemoryRouter })
      fireEvent.click(await screen.findByRole('button', { name: '新增選材' }))
      fireEvent.click(screen.getByRole('button', { name: '從靈感圖庫挑' }))
      const library = await screen.findByRole('dialog', { name: '從靈感圖庫挑' })
      fireEvent.click(within(await within(library).findByRole('list', { name: '靈感照片' })).getByRole('button'))
      fireEvent.click(await within(library).findByRole('button', { name: '加入 1 張' }))
      expect(await screen.findByRole('img', { name: '已上傳照片' })).toHaveAttribute('src', '/api/photos/52?size=thumb')
      await waitFor(() => expect(screen.queryByRole('dialog', { name: '從靈感圖庫挑' })).toBeNull())
      fireEvent.change(screen.getByLabelText('項目'), { target: { value: '燈具' } })
      fireEvent.click(screen.getByRole('button', { name: '加入選材' }))
      await waitFor(() => expect(posts[0]).toMatchObject({ item: '燈具', spec: '如照片', photoIds: [52] }))
    })

    it('opens the fold for a price without an amount', async () => {
      const posts = stubPictures()
      render(<SelectionsTab caseData={caseData} />, { wrapper: MemoryRouter })
      fireEvent.click(await screen.findByRole('button', { name: '新增選材' }))
      await withoutPicture()
      fireEvent.change(screen.getByLabelText('品牌、型號或色號'), { target: { value: '冠軍' } })
      fireEvent.click(screen.getByRole('button', { name: '地磚' }))
      fireEvent.click(within(more()).getByText('更多'))
      fireEvent.click(screen.getByRole('button', { name: '加價' }))
      fireEvent.click(within(more()).getByText('更多'))
      await waitFor(() => expect(more()).not.toHaveAttribute('open'))
      await new Promise((settled) => setTimeout(settled, 0))
      expect(within(more()).getByText('加價 還沒填金額・泥作')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: '加入選材' }))
      expect(await screen.findByText('請填差多少錢，只填大於 0 的整數')).toBeVisible()
      expect(posts).toEqual([])
    })
  })

  it('fills the place from a room of the case, and leaves it alone for another option', async () => {
    const answers = (url: string) => (url.endsWith('/selections') ? [{ ...confirmed, status: 'draft', confirmedAt: null, confirmedBy: '' }] : [])
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(answers(String(input))))))
    render(<SelectionsTab caseData={caseData} />, { wrapper: MemoryRouter })
    fireEvent.click(await screen.findByRole('button', { name: '新增選材' }))
    await withoutPicture()
    const spaces = within(await screen.findByRole('group', { name: '這案的空間' }))
    fireEvent.click(spaces.getByRole('button', { name: '主浴' }))
    expect(screen.getByLabelText('位置')).toHaveValue('主浴')
    expect(spaces.getByRole('button', { name: '主浴', pressed: true })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('位置'), { target: { value: '主浴乾區' } })
    expect(spaces.queryByRole('button', { pressed: true })).toBeNull()
  })

  it('offers a second option right on the tile of an item nobody was asked about', async () => {
    const alone: Selection = { ...confirmed, id: 2, item: '地板', spec: '白橡木', status: 'draft', confirmedAt: null, confirmedBy: '', unasked: true }
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(String(input).endsWith('/selections') ? [alone] : []))))
    render(<SelectionsTab caseData={caseData} />, { wrapper: MemoryRouter })
    fireEvent.click(await screen.findByRole('button', { name: /^再加一款讓業主選/ }))
    expect(await screen.findByRole('group', { name: '先放照片' })).toBeInTheDocument()
  })

  it('labels options and starts another option for the same item', async () => {
    const draft = (id: number, spec: string): Selection => ({ ...confirmed, id, item: '地板', spec, status: 'draft', confirmedAt: null, confirmedBy: '' })
    const declined: Selection = { ...confirmed, id: 9, item: '窗簾', spec: '米色', status: 'declined', confirmedAt: null, confirmedBy: '' }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse([draft(2, '白橡木'), draft(3, '胡桃木'), declined]))))
    render(<SelectionsTab caseData={caseData} />, { wrapper: MemoryRouter })

    expect(await screen.findByRole('link', { name: /主臥・窗簾/ })).toHaveTextContent('業主沒選')
    expect(screen.getByRole('link', { name: /主臥・地板/ })).toHaveTextContent('2 選 1')
    const pane = await openTile(/主臥・地板/)
    expect(within(pane).getByText('選項 B')).toBeTruthy()
    fireEvent.click(within(pane).getByRole('button', { name: '加一個選項' }))
    await withoutPicture()
    expect(screen.queryByLabelText('位置')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '改位置或項目' }))
    expect(screen.getByLabelText('位置')).toHaveValue('主臥')
    expect(screen.getByLabelText('項目')).toHaveValue('地板')
  })

  it('opens the swap form for a decided item with place, trade and quantity filled, and warns who has the old one', async () => {
    const original: Selection = { ...confirmed, location: '客廳', item: '地板', spec: '超耐磨', trade: '木作', priceDelta: 12000 }
    let list: Selection[] = [original]
    const sent: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (url.endsWith('/selections/1/swap')) {
          return Promise.resolve(jsonResponse({ quantityMilli: 8000, unit: '坪', crews: [{ id: 4, trade: '木作', crewName: '阿木', startsOn: '2026-12-28', state: 'seen', token: 'crew' }] }))
        }
        if (init?.method === 'POST' && url.endsWith('/selections')) {
          const body = JSON.parse(String(init.body))
          sent.push(body)
          const created: Selection = { ...original, ...body, id: 2, status: 'draft', confirmedAt: null, confirmedBy: '' }
          list = [created, ...list]
          return Promise.resolve(jsonResponse(created, 201))
        }
        return Promise.resolve(url.includes('/surfaces') ? jsonResponse({}, 500) : jsonResponse(url.endsWith('/selections') ? list : []))
      }),
    )
    render(<SelectionsTab caseData={caseData} />, { wrapper: MemoryRouter })
    const pane = await openTile(/客廳・地板/)
    expect(within(pane).queryByText(/看過原本這一款/)).toBeNull()
    fireEvent.click(within(pane).getByRole('button', { name: '業主想換' }))
    expect(await within(pane).findByText('客廳・地板・木作・8 坪')).toBeInTheDocument()
    expect(within(pane).getByText('木作（阿木）看過原本這一款')).toBeInTheDocument()
    expect(within(pane).getByRole('link', { name: 'LINE 請師傅先暫停：木作 阿木' })).toBeInTheDocument()
    await withoutPicture()
    expect(within(pane).queryByLabelText('位置')).toBeNull()
    expect(within(pane).getByRole('button', { name: '減價' })).toBeVisible()
    fireEvent.change(within(pane).getByLabelText(/改成哪一款/), { target: { value: '海島型' } })
    fireEvent.click(within(pane).getByRole('button', { name: '減價' }))
    fireEvent.click(within(pane).getByRole('button', { name: '加入選項' }))
    expect(await within(pane).findByText('請填差多少錢，只填大於 0 的整數')).toBeInTheDocument()
    fireEvent.change(within(pane).getByLabelText('每坪減多少'), { target: { value: '500' } })
    fireEvent.click(within(pane).getByRole('button', { name: '加入選項' }))
    const changes = await within(pane).findByRole('list', { name: '客廳・地板想換的選項' })
    expect(sent).toEqual([{ location: '客廳', item: '地板', spec: '海島型', note: '', trade: '木作', photoIds: [], priceDelta: 8000, quantityMilli: 8000, unit: '坪' }])
    expect(changes).toHaveTextContent('海島型')
    expect(changes.textContent?.replaceAll('\u00a0', ' ')).toContain('比原本減 NT$ 4,000')
    expect(within(pane).getByText('業主確認前，照原本的這一款。')).toBeInTheDocument()
    expect(within(pane).getByRole('list', { name: '客廳・地板的選項' })).toHaveTextContent('超耐磨')
  })

  it('lets the designer change, drop and restore the day to decide an item, once per item', async () => {
    const draft = (id: number, item: string, decision: Selection['decision']): Selection => ({ ...confirmed, id, item, status: 'draft', confirmedAt: null, confirmedBy: '', decision })
    const byRule = { by: '2099-01-10', source: 'rule', ruleDay: '2099-01-10', trade: '泥作', crewStartsOn: '2099-01-27' } as const
    let tile: Selection['decision'] = byRule
    const sent: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'PUT') {
          expect(String(input)).toContain('/selections/2/decide-by')
          const { decideBy } = JSON.parse(String(init.body)) as { decideBy: string | null }
          sent.push(decideBy)
          tile = decideBy === null ? byRule : { ...byRule, by: decideBy, source: decideBy ? 'designer' : 'cleared' }
          return Promise.resolve(new Response(null, { status: 204 }))
        }
        return Promise.resolve(jsonResponse(String(input).endsWith('/selections') ? [draft(2, '地磚', tile), draft(3, '地磚', tile), draft(4, '地板', { by: '', source: 'rule', trade: '木作' })] : []))
      }),
    )
    render(<SelectionsTab caseData={caseData} />, { wrapper: MemoryRouter })
    await openTile(/主臥・地板/)
    expect(screen.getByText('沒有決定期限（還沒排木作進場）')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '上一項：主臥・地磚' }))
    expect(await screen.findAllByText('請業主 1/10（六）前決定')).toHaveLength(1)

    fireEvent.click(screen.getByRole('button', { name: '改期限：主臥・地磚' }))
    fireEvent.change(screen.getByLabelText('請業主在哪天前決定'), { target: { value: '2099-01-05' } })
    fireEvent.click(screen.getByRole('button', { name: '存期限' }))
    expect(await screen.findByText('請業主 1/5（一）前決定')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '改期限：主臥・地磚' }))
    fireEvent.click(screen.getByRole('button', { name: '不要期限' }))
    expect(await screen.findByText('沒有決定期限（您取消了期限）')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '訂期限：主臥・地磚' }))
    fireEvent.click(screen.getByRole('button', { name: '照排程算（1/10（六））' }))
    expect(await screen.findByText('請業主 1/10（六）前決定')).toBeInTheDocument()
    expect(sent).toEqual(['2099-01-05', '', null])
  })

  it('reminds the client on LINE when the selections link has waited 3 days', async () => {
    const draft: Selection = { ...confirmed, id: 3, location: '客浴', item: '地磚', status: 'draft', confirmedAt: null, confirmedBy: '' }
    const posts: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'POST') {
          posts.push(url)
          return Promise.resolve(jsonResponse({ lastRemindedAt: '2026-12-15T02:00:00Z', remindCount: 2 }))
        }
        if (url.endsWith('/client-todos')) {
          return Promise.resolve(
            jsonResponse([
              { kind: 'selections', title: '選材確認', count: 1, overdue: false, token: 'stok', targetId: 7, since: '2026-12-11T02:00:00Z', waitingDays: 4, lastRemindedAt: '2026-12-13T02:00:00Z', remindCount: 1 },
            ]),
          )
        }
        return Promise.resolve(jsonResponse([draft]))
      }),
    )
    const onChanged = vi.fn()
    render(<SelectionsTab caseData={{ ...caseData, clientName: '陳小姐' }} onChanged={onChanged} />, { wrapper: MemoryRouter })

    await openReminders()
    const reminder = await screen.findByRole('region', { name: '選材確認提醒' })
    expect(reminder).toHaveTextContent('已等業主 4 天，還有 1 項沒選')
    expect(within(reminder).getByText('上次提醒 12/13・共 1 次')).toBeTruthy()
    const link = within(reminder).getByRole('link', { name: 'LINE 提醒業主選材' })
    const text = decodeURIComponent(link.getAttribute('href') ?? '')
    expect(text).toContain('陳小姐您好，之前傳給您的選材還有 1 項等您確認')
    expect(text).toContain('/s/stok')
    fireEvent.click(link)
    expect(await within(reminder).findByText('上次提醒 12/15・共 2 次')).toBeTruthy()
    expect(posts).toEqual(['/api/cases/7/selections-reminded'])
    expect(onChanged).toHaveBeenCalledTimes(1)
  })

  it('stays quiet while the selections link is fresh', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) =>
        Promise.resolve(
          jsonResponse(
            String(input).endsWith('/client-todos')
              ? [{ kind: 'selections', title: '選材確認', count: 1, overdue: false, token: 'stok', targetId: 7, since: '2026-12-14T02:00:00Z', waitingDays: 2 }]
              : [confirmed],
          ),
        ),
      ),
    )
    render(<SelectionsTab caseData={caseData} />, { wrapper: MemoryRouter })
    await screen.findByRole('link', { name: /牆面漆/ })
    expect(screen.queryByRole('region', { name: '要處理的選材' })).toBeNull()
  })

  it('fills the form from the library and saves a selection into the library', async () => {
    const material = { id: 5, trade: '泥作', name: '地磚', spec: '霧面灰', vendor: '大同建材', vendorContact: '', price: 1800, unit: '坪', note: '', photoIds: [], createdAt: '', updatedAt: '' }
    const other = { ...confirmed, id: 3, location: '客廳', item: '地板', spec: '橡木' }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        if (url.endsWith('/api/materials')) {
          return Promise.resolve(jsonResponse([material]))
        }
        if (url.endsWith('/selection-from-material/5')) {
          return Promise.resolve(jsonResponse({ location: '', item: '地磚', spec: '霧面灰', note: '', trade: '泥作', photoIds: [31] }))
        }
        if (url.endsWith('/selections/1/material')) {
          return Promise.resolve(jsonResponse({ material, created: true }, 201))
        }
        if (url.endsWith('/selections/3/material')) {
          return Promise.resolve(jsonResponse({ material, created: false }))
        }
        return Promise.resolve(jsonResponse(url.endsWith('/client-todos') ? [] : [confirmed, other]))
      }),
    )
    render(
      <MemoryRouter>
        <SelectionsTab caseData={caseData} />
      </MemoryRouter>,
    )
    await openTile(/牆面漆/)
    pickFromRowMenu('存到材料庫', { about: '主臥・牆面漆' })
    expect((await screen.findByRole('link', { name: '補廠商和價格' })).getAttribute('href')).toBe('/catalog/materials/5')
    fireEvent.click(screen.getByRole('button', { name: '下一項：客廳・地板' }))
    await showing('客廳・地板')
    pickFromRowMenu('存到材料庫', { about: '客廳・地板' })
    expect(await screen.findByText('材料庫已經有這項')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '新增選材' }))
    await showing('新增選材')
    fireEvent.click(screen.getByRole('button', { name: '從材料庫帶入' }))
    const sheet = screen.getByRole('dialog', { name: '從材料庫帶入' })
    fireEvent.click(await within(sheet).findByRole('button', { name: /地磚/ }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '從材料庫帶入' })).toBeNull())
    expect((screen.getByLabelText('項目') as HTMLInputElement).value).toBe('地磚')
    expect((screen.getByLabelText('品牌、型號或色號') as HTMLInputElement).value).toBe('霧面灰')
    expect(screen.getByRole('img', { name: '已上傳照片' }).getAttribute('src')).toBe('/api/photos/31?size=thumb')
    expect((screen.getByLabelText('給哪個工種看（選填）') as HTMLInputElement).value).toBe('泥作')
  })

  function stubCase(selections: Selection[], schedule: { trade: string; doneAt: string | null }[]) {
    let list = selections
    const puts: { url: string; body: unknown }[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'PUT') {
          const body = JSON.parse(String(init.body))
          puts.push({ url, body })
          const id = Number(url.split('/')[3])
          list = list.map((selection) => (selection.id === id ? { ...selection, ...body } : selection))
          return Promise.resolve(jsonResponse(list.find((selection) => selection.id === id)))
        }
        if (url.endsWith('/schedule')) {
          return Promise.resolve(jsonResponse(schedule))
        }
        return Promise.resolve(jsonResponse(url.endsWith('/client-todos') ? [] : list))
      }),
    )
    return puts
  }

  it('points out selections a scheduled crew cannot see and sets the trade on a confirmed one', async () => {
    const puts = stubCase([confirmed], [{ trade: '油漆工程', doneAt: null }])
    render(<SelectionsTab caseData={caseData} />, { wrapper: MemoryRouter })

    await openReminders()
    expect(screen.getByText('油漆工程師傅的連結看不到')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '設為油漆工程：主臥・牆面漆（得利 A986 雲霧白）' }))
    await waitFor(() => expect(screen.queryByText(/沒設工種/)).toBeNull())
    expect(puts).toEqual([{ url: '/api/selections/1/trade', body: { trade: '油漆工程' } }])

    const pane = await openTile(/牆面漆/)
    expect(pane).toHaveTextContent('工種油漆工程')
    fireEvent.click(within(pane).getByRole('button', { name: '改工種' }))
    expect(screen.getByRole('button', { name: '油漆工程' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: '木作' }))
    fireEvent.click(screen.getByRole('button', { name: '儲存工種' }))
    await waitFor(() => expect(pane).toHaveTextContent('工種木作'))
  })

  it('stays quiet when no scheduled crew would need the selection', async () => {
    stubCase([confirmed], [{ trade: '泥作', doneAt: null }, { trade: '油漆', doneAt: '2026-12-01T00:00:00Z' }])
    render(<SelectionsTab caseData={caseData} />, { wrapper: MemoryRouter })
    await screen.findByRole('link', { name: /牆面漆/ })
    expect(screen.queryByText(/沒設工種/)).toBeNull()
    expect(screen.queryByRole('button', { name: /^設為/ })).toBeNull()
  })

  it('highlights the chip of the same trade written differently', async () => {
    stubCase([{ ...confirmed, trade: '油漆' }], [{ trade: '油漆工程', doneAt: null }])
    render(<SelectionsTab caseData={caseData} />, { wrapper: MemoryRouter })
    await openTile(/牆面漆/)
    fireEvent.click(await screen.findByRole('button', { name: '改工種' }))
    expect(await screen.findByRole('button', { name: '油漆工程' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('follows the item name until the designer picks a trade', async () => {
    stubCase([], [{ trade: '水電工程', doneAt: null }])
    render(<SelectionsTab caseData={caseData} />, { wrapper: MemoryRouter })
    await screen.findByText(/還沒有選材/)
    fireEvent.click(screen.getByRole('button', { name: '新增選材' }))
    await withoutPicture()
    const field = screen.getByLabelText('給哪個工種看（選填）') as HTMLInputElement
    const item = screen.getByLabelText('項目')
    await screen.findByRole('button', { name: '水電工程' })
    fireEvent.change(item, { target: { value: '面盆龍頭' } })
    expect(field.value).toBe('水電工程')
    fireEvent.change(item, { target: { value: '壁磚' } })
    expect(field.value).toBe('泥作')
    fireEvent.click(screen.getByRole('button', { name: '泥作' }))
    expect(field.value).toBe('泥作')
    fireEvent.change(item, { target: { value: '面盆龍頭' } })
    expect(field.value).toBe('泥作')
    fireEvent.change(field, { target: { value: '' } })
    fireEvent.change(item, { target: { value: '地磚' } })
    expect(field.value).toBe('')
  })

  it('asks for the amount before saving an extra price', async () => {
    const draft: Selection = { ...confirmed, status: 'draft', confirmedAt: null, confirmedBy: '', priceDelta: 0 }
    const puts = stubCase([draft], [])
    render(<SelectionsTab caseData={{ ...caseData, summary: { taxRate: 5 } } as Case} />, { wrapper: MemoryRouter })
    await openTile(/牆面漆/)
    expect(screen.getByText('已含在報價')).toBeTruthy()
    pickFromRowMenu('編輯')
    expect(screen.getByRole('button', { name: '已含在報價' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: '減價' }))
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(screen.getByRole('alert')).toHaveTextContent('請填差多少錢')
    expect(puts).toEqual([])
    fireEvent.change(screen.getByLabelText('減多少（NT$）'), { target: { value: '3,000' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(await screen.findByText('減 NT$ 3,000')).toBeTruthy()
    expect(puts).toEqual([{ url: '/api/selections/1', body: expect.objectContaining({ priceDelta: -3000 }) }])
  })

  it('offers the undecided item at the same location as the group for a second material', async () => {
    const tile: Selection = { ...confirmed, id: 2, location: '客廳', item: '地板', spec: '拋光磚 60x60', status: 'draft', confirmedAt: null, confirmedBy: '' }
    const material = { id: 5, trade: '木作', name: '超耐磨木地板', spec: '橡木色', vendor: '', vendorContact: '', price: 0, unit: '', note: '', photoIds: [], createdAt: '', updatedAt: '' }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        if (url.endsWith('/api/materials')) {
          return Promise.resolve(jsonResponse([material]))
        }
        if (url.endsWith('/selection-from-material/5')) {
          return Promise.resolve(jsonResponse({ location: '', item: '超耐磨木地板', spec: '橡木色', note: '', trade: '木作', photoIds: [31], priceDelta: null }))
        }
        return Promise.resolve(jsonResponse(/client-todos|schedule/.test(url) ? [] : [tile]))
      }),
    )
    render(<SelectionsTab caseData={caseData} />, { wrapper: MemoryRouter })
    await screen.findByRole('link', { name: /客廳・地板/ })
    fireEvent.click(screen.getByRole('button', { name: '新增選材' }))
    fireEvent.click(screen.getByRole('button', { name: '從材料庫帶入' }))
    fireEvent.click(await within(screen.getByRole('dialog', { name: '從材料庫帶入' })).findByRole('button', { name: /超耐磨木地板/ }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '從材料庫帶入' })).toBeNull())
    expect(screen.queryByRole('group', { name: '是不是同一項的選項' })).toBeNull()
    fireEvent.change(screen.getByLabelText('位置'), { target: { value: '客廳' } })
    const question = screen.getByRole('group', { name: '是不是同一項的選項' })
    fireEvent.click(within(question).getByRole('button', { name: '是「地板」的選項' }))
    expect((screen.getByLabelText('項目') as HTMLInputElement).value).toBe('地板')
    expect((screen.getByLabelText('品牌、型號或色號') as HTMLInputElement).value).toBe('超耐磨木地板 橡木色')
    expect(screen.getByText('會和「地板」的其他選項放在一起，讓業主挑一個。')).toBeTruthy()
  })

  it('brings back items the client disliked and starts a new option for them', async () => {
    stubCase([{ ...confirmed, status: 'rejected', confirmedAt: null, confirmedBy: '', rejectedAt: '2026-12-20T00:00:00Z', rejectedBy: '陳小姐', clientComment: '想要暖一點' }], [])
    render(<SelectionsTab caseData={caseData} />, { wrapper: MemoryRouter })
    await openReminders()
    const redo = await screen.findByRole('region', { name: '業主都不喜歡的選材' })
    expect(redo).toHaveTextContent('業主說：想要暖一點')
    fireEvent.click(within(redo).getByRole('button', { name: '補新選項：主臥・牆面漆' }))
    await withoutPicture()
    expect(screen.getByRole('button', { name: '改位置或項目' }).parentElement).toHaveTextContent('主臥・牆面漆')
  })

  it('settles a difference that needs no change order and can undo it', async () => {
    const puts: unknown[] = []
    let list: Selection[] = [{ ...confirmed, priceDelta: 12000 }]
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'PUT') {
          const body = JSON.parse(String(init.body)) as { settled: boolean }
          puts.push([String(input), body])
          list = [{ ...list[0], priceSettled: body.settled }]
        }
        return Promise.resolve(jsonResponse(/client-todos|schedule/.test(String(input)) ? [] : list))
      }),
    )
    const onChanged = vi.fn()
    render(
      <MemoryRouter>
        <SelectionsTab caseData={signedCase} onChanged={onChanged} />
      </MemoryRouter>,
    )
    await openReminders()
    fireEvent.click(await screen.findByRole('button', { name: '不用另開變更單' }))
    await waitFor(() => expect(screen.queryByRole('region', { name: '選材價差' })).toBeNull())
    await openTile(/牆面漆/)
    expect(screen.getByText('價差不另開變更單')).toBeTruthy()
    expect(onChanged).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: /^改成要開/ }))
    expect(await screen.findByText('價差還沒開變更單')).toBeTruthy()
    expect(puts).toEqual([
      ['/api/cases/7/selection-price-settled', { selectionIds: [1], settled: true }],
      ['/api/cases/7/selection-price-settled', { selectionIds: [1], settled: false }],
    ])
  })

  it('talks about the quote, never a change order, until the quote is signed', async () => {
    const tile = { ...confirmed, priceDelta: 18_000 }
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(String(input).endsWith('/selections') ? [tile, { ...tile, id: 2, item: '地磚', priceDelta: -3000 }] : []))))
    const quoting = { ...caseData, unsignedQuote: { id: 4, version: 1, status: 'draft', total: 900_000 }, summary: { confirmedQuoteTotal: 0 } } as Case
    render(
      <MemoryRouter initialEntries={['/cases/7?tab=selections#selection-prices']}>
        <SelectionsTab caseData={quoting} />
      </MemoryRouter>,
    )
    const card = await screen.findByRole('region', { name: '選材價差' })
    expect(within(card).getByRole('button', { name: '放進報價：主臥・牆面漆' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /牆面漆/ })).toHaveTextContent('+18,000')
    expect(screen.getByRole('link', { name: /地磚/ })).toHaveTextContent('−3,000')
    expect(document.body).not.toHaveTextContent('變更單')
    fireEvent.click(screen.getByRole('button', { name: '新增選材' }))
    await withoutPicture()
    fireEvent.click(await screen.findByRole('button', { name: '加價' }))
    expect(screen.getByText(/業主簽了報價才算數/)).toBeInTheDocument()
    expect(document.body).not.toHaveTextContent('變更單')
  })

  it('asks about how much, not for an extra on the quote, when the client buys the item', async () => {
    const posts: unknown[] = []
    const theirs = { ...confirmed, status: 'draft' as const, confirmedAt: null, location: '客廳', item: '沙發', clientBuys: true, priceDelta: 48_000 }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') {
          posts.push(JSON.parse(String(init.body)))
          return Promise.resolve(jsonResponse(theirs))
        }
        return Promise.resolve(jsonResponse(String(input).endsWith('/selections') ? [theirs] : []))
      }),
    )
    render(
      <MemoryRouter initialEntries={['/cases/7?tab=selections&add=主臥&item=床架&trade=軟裝&clientItem=4']}>
        <SelectionsTab caseData={caseData} />
      </MemoryRouter>,
    )
    await withoutPicture()
    fireEvent.click(await screen.findByRole('button', { name: '大約多少' }))
    expect(screen.queryByRole('button', { name: '加價' })).toBeNull()
    expect(screen.getByText('業主自己付給店家，不算進報價。')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('品牌、型號或色號'), { target: { value: '橡木' } })
    fireEvent.click(screen.getByRole('button', { name: '加入選材' }))
    expect(await screen.findByText('請填大約多少錢，只填大於 0 的整數')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('大約多少（NT$）'), { target: { value: '22000' } })
    fireEvent.click(screen.getByRole('button', { name: '加入選材' }))
    await waitFor(() => expect(posts).toEqual([expect.objectContaining({ item: '床架', priceDelta: 22000, clientItemId: 4 })]))
  })

  it('knows from the place that the client buys it', async () => {
    const theirs = { ...confirmed, status: 'draft' as const, confirmedAt: null, location: '客廳', item: '沙發', clientBuys: true, priceDelta: 48_000 }
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(String(input).endsWith('/selections') ? [theirs] : []))))
    render(
      <MemoryRouter initialEntries={['/cases/7?tab=selections&add=客廳']}>
        <SelectionsTab caseData={caseData} />
      </MemoryRouter>,
    )
    await withoutPicture()
    expect(await screen.findByRole('button', { name: '加價' })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('項目'), { target: { value: '沙發' } })
    expect(screen.getByRole('button', { name: '大約多少' })).toBeInTheDocument()
  })

  it('says a placed difference goes over what the client can pay, with a way to go on trimming', async () => {
    const placed = { ...confirmed, priceDelta: 18_000, priceSettled: true, quoted: { quoteId: 4, version: 2, delta: 18_000, line: '地磚' } }
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(String(input).endsWith('/selections') ? [placed] : []))))
    const quoting = { ...caseData, clientLimit: 950_000, unsignedQuote: { id: 4, version: 2, status: 'draft', total: 968_900 } } as Case
    render(
      <MemoryRouter initialEntries={['/cases/7?tab=selections#selection-1']}>
        <SelectionsTab caseData={quoting} />
      </MemoryRouter>,
    )
    const pane = await showing('主臥・牆面漆')
    expect(within(pane).getAllByText('比業主說的上限多 NT$ 18,900')).toHaveLength(1)
    expect(within(pane).getByRole('link', { name: '接著調' })).toHaveAttribute('href', '/quotes/4/trial?case=7')
  })

  it('turns every unbilled difference into one draft with one tap', async () => {
    const posts: unknown[] = []
    const billed = { ...confirmed, id: 3, item: '窗簾', priceDelta: 500, changeOrderId: 8, changeOrderNumber: 1, changeOrderStatus: 'approved' as const }
    const list = [{ ...confirmed, priceDelta: 12000 }, { ...confirmed, id: 2, item: '地磚', priceDelta: -3000 }, billed]
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') {
          posts.push([String(input), JSON.parse(String(init.body))])
          return Promise.resolve(jsonResponse({ id: 9 }))
        }
        return Promise.resolve(jsonResponse(/client-todos|schedule/.test(String(input)) ? [] : list))
      }),
    )
    render(
      <MemoryRouter>
        <Routes>
          <Route path="/" element={<SelectionsTab caseData={signedCase} />} />
          <Route path="/change-orders/:id" element={<p>變更單草稿頁</p>} />
        </Routes>
      </MemoryRouter>,
    )
    await openReminders()
    const card = await screen.findByRole('region', { name: '選材價差' })
    expect(card).toHaveTextContent('業主選的有 2 項和報價有價差，合計加 NT$ 9,000')
    await openTile(/窗簾/)
    expect(screen.getByRole('link', { name: '變更單 #1：業主已同意' })).toHaveAttribute('href', '/change-orders/8')
    fireEvent.click(within(card).getByRole('button', { name: '做成變更單草稿' }))
    expect(await screen.findByText('變更單草稿頁')).toBeTruthy()
    expect(posts).toEqual([['/api/cases/7/selection-change-order', { selectionIds: [1, 2] }]])
  })
  it('keeps what the client took back beside the item, and lists it after the option is deleted', async () => {
    const tile: Selection = { id: 1, caseId: 7, location: '客浴', item: '壁磚', spec: '霧面灰', note: '', trade: '', photoIds: [], status: 'draft', confirmedAt: null, confirmedBy: '', createdAt: '' }
    const entry = { caseId: 7, note: '', clientComment: '', answeredAt: '2026-12-22T02:00:00Z', answeredBy: '陳小姐', takenBackAt: '2026-12-22T03:00:00Z' }
    const takeBacks = [
      { ...entry, id: 1, selectionId: 1, location: '客浴', item: '壁磚', answer: 'confirmed', spec: '亮面白', priceDelta: 500, clientComment: '縫隙深灰', takenBackBy: '陳先生', changeOrderId: 8, changeOrderNumber: 3 },
      { ...entry, id: 2, selectionId: null, location: '主臥', item: '地板', answer: 'rejected', spec: '胡桃木、梣木', priceDelta: null, takenBackBy: '陳小姐' },
    ]
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        return Promise.resolve(jsonResponse(url.endsWith('/selection-take-backs') ? takeBacks : url.endsWith('/selections') ? [tile] : []))
      }),
    )
    render(<SelectionsTab caseData={caseData} />, { wrapper: MemoryRouter })
    const pane = await openTile(/壁磚/)
    await waitFor(() => expect(screen.getAllByRole('list', { name: '業主收回過的回覆' })).toHaveLength(2))
    const beside = within(pane).getByRole('list', { name: '業主收回過的回覆' })
    const removed = screen.getAllByRole('list', { name: '業主收回過的回覆' }).find((list) => list !== beside)
    expect(beside).toHaveTextContent('確認「亮面白」（加 NT$ 500），陳先生 於')
    expect(beside).toHaveTextContent('收回，變更單 #3 草稿已拿掉這一行')
    expect(beside).toHaveTextContent('當時留言：縫隙深灰')
    expect(removed).toHaveTextContent('主臥・地板 陳小姐 於')
    expect(removed).toHaveTextContent('回覆都不喜歡（胡桃木、梣木）')
  })

  function stubPlanning(listed: Selection[] = []) {
    const writes: { url: string; body: Record<string, unknown> }[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input), 'http://localhost')
        if (init?.method === 'POST' || init?.method === 'PUT') {
          writes.push({ url: url.pathname, body: init.body ? JSON.parse(String(init.body)) : {} })
          return Promise.resolve(init.method === 'PUT' ? new Response(null, { status: 204 }) : jsonResponse({ token: 'tok' }, 201))
        }
        if (url.pathname.endsWith('/selection-decision')) {
          const lead = url.searchParams.get('leadDays')
          const by = { '0': '2099-01-02', '14': '2098-12-19' }[lead ?? ''] ?? ''
          return Promise.resolve(jsonResponse({ by, ruleDay: by, source: 'rule', trade: url.searchParams.get('trade'), crewStartsOn: '2099-01-05' }))
        }
        return Promise.resolve(jsonResponse(url.pathname.endsWith('/selections') ? listed : []))
      }),
    )
    return writes
  }

  async function openNewTile() {
    render(<SelectionsTab caseData={caseData} />, { wrapper: MemoryRouter })
    fireEvent.click(await screen.findByRole('button', { name: '新增選材' }))
    await withoutPicture()
    fireEvent.change(screen.getByLabelText('項目'), { target: { value: '地磚' } })
    fireEvent.change(screen.getByLabelText('品牌、型號或色號'), { target: { value: '霧面灰' } })
    return within(await screen.findByRole('group', { name: '交期快選' }))
  }

  it('asks how long an unknown material takes, then shows the day before saving it', async () => {
    const writes = stubPlanning()
    const picks = await openNewTile()
    expect(screen.getByText('泥作 1/5（一）進場，訂了多久會到？')).toBeInTheDocument()
    expect(screen.queryByText(/前決定$/)).toBeNull()
    fireEvent.click(picks.getByRole('button', { name: '現貨' }))
    expect(await screen.findByText('請業主 1/2（五）前決定')).toBeInTheDocument()
    fireEvent.click(picks.getByRole('button', { name: '2 週' }))
    expect(await screen.findByText('請業主 12/19（五）前決定')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '加入選材' }))
    await waitFor(() => expect(writes).toHaveLength(1))
    expect(writes[0].body).toMatchObject({ item: '地磚', trade: '泥作', leadDays: 14 })
    expect(writes[0].body).not.toHaveProperty('decideBy')
  })

  it('takes a chosen day instead, and sends nothing about it when skipped or emptied', async () => {
    const writes = stubPlanning()
    await openNewTile()
    fireEvent.click(screen.getByRole('button', { name: '選日期' }))
    const day = screen.getByLabelText('決定期限（選填）')
    expect((day as HTMLInputElement).value > new Date().toISOString().slice(0, 10)).toBe(true)
    fireEvent.change(day, { target: { value: '2099-01-03' } })
    fireEvent.click(screen.getByRole('button', { name: '加入選材' }))
    await waitFor(() => expect(writes[0]?.body).toMatchObject({ decideBy: '2099-01-03' }))

    fireEvent.click(await screen.findByRole('button', { name: '新增選材' }))
    await withoutPicture()
    fireEvent.change(screen.getByLabelText('項目'), { target: { value: '門檻' } })
    fireEvent.change(screen.getByLabelText('品牌、型號或色號'), { target: { value: '人造石' } })
    fireEvent.click(screen.getByRole('button', { name: '選日期' }))
    fireEvent.change(screen.getByLabelText('決定期限（選填）'), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: '加入選材' }))
    await waitFor(() => expect(writes).toHaveLength(2))
    expect(writes[1].body).not.toHaveProperty('decideBy')
    expect(writes[1].body).not.toHaveProperty('leadDays')
  })

  it('offers the lead time on a saved item too', async () => {
    const waiting: Selection = { ...confirmed, id: 5, item: '地磚', status: 'draft', confirmedAt: null, confirmedBy: '', decision: { by: '', source: 'rule', trade: '泥作', crewStartsOn: '2099-01-05' } }
    const writes = stubPlanning([waiting])
    render(<SelectionsTab caseData={caseData} />, { wrapper: MemoryRouter })
    await openTile(/地磚/)
    fireEvent.click(await screen.findByRole('button', { name: '訂期限：主臥・地磚' }))
    expect(within(screen.getByRole('group', { name: '交期快選' })).getAllByRole('button').map(({ textContent }) => textContent)).toEqual(['現貨', '1 週', '2 週', '4 週', '6 週', '8 週', '12 週'])
    fireEvent.click(screen.getByRole('button', { name: '8 週' }))
    await waitFor(() => expect(writes).toEqual([{ url: '/api/selections/5/decide-by', body: { decideBy: null, leadDays: 56 } }]))
  })

  it('says which items have no day before the link goes out, and sets them together in one tap', async () => {
    const draft = (id: number, item: string, by: string, source: 'rule' | 'cleared' = 'rule'): Selection => ({ ...confirmed, id, item, status: 'draft', confirmedAt: null, confirmedBy: '', decision: { by, source } })
    const writes = stubPlanning([draft(2, '地磚', ''), draft(3, '地磚', ''), draft(4, '門檻', ''), draft(5, '窗簾', '2099-01-01'), draft(6, '壁紙', '', 'cleared')])
    render(<SelectionsTab caseData={{ ...caseData, clientName: '' }} />, { wrapper: MemoryRouter })
    fireEvent.click(await screen.findByRole('button', { name: '請業主選' }))
    const hint = within(await screen.findByRole('group', { name: '還沒訂決定期限' }))
    expect(hint.getByText('主臥・地磚、主臥・門檻')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '傳到 LINE' })).toBeInTheDocument()
    const day = (hint.getByLabelText('這幾項的決定期限') as HTMLInputElement).value
    fireEvent.click(hint.getByRole('button', { name: '2 項都訂這天' }))
    await waitFor(() => expect(writes.slice(1)).toEqual([2, 4].map((id) => ({ url: `/api/selections/${id}/decide-by`, body: { decideBy: day } }))))
  })
})
