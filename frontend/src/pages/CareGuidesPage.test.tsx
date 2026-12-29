import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CareGuide, CareGuideTemplate } from '../api/types.ts'
import UnsavedEdits from '../components/UnsavedEdits.tsx'
import CareGuidesPage from './CareGuidesPage.tsx'

const builtIn: CareGuide[] = [
  { trade: '水電', tips: ['不要串接延長線', '跳電先拔電器'] },
  { trade: '油漆', tips: ['一個月內勿用力擦拭'] },
]

const marked = (guides: CareGuide[]): CareGuideTemplate[] => guides.map((guide) => ({ ...guide, example: JSON.stringify(builtIn).includes(JSON.stringify(guide)) }))

let sent: { method: string; guides?: CareGuide[] }[]
let refuse: boolean

function answer(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

async function openPage() {
  render(
    <MemoryRouter>
      <UnsavedEdits page>
        <CareGuidesPage />
      </UnsavedEdits>
    </MemoryRouter>,
  )
  return screen.findByRole('list', { name: '保養與使用須知' })
}

const header = (trade: string) => screen.getByRole('button', { name: new RegExp(`^${trade}.* \\d+ 點`) })
const tap = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
const write = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value, selectionStart: value.length } })
const lines = () => screen.queryAllByRole('textbox', { name: /^第 \d+ 點$/ }).map((field) => (field as HTMLTextAreaElement).value)
const lastSent = () => sent.filter(({ method }) => method === 'PUT').at(-1)?.guides

