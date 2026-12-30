import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case, CaseHandover as CaseHandoverData, CaseKey, HandoverItem } from '../../api/types.ts'
import { settleEffects } from '../../test/settle.ts'
import CaseHandover from './CaseHandover.tsx'

const caseData = { id: 3, name: '信義區 陳宅', clientName: '王太太' } as Case

function item(id: number, name: string, receivedAt: string | null = null): HandoverItem {
  return { id, caseId: 3, position: id, name, quantity: 1, note: '', photoId: null, receivedAt, createdAt: '2026-12-19T02:00:00Z' }
}

const empty: CaseHandoverData = { items: [], signedAt: null, signedBy: '', signed: false, token: '', sharedAt: null, openedAt: null, lastRemindedAt: null, remindCount: 0 }

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function stubApi(data: CaseHandoverData, keys: CaseKey[] = []) {
  const requests: { method: string; url: string; body: unknown }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      const url = String(input)
      requests.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : null })
      if (method === 'POST' && url.endsWith('/handover-items')) {
        return Promise.resolve(jsonResponse(item(9, '大門鑰匙'), 201))
      }
      if (url.endsWith('/handover-link')) {
        return Promise.resolve(jsonResponse({ token: 'tok123' }))
      }
      return Promise.resolve(jsonResponse(url.endsWith('/keys') ? keys : data))
    }),
  )
  return requests
}

function renderCard() {
  render(
    <MemoryRouter>
      <CaseHandover caseData={caseData} />
    </MemoryRouter>,
  )
}

const currentStep = (card: HTMLElement) => within(card).getByRole('list', { name: '點交三步驟' }).querySelector('[aria-current="step"]')?.textContent

