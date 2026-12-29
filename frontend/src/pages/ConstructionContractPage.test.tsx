import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ConstructionContract, ConstructionContractInput } from '../api/types.ts'
import { sampleContract } from '../test/contract.ts'
import ConstructionContractPage from './ConstructionContractPage.tsx'

type Call = { method: string; url: string; body?: ConstructionContractInput }

const calls: Call[] = []

function serve(contract: ConstructionContract, versions: ConstructionContract[] = []) {
  vi.stubGlobal('fetch', vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    calls.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined })
    if (method === 'DELETE') {
      return new Response(null, { status: 204 })
    }
    const answers: [boolean, unknown][] = [
      [url.endsWith('/send'), { ...contract, status: 'sent', sentAt: '2026-12-22T01:00:00Z', signableFrom: '2099-12-30', shareToken: 'tok' }],
      [url.endsWith('/withdraw'), { ...contract, status: 'draft', sentAt: null, shareToken: undefined }],
      [url.endsWith('/cases/1/construction-contracts'), versions],
      [url.includes('/construction-contracts/'), contract],
      [url.endsWith('/cases/1'), { id: 1, name: '林宅', clientName: '林小姐' }],
    ]
    return new Response(JSON.stringify(answers.find(([matches]) => matches)?.[1] ?? []), { status: 200 })
  }))
}

function renderPage() {
  render(
    <MemoryRouter initialEntries={['/construction-contracts/5']}>
      <Routes>
        <Route path="/construction-contracts/:contractId" element={<ConstructionContractPage />} />
        <Route path="/cases/:caseId" element={<p>案件頁</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

const updates = () => calls.filter((call) => call.method === 'PUT')
const sends = () => calls.filter((call) => call.url.endsWith('/send'))
const clause = (name: RegExp) => screen.getByText(name).closest('details')

describe('ConstructionContractPage', () => {
  beforeEach(() => {
    calls.length = 0
  })
  afterEach(() => vi.unstubAllGlobals())

  it('saves the changed numbers and wording before sending, then shows the link and when it can be signed', async () => {
    serve(sampleContract)
    renderPage()
    fireEvent.change(await screen.findByLabelText('每晚一天罰總價的千分之'), { target: { value: '2' } })
    expect(screen.getByText('業主晚付款也一樣算', { exact: false })).toHaveTextContent('每晚一天 NT$ 2,000，最多 NT$ 100,000')
    fireEvent.change(screen.getByLabelText('第 1 條內容'), { target: { value: '只做報價單上的項目。' } })
    fireEvent.click(screen.getByRole('button', { name: '傳給業主' }))
    expect(await screen.findByRole('region', { name: '業主連結' })).toBeInTheDocument()
    expect(updates()).toHaveLength(1)
    expect(updates()[0].body).toMatchObject({ delayBasisPoints: 20, clauses: [{ title: '工程範圍', body: '只做報價單上的項目。' }, { title: '付款' }] })
    expect(sends()).toHaveLength(1)
    expect(screen.getByText(/^業主 12\/30.+起可以簽名。$/)).toBeInTheDocument()
  })

  it('opens the clause that is not finished instead of sending', async () => {
    serve(sampleContract)
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: '加一條' }))
    const added = screen.getByLabelText('第 3 條標題').closest('details')!
    added.open = false
    fireEvent(added, new Event('toggle'))
    fireEvent.click(screen.getByRole('button', { name: '傳給業主' }))
    expect(added).toHaveAttribute('open')
    expect(screen.getByLabelText('第 3 條標題')).toHaveAccessibleDescription('第 3 條要有標題和內容，用不到就刪除')
    expect(sends()).toHaveLength(0)
  })

  it('takes a deleted clause back', async () => {
    serve(sampleContract)
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: '刪除第 1 條工程範圍' }))
    expect(clause(/第 1 條 付款/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '復原「工程範圍」' }))
    expect(clause(/第 1 條 工程範圍/)).toBeInTheDocument()
  })

  it('shows what is missing with the way to fill it, and what differs from the template', async () => {
    const facts = { ...sampleContract.facts, finishOn: '', studio: { ...sampleContract.facts.studio, taxId: '' }, installments: [] }
    serve({ ...sampleContract, reviewDays: 3, clientAddress: '', facts })
    renderPage()
    const missing = await screen.findByRole('list', { name: '還沒填' })
    expect(within(missing).getByText('要先填：付款分期')).toBeInTheDocument()
    expect(within(missing).getByRole('link', { name: '去填付款分期' })).toHaveAttribute('href', '/cases/1?tab=payments')
    expect(within(missing).getByRole('link', { name: '去填預計完工日' }).getAttribute('href')).toMatch(/^\/cases\/1\/edit\?return=.*#case-dates$/)
    expect(within(missing).getByRole('link', { name: '去填統一編號' })).toBeInTheDocument()
    fireEvent.click(within(missing).getByRole('button', { name: '去填業主通訊地址' }))
    expect(screen.getByLabelText('業主通訊地址')).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: '和施工地址相同' }))
    expect(screen.getByLabelText('業主通訊地址')).toHaveValue('台北市大安區和平東路一段 1 號')
    expect(screen.queryByRole('button', { name: '去填業主通訊地址' })).toBeNull()
    expect(screen.getByText('審閱期 3 天，範本至少 7 天')).toBeInTheDocument()
  })

  it('shows both signatures and the way to change it once signed', async () => {
    serve({ ...sampleContract, status: 'confirmed', confirmedBy: '林小姐', confirmedAt: '2026-12-30T02:00:00Z', sentAt: '2026-12-22T01:00:00Z', signableFrom: '2026-12-30' })
    renderPage()
    expect(await screen.findByRole('img', { name: '林小姐 的簽名' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '列印／存成 PDF' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '改成第 2 版' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /收回/ })).toBeNull()
  })

  it('does not offer the LINE link once the quote behind it changed', async () => {
    serve({ ...sampleContract, status: 'sent', shareToken: 'tok', quoteOutdated: true, sentAt: '2026-12-22T01:00:00Z', signableFrom: '2026-12-30' })
    renderPage()
    expect(await screen.findByText('業主簽了更新的報價，這一版不能簽了，請建立新版本。')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '改成第 2 版' })).toHaveClass('button--primary')
    expect(screen.queryByRole('link', { name: '傳到 LINE' })).toBeNull()
  })

  it('leaves for the case page after deleting the draft', async () => {
    serve(sampleContract)
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: '刪除這一版' }))
    fireEvent.click(screen.getByRole('button', { name: /確定刪除/ }))
    await waitFor(() => expect(screen.getByText('案件頁')).toBeInTheDocument())
  })
})