describe('trade templates on the care guide page', () => {
  beforeEach(() => {
    sent = []
    refuse = false
    let stored = builtIn
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        const guides = init?.body ? (JSON.parse(String(init.body)) as { guides: CareGuide[] }).guides : undefined
        if (method !== 'GET') {
          sent.push({ method, guides })
        }
        if (refuse) {
          return answer({ error: 'invalid', message: '存不進去' }, 400)
        }
        stored = method === 'DELETE' ? builtIn : (guides ?? stored)
        return answer(marked(stored))
      }),
    )
  })
  afterEach(() => vi.unstubAllGlobals())

  it('lists every trade closed, with its count and first line, and says once that all are still examples', async () => {
    const list = await openPage()
    expect(within(list).getAllByRole('button').map((row) => row.textContent)).toEqual(['水電  2 點不要串接延長線', '油漆  1 點一個月內勿用力擦拭'])
    expect(screen.getByText(/^都是內建範例/)).toBeVisible()
    expect(lines()).toEqual([])
  })

  it('saves only the trade that was opened and drops its example mark', async () => {
    await openPage()
    fireEvent.click(header('水電'))
    expect(lines()).toEqual(['不要串接延長線', '跳電先拔電器'])
    write('第 1 點', '電器不要共用延長線')
    tap('儲存')
    expect(await screen.findByText(/已儲存，已驗收案件/)).toBeInTheDocument()
    expect(lastSent()).toEqual([{ trade: '水電', tips: ['電器不要共用延長線', '跳電先拔電器'] }, builtIn[1]])
    expect(header('水電')).toHaveTextContent('水電 2 點電器不要共用延長線')
    expect(header('水電')).toHaveFocus()
    expect(header('油漆')).toHaveTextContent('範例')
    expect(screen.queryByText(/^都是內建範例/)).toBeNull()
  })

  it('splits pasted lines, removes with undo and reorders', async () => {
    await openPage()
    fireEvent.click(header('油漆'))
    write('第 1 點', '勿用力擦拭\n髒污用濕布輕擦\n\n掛勾用無痕的')
    expect(lines()).toEqual(['勿用力擦拭', '髒污用濕布輕擦', '掛勾用無痕的'])
    expect(screen.getByLabelText('第 3 點')).toHaveFocus()

    tap('刪除第 2 點：髒污用濕布輕擦')
    expect(lines()).toEqual(['勿用力擦拭', '掛勾用無痕的'])
    tap('復原「髒污用濕布輕擦」')
    expect(lines()).toEqual(['勿用力擦拭', '髒污用濕布輕擦', '掛勾用無痕的'])

    tap('調整順序')
    tap('上移：掛勾用無痕的')
    expect(screen.getByRole('button', { name: '上移：掛勾用無痕的' })).toHaveFocus()
    tap('上移：掛勾用無痕的')
    expect(screen.getByRole('button', { name: '下移：掛勾用無痕的' })).toHaveFocus()
    tap('排好了')
    tap('＋ 加一點')
    expect(screen.getByLabelText('第 4 點')).toHaveFocus()
    tap('儲存')
    await waitFor(() => expect(lastSent()?.[1]).toEqual({ trade: '油漆', tips: ['掛勾用無痕的', '勿用力擦拭', '髒污用濕布輕擦'] }))
  })

  it('saves a changed trade when another is opened, one open at a time, and can put it back', async () => {
    await openPage()
    fireEvent.click(header('水電'))
    write('第 1 點', '換過的內容')
    fireEvent.click(header('油漆'))
    expect(await screen.findByText('✓ 已儲存「水電」')).toBeInTheDocument()
    expect(lines()).toEqual(['一個月內勿用力擦拭'])
    tap('復原「水電」')
    expect(await screen.findByText('「水電」已改回原來的內容')).toBeInTheDocument()
    expect(lastSent()).toEqual(builtIn)
    expect(screen.getByText(/^都是內建範例/)).toBeVisible()
  })

  it('keeps a trade that cannot be saved open, with its text', async () => {
    await openPage()
    fireEvent.click(header('水電'))
    write('第 1 點', '字'.repeat(83))
    expect(screen.getByText('多了 3 字')).toBeInTheDocument()
    fireEvent.click(header('油漆'))
    expect(await screen.findByText('還沒存')).toBeInTheDocument()
    expect(screen.getByText('每一點最多 80 字，標紅的請寫短一點')).toBeInTheDocument()
    expect(sent).toEqual([])
  })

  it('adds a trade, refuses one that exists, and leaves the text when the server refuses', async () => {
    await openPage()
    tap('＋ 新增工種')
    expect(screen.getByLabelText('工種')).toHaveFocus()
    write('工種', '油漆')
    tap('儲存')
    expect(await screen.findByText('「油漆」已經有了，請加在那一列')).toBeInTheDocument()
    write('工種', '冷氣')
    tap('儲存')
    expect(await screen.findByText('至少寫一點；不用提醒請刪除這個工種')).toBeInTheDocument()
    write('第 1 點', '濾網每月清洗')
    refuse = true
    tap('儲存')
    expect(await screen.findByText('存不進去')).toBeInTheDocument()
    expect(lines()).toEqual(['濾網每月清洗'])
    refuse = false
    tap('儲存')
    await waitFor(() => expect(header('冷氣')).toHaveTextContent('冷氣 1 點濾網每月清洗'))
    expect(lastSent()).toEqual([...builtIn, { trade: '冷氣', tips: ['濾網每月清洗'] }])
  })

  it('asks before deleting a trade and before putting every example back', async () => {
    await openPage()
    fireEvent.click(header('油漆'))
    tap('刪除這個工種：油漆')
    expect(screen.getByText('業主的進度連結不會再列出「油漆」的須知，已驗收的案件也一樣。')).toBeInTheDocument()
    expect(sent).toEqual([])
    await act(async () => tap('確定刪除'))
    await waitFor(() => expect(screen.queryByText('油漆')).toBeNull())
    expect(lastSent()).toEqual([builtIn[0]])

    tap('全部換回範例')
    expect(sent.some(({ method }) => method === 'DELETE')).toBe(false)
    tap('確定全部換回')
    expect(await screen.findByText('✓ 已全部換回範例。')).toBeInTheDocument()
    expect(header('油漆')).toBeInTheDocument()
  })
})