describe('CaseHandover', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
  })

  it('adds a common item in one tap and links to the warranty card and care guides', async () => {
    const requests = stubApi(empty)
    renderCard()
    const card = await screen.findByRole('region', { name: '交屋點交' })
    expect(currentStep(card)).toBe('1列品項')
    expect(within(card).queryByText(/就不能再改/)).not.toBeInTheDocument()
    expect(within(card).getByRole('link', { name: '保固卡設定' })).toHaveAttribute('href', '/cases/3/edit#case-warranty')
    expect(within(card).getByRole('link', { name: '保養須知' })).toHaveAttribute('href', '/studio/care-guides')
    expect(within(card).queryByRole('button', { name: '點交連結給業主' })).not.toBeInTheDocument()
    fireEvent.click(within(card).getByRole('button', { name: '＋ 大門鑰匙' }))
    await vi.waitFor(() => expect(requests.some((r) => r.method === 'POST' && r.url === '/api/cases/3/handover-items')).toBe(true))
    expect(requests.find((r) => r.method === 'POST')?.body).toEqual({ name: '大門鑰匙', quantity: 1, note: '', photoId: null })
  })

  it('brings in the keys registered on site and says which are not back yet', async () => {
    const since = '2026-12-19T02:00:00Z'
    const keys: CaseKey[] = [{ id: 4, kind: 'door', note: '', quantity: 3, moves: [], holdings: [{ holder: { kind: 'me', name: '' }, quantity: 2, since, collect: false }, { holder: { kind: 'crew', name: '王師傅' }, quantity: 1, since, collect: true }] }]
    const requests = stubApi(empty, keys)
    renderCard()
    fireEvent.click(await screen.findByRole('button', { name: '＋ 大門鑰匙 ×3' }))
    expect(screen.queryByRole('button', { name: '＋ 大門鑰匙' })).not.toBeInTheDocument()
    expect(screen.getByText(/還沒收回：王師傅那裡 大門鑰匙 1 把/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '去收回 ›' })).toHaveAttribute('href', '/cases/3?tab=schedule#site-keys')
    await vi.waitFor(() => expect(requests.find((r) => r.method === 'POST')?.body).toEqual({ name: '大門鑰匙', quantity: 3, note: '', photoId: null }))
    cleanup()
    stubApi({ ...empty, items: [item(1, '大門鑰匙')] }, keys)
    renderCard()
    fireEvent.click(await screen.findByRole('button', { name: '先不收，照樣給業主簽收' }))
    expect(screen.getByRole('button', { name: '點交連結給業主' })).toBeInTheDocument()
    cleanup()
    stubApi({ ...empty, items: [item(1, '大門鑰匙')], signedAt: since, signedBy: '王小姐', signed: true }, keys)
    renderCard()
    await screen.findByText(/清單已鎖定/)
    await settleEffects()
    expect(screen.queryByText(/還沒收回/)).not.toBeInTheDocument()
  })

  it('scrolls to the link it just made, not to one that was already there', async () => {
    const revealed = vi.fn()
    Element.prototype.scrollIntoView = revealed
    stubApi({ ...empty, items: [item(1, '大門鑰匙')], token: 'old' })
    renderCard()
    await screen.findByText('點交連結')
    await settleEffects()
    expect(revealed).not.toHaveBeenCalled()
    cleanup()

    stubApi({ ...empty, items: [item(1, '大門鑰匙')] })
    renderCard()
    fireEvent.click(await screen.findByRole('button', { name: '點交連結給業主' }))
    await screen.findByText('點交連結')
    await vi.waitFor(() => expect(revealed).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ block: 'nearest' })))
  })

  it('creates the link once there are items and shows how many the client ticked', async () => {
    const requests = stubApi({ ...empty, items: [item(1, '大門鑰匙', '2026-12-19T02:00:00Z'), item(2, '遙控器')] })
    renderCard()
    const card = await screen.findByRole('region', { name: '交屋點交' })
    expect(within(card).queryByRole('button', { name: '＋ 大門鑰匙' })).not.toBeInTheDocument()
    expect(within(card).getByText('業主簽收後，清單就不能再改。')).toBeInTheDocument()
    fireEvent.click(within(card).getByRole('button', { name: '點交連結給業主' }))
    expect(await within(card).findByText('點交連結')).toBeInTheDocument()
    expect(within(card).getByText(/業主已勾 1／2 項・連結還沒傳給業主/)).toBeInTheDocument()
    expect(within(card).getAllByText('✓ 業主已收到')).toHaveLength(1)
    expect(card).not.toHaveTextContent('業主未勾')
    expect([...card.querySelectorAll('li .handover-picture')].map((picture) => picture.getAttribute('data-shape'))).toEqual(['key', 'remote'])
    expect(within(card).getByRole('link', { name: '傳到 LINE' }).getAttribute('href')).toContain(encodeURIComponent('・遙控器 ×1'))
    fireEvent.click(within(card).getByRole('link', { name: '傳到 LINE' }))
    await vi.waitFor(() => expect(requests.some((r) => r.url === '/api/share-links/tok123/sent')).toBe(true))
  })

  it.each([
    ['the client is ticking', [item(1, '大門鑰匙'), item(2, '遙控器', '2026-12-19T02:00:00Z')], '2業主勾選'],
    ['everything is ticked', [item(1, '大門鑰匙', '2026-12-19T02:00:00Z')], '3簽收'],
  ])('marks the step where %s', async (_, items, step) => {
    stubApi({ ...empty, items, token: 'tok', sharedAt: '2026-12-19T02:00:00Z' })
    renderCard()
    expect(currentStep(await screen.findByRole('region', { name: '交屋點交' }))).toBe(step)
  })

  it('locks the list after the client signs', async () => {
    stubApi({ ...empty, items: [item(1, '大門鑰匙', '2026-12-19T02:00:00Z')], token: 'tok', signedAt: '2026-12-19T02:00:00Z', signedBy: '王小姐', signed: true })
    renderCard()
    const card = await screen.findByRole('region', { name: '交屋點交' })
    expect(within(card).getByText(/王小姐 已於 .* 簽收 1 項，清單已鎖定/)).toBeInTheDocument()
    expect(currentStep(card)).toBeUndefined()
    expect(within(card).queryByRole('button', { name: '編輯' })).not.toBeInTheDocument()
    expect(within(card).queryByRole('button', { name: '加入點交清單' })).not.toBeInTheDocument()
  })
})
