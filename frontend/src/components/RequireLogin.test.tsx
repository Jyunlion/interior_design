import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { probablySignedIn, rememberSignedIn } from '../lib/sessionHint.ts'
import RequireLogin from './RequireLogin.tsx'

function authAnswer(authenticated: boolean) {
  let answer: (response: Response) => void = () => undefined
  vi.stubGlobal(
    'fetch',
    vi.fn(
      () =>
        new Promise<Response>((done) => {
          answer = done
        }),
    ),
  )
  return () => answer(new Response(JSON.stringify({ authenticated }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
}

function renderGuarded() {
  render(
    <MemoryRouter initialEntries={['/cases/1']}>
      <Routes>
        <Route path="/login" element={<p>登入頁</p>} />
        <Route element={<RequireLogin />}>
          <Route path="/cases/:caseId" element={<p>案件內容</p>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
}

describe('RequireLogin', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('waits for the session check on a phone that never signed in', async () => {
    const answer = authAnswer(true)
    renderGuarded()
    expect(screen.getByText('載入中…')).toBeInTheDocument()
    expect(screen.queryByText('案件內容')).not.toBeInTheDocument()
    answer()
    expect(await screen.findByText('案件內容')).toBeInTheDocument()
  })

  it('opens the page while the session check is still out when this phone was signed in, so its data loads at the same time', () => {
    rememberSignedIn(true)
    authAnswer(true)
    renderGuarded()
    expect(screen.getByText('案件內容')).toBeInTheDocument()
  })

  it('still sends an expired session to the login page and forgets the hint', async () => {
    rememberSignedIn(true)
    const answer = authAnswer(false)
    renderGuarded()
    answer()
    expect(await screen.findByText('登入頁')).toBeInTheDocument()
    expect(probablySignedIn()).toBe(false)
  })
})
