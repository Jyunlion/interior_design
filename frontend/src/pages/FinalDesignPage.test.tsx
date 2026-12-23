import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { FinalDesign } from '../api/types.ts'
import FinalDesignPage from './FinalDesignPage.tsx'

const caseData = { id: 1, name: '林宅', clientName: '林小姐', summary: {} }
const signed = { at: '2026-12-20T02:00:00Z', by: '林小姐' }

function show(design: Partial<FinalDesign>) {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      const path = String(input)
      const body = path.endsWith('/final-design') ? { open: [], unsigned: [], settled: [], absent: [], ...design } : path.endsWith('/progress-link') ? { token: 'tok' } : caseData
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
}

afterEach(() => vi.unstubAllGlobals())

describe('FinalDesignPage', () => {
  it('leads every open item to its screen and folds kinds with several records', async () => {
    show({
      open: [{ kind: 'outlets', crew: { assignmentId: 3, trade: '水電', startsOn: '2099-12-26' } }],
      unsigned: [{ id: 4, title: '平面圖 第 2 版', signedVersion: 1 }],
      settled: [{ kind: 'selections', records: [{ id: 8, title: '主浴 壁磚', detail: '米白', ...signed }, { id: 9, title: '主浴 地磚', detail: '灰', ...signed }] }],
      absent: ['change_orders', 'needs', 'sizes'],
    })
    const crew = await screen.findByRole('region', { name: /^水電 .*進場$/ })
    expect(within(crew).getByRole('link')).toHaveAttribute('href', '/cases/1/outlets?from=schedule&via=final')
    expect(within(crew).getByRole('button', { name: /^LINE 傳給業主/ })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: '沒請業主簽名的圖面' })).toHaveTextContent('平面圖 第 2 版（業主簽的是第 1 版）')
    expect(screen.getByText('選材 2 項').closest('details')).not.toHaveAttribute('open')
    expect(screen.getByRole('link', { name: '需求清單' })).toHaveAttribute('href', '/cases/1/needs?from=schedule&via=final')
    expect(screen.getByRole('link', { name: '問家電家具尺寸' })).toHaveAttribute('href', '/cases/1?tab=selections#item-sizes')
    expect(screen.getByRole('region', { name: '這案沒有' })).toHaveTextContent(/變更單$/)
    expect(screen.getByRole('link', { name: '返回' })).toHaveAttribute('href', '/cases/1?tab=schedule')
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
