import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import SampleCaseStrip from './SampleCaseStrip.tsx'

const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))

function renderStrip(answerDelete: () => Promise<Response>, onShowTab = vi.fn()) {
  const asked: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      asked.push(`${init?.method ?? 'GET'} ${String(input)}`)
      return init?.method === 'DELETE' ? answerDelete() : json({ client: 'client-token', crew: 'crew-token' })
    }),
  )
  render(
    <MemoryRouter initialEntries={['/cases/7']}>
      <Routes>
        <Route path="/cases/7" element={<SampleCaseStrip shownTab="quotes" onShowTab={onShowTab} />} />
        <Route path="/" element={<p>首頁</p>} />
      </Routes>
    </MemoryRouter>,
  )
  return { asked, onShowTab }
}

function askToRemove() {
  fireEvent.click(screen.getByRole('button', { name: '更多：範例案件' }))
  fireEvent.click(screen.getByRole('menuitem', { name: '刪除範例' }))
}

describe('SampleCaseStrip', () => {
  afterEach(() => {
    localStorage.clear()
    vi.unstubAllGlobals()
  })

  it('walks through three tabs and the two pages other people see', async () => {
    const { onShowTab } = renderStrip(() => json({}))
    expect(await screen.findByRole('link', { name: '業主頁面' })).toHaveAttribute('href', expect.stringMatching(/\/s\/client-token$/))
    expect(screen.getByRole('link', { name: '師傅頁面' })).toHaveAttribute('href', expect.stringMatching(/\/s\/crew-token$/))
    expect(screen.getByRole('button', { name: '報價' })).toHaveAttribute('aria-current', 'true')
    fireEvent.click(screen.getByRole('button', { name: '提案' }))
    expect(onShowTab).toHaveBeenCalledWith('proposals')
  })

  it('shrinks to one line once a stop was opened, names the next one and remembers it', async () => {
    renderStrip(() => json({}))
    const strip = screen.getByRole('region', { name: '範例案件' })
    expect(strip).not.toHaveClass('sample-case--started')
    fireEvent.click(screen.getByRole('button', { name: '提案' }))
    expect(strip).toHaveClass('sample-case--started')
    expect(strip.querySelector('.sample-case__stop--next')).toHaveTextContent('報價')
    cleanup()
    renderStrip(() => json({}))
    expect(screen.getByRole('region', { name: '範例案件' })).toHaveClass('sample-case--started')
    expect(screen.queryByRole('button', { name: '刪除範例' })).toBeNull()
  })

  it('asks before removing the sample, then goes home', async () => {
    const { asked } = renderStrip(() => Promise.resolve(new Response(null, { status: 204 })))
    askToRemove()
    expect(asked).not.toContain('DELETE /api/sample-case')
    fireEvent.click(screen.getByRole('button', { name: '不刪除' }))
    askToRemove()
    fireEvent.click(screen.getByRole('button', { name: '確定刪除' }))
    expect(await screen.findByText('首頁')).toBeInTheDocument()
    expect(asked.filter((each) => each === 'DELETE /api/sample-case')).toHaveLength(1)
  })

  it('stays on the case and says why when it cannot be removed', async () => {
    renderStrip(() => json({ error: 'conflict', message: '伺服器忙碌中' }, 409))
    askToRemove()
    fireEvent.click(screen.getByRole('button', { name: '確定刪除' }))
    expect(await screen.findByText('伺服器忙碌中')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '確定刪除' })).toBeEnabled()
  })
})
