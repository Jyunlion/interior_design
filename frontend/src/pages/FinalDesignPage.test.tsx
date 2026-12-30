import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CaseClientTodo, FinalDesign } from '../api/types.ts'
import FinalDesignPage from './FinalDesignPage.tsx'

const caseData = { id: 1, name: '林宅', clientName: '林小姐', summary: {} }
const signed = { at: '2026-12-20T02:00:00Z', by: '林小姐' }

const waitingTodo = (kind: CaseClientTodo['kind'], targetId: number, title: string, change: Partial<CaseClientTodo> = {}): CaseClientTodo => ({ kind, targetId, title, overdue: false, token: `${kind}-token`, since: '2026-12-01T02:00:00Z', waitingDays: 20, ...change })

const cabinet = { space: '玄關', name: '鞋櫃', kind: '系統櫃', form: '高櫃', widthCm: 120, depthCm: 35, heightCm: null, toCeiling: true, door: '', board: '', hardware: '', interior: '', note: '' }
const undecidedCabinets = [cabinet, ...['衣櫃', '床頭櫃', '書櫃', '電視櫃', '餐櫃'].map((name) => ({ ...cabinet, name, widthCm: null }))]

function show(design: Partial<FinalDesign>, todos: CaseClientTodo[] = [], change: object = {}) {
  const posts: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input)
      if (init?.method === 'POST') {
        posts.push(path)
      }
      const body = path.endsWith('/final-design') ? { open: [], unsigned: [], settled: [], absent: [], ...design } : path.endsWith('/client-todos') ? todos : path.endsWith('/cabinets') ? { cabinets: undecidedCabinets } : path.endsWith('/progress-link') ? { token: 'tok' } : { ...caseData, ...change }
      return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    }),
  )
  render(
    <MemoryRouter initialEntries={['/cases/1/final?from=schedule']}>
      <Routes>
        <Route path="/cases/:caseId/final" element={<FinalDesignPage />} />
      </Routes>
    </MemoryRouter>,
  )
  return posts
}

afterEach(() => vi.unstubAllGlobals())

