import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import CaseFormPage from './CaseFormPage.tsx'

describe('CaseFormPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('saves site rules with a new case', async () => {
    const bodies: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        bodies.push(JSON.parse(String(init?.body)))
        return Promise.resolve(new Response(JSON.stringify({ id: 7 }), { status: 201, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    render(
      <MemoryRouter initialEntries={['/cases/new']}>
        <Routes>
          <Route path="/cases/new" element={<CaseFormPage />} />
          <Route path="/cases/:caseId" element={<p>案件頁</p>} />
        </Routes>
      </MemoryRouter>,
    )

    fireEvent.change(screen.getByLabelText('案件名稱'), { target: { value: '林宅' } })
    const rules = screen.getByLabelText(/^工地須知/)
    expect(rules).toHaveAttribute('maxlength', '1000')
    fireEvent.change(rules, { target: { value: '管理室 02-2700-1234\n大門密碼 1234#' } })
    fireEvent.click(screen.getByRole('button', { name: '建立案件' }))

    expect(await screen.findByText('案件頁')).toBeInTheDocument()
    expect(bodies[0]).toMatchObject({ name: '林宅', siteRules: '管理室 02-2700-1234\n大門密碼 1234#' })
  })
})