describe('FinalDesignPage', () => {
  const choosing = { designStage: { next: 'choices', steps: [] } }
  const quoteOnly = [{ kind: 'quote' as const, records: [{ id: 5, title: '報價單', version: 1, ...signed }] }]
  const primary = () => [...document.querySelectorAll('.button--primary')].map(({ textContent }) => textContent)

  it('puts the first table to do in front while the design stage is choosing, and names it only once', async () => {
    show({ settled: quoteOnly, absent: ['needs', 'selections', 'outlets', 'lights', 'cabinets', 'doors', 'aircons'] }, [], choosing)
    expect(await screen.findByRole('heading', { name: '插座、櫃體和選材還沒開始' })).toBeInTheDocument()
    expect(primary()).toEqual(['先定開關插座表 ›'])
    expect(screen.getByRole('link', { name: /開關插座表/ })).toHaveAttribute('href', '/cases/1/outlets?from=schedule&via=final')
    expect(screen.getByRole('region', { name: '還沒開始' })).toHaveTextContent('還沒開始需求清單燈具表櫃體表室內門表冷氣配置表')
  })

  it.each([
    ['a table is waiting for her', { open: [{ kind: 'outlets' as const, crew: null }], absent: ['cabinets' as const] }, choosing],
    ['the design stage has moved on', { absent: ['cabinets' as const] }, {}],
  ])('does not push another table when %s', async (_, design, change) => {
    show({ settled: quoteOnly, ...design }, [], change)
    expect(await screen.findByRole('link', { name: '櫃體表' })).toHaveClass('chip-link')
    expect(primary()).not.toContain('先定櫃體表 ›')
  })

  it('lists what the client must have that landed nowhere, without holding anything back', async () => {
    show({ settled: [{ kind: 'needs', records: [{ id: 0, title: '', ...signed }] }], needsLeft: [{ id: 4, space: '主臥', text: '衣服要掛得下', lost: true }], needsUnlinked: 2 })
    const section = within(await screen.findByRole('region', { name: /業主一定要的，還沒著落/ }))
    expect(section.getByRole('link', { name: /衣服要掛得下.*刪掉了/ })).toHaveAttribute('href', '/cases/1/needs?from=schedule&via=final&item=4')
    expect(section.getByText(/另有 2 項排進設計了/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '還有 1 項需求沒著落' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '做成說明書，列印或存 PDF' })).toBeInTheDocument()
  })

  it('does not call a planned must-have unsettled', async () => {
    show({ settled: [{ kind: 'needs', records: [{ id: 0, title: '', ...signed }] }], needsUnlinked: 2 })
    const section = within(await screen.findByRole('region', { name: '業主一定要的' }))
    expect(section.getByRole('link', { name: /2 項排進設計了，點開寫做在哪裡/ })).toHaveAttribute('href', '/cases/1/needs?from=schedule&via=final')
    expect(screen.queryByText(/還沒著落/)).toBeNull()
  })

  it('counts a replaced signed drawing and the surfaces that still move the price', async () => {
    show({
      open: [
        { kind: 'drawing', id: 4, names: ['平面圖 第 2 版'], edited: true, crew: null },
        { kind: 'surfaces', names: ['面材表'], undecided: 1, leftOpen: true, crew: null },
      ],
    })
    expect(await screen.findByRole('heading', { name: '還有 2 件沒定' })).toBeInTheDocument()
    expect(screen.getByText('業主簽的是舊版，這版還沒傳給業主簽')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '去選' })).toHaveAttribute('href', '/cases/1/surfaces?from=schedule&via=final')
  })

  it('leads every open item to its screen and folds kinds with several records', async () => {
    show({
      open: [{ kind: 'outlets', crew: { assignmentId: 3, trade: '水電', startsOn: '2099-12-26' } }],
      unsigned: [{ id: 4, title: '平面圖 第 2 版' }],
      settled: [{ kind: 'selections', records: [{ id: 8, title: '主浴 壁磚', detail: '米白', ...signed }, { id: 9, title: '主浴 地磚', detail: '灰', ...signed }] }],
      absent: ['change_orders', 'needs', 'sizes'],
    })
    const crew = await screen.findByRole('region', { name: /^水電 .*進場$/ })
    expect(within(crew).getByRole('link')).toHaveAttribute('href', '/cases/1/outlets?from=schedule&via=final')
    expect(within(crew).getByRole('button', { name: /^LINE 傳給業主/ })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: '沒請業主簽名的圖面' })).toHaveTextContent('平面圖 第 2 版')
    expect(screen.getByText('選材 2 項').closest('details')).not.toHaveAttribute('open')
    expect(screen.getByRole('link', { name: '需求清單' })).toHaveAttribute('href', '/cases/1/needs?from=schedule&via=final')
    expect(screen.getByRole('link', { name: /^做成說明書/ })).toHaveAttribute('href', '/cases/1/handbook')
    expect(screen.getByRole('link', { name: '問家電家具尺寸' })).toHaveAttribute('href', '/cases/1?tab=selections#item-sizes')
    expect(screen.getByRole('region', { name: '這案還沒有' })).toHaveTextContent(/變更單$/)
    expect(screen.getByRole('link', { name: '返回' })).toHaveAttribute('href', '/cases/1?tab=schedule')
  })

  it('splits what is open by who has to act and reminds the client of all of it in one message', async () => {
    const crew = { assignmentId: 3, trade: '水電', startsOn: '2099-12-26' }
    const posts = show(
      {
        open: [
          { kind: 'outlets', sent: true, crew },
          { kind: 'drawing', id: 4, names: ['平面圖 第 2 版'], sent: true, crew },
          { kind: 'quote', id: 5, names: ['報價單 第 1 版'], sent: true, crew },
          { kind: 'change_order', id: 6, names: ['#1 加插座'], crew },
        ],
      },
      [waitingTodo('outlets', 1, '開關插座的位置和數量'), waitingTodo('drawing', 4, '平面圖 第 2 版'), waitingTodo('quote', 5, '報價單 第 1 版', { overdue: true, dueOn: '2026-12-02' }), waitingTodo('meeting', 9, '2026-12-01 討論')],
    )
    const client = await screen.findByRole('region', { name: '等業主 2 件' })
    expect(within(client).getByRole('link', { name: /^平面圖 第 2 版/ })).toHaveTextContent('等了 20 天')
    expect(decodeURIComponent(within(client).getByRole('link', { name: 'LINE 提醒業主：開關插座表' }).getAttribute('href') ?? '')).toContain('/s/outlets-token')
    const designer = screen.getByRole('region', { name: '換你 2 件' })
    expect(designer).toHaveTextContent('報價單 第 1 版過期了，業主不能簽')
    expect(designer).toHaveTextContent('變更單 #1 加插座還沒傳給業主簽')
    fireEvent.click(screen.getByRole('button', { name: 'LINE 一次提醒 2 件' }))
    const line = await screen.findByRole('link', { name: '傳到 LINE' })
    const text = decodeURIComponent(line.getAttribute('href') ?? '')
    expect(text).toContain('1. 確認開關插座表\n2. 簽名確認圖面：平面圖 第 2 版')
    expect(text.match(/https?:/g)).toHaveLength(2)
    expect(text).toMatch(/\/s\/tok$/)
    fireEvent.click(line)
    await waitFor(() => expect(posts.filter((path) => path !== '/api/cases/1/progress-link')).toHaveLength(2))
    fireEvent.click(line)
    expect(posts).toHaveLength(3)
  })

  it('names what a table still leaves undecided', async () => {
    show({ open: [{ kind: 'cabinets', undecided: 5, leftOpen: true, crew: null }] })
    const undecided = await screen.findByRole('list', { name: '還沒定的' })
    expect(undecided).toHaveTextContent('玄關：衣櫃 尺寸')
    expect(undecided).not.toHaveTextContent('鞋櫃')
    expect(screen.getByText('其他 1 項').closest('details')).toHaveTextContent('玄關：餐櫃')
  })

  it('sends the client page behind the progress link', async () => {
    show({ settled: [{ kind: 'outlets', records: [{ id: 0, title: '', version: 1, ...signed }] }] })
    fireEvent.click(await screen.findByRole('button', { name: '把定案內容傳給業主' }))
    const line = await screen.findByRole('link', { name: '傳到 LINE' })
    expect(decodeURIComponent(line.getAttribute('href') ?? '')).toContain('開關插座表 第 1 版')
    expect(screen.getByRole('link', { name: '預覽業主畫面' }).getAttribute('href')).toMatch(/\/s\/tok\/final$/)
  })

  it('offers no client page while it would be empty', async () => {
    show({ settled: [{ kind: 'quote', records: [{ id: 5, title: '報價單', version: 1, ...signed }] }] })
    expect(await screen.findByRole('heading', { name: '都定案了' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '把定案內容傳給業主' })).toBeNull()
  })
})
