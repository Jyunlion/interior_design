import { act, render, screen } from '@testing-library/react'
import { Suspense, useEffect, useState, type ReactNode } from 'react'
import { Link, MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { lazyPage } from '../lib/lazyPage.ts'
import { probablySignedIn, rememberSignedIn } from '../lib/sessionHint.ts'
import RequireLogin from './RequireLogin.tsx'
import { casePageApi } from '../api/casePage.ts'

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

function renderGuarded(onSignedIn?: () => void, page: ReactNode = <p>案件內容<Link to="/money">收支</Link></p>) {
  render(
    <MemoryRouter initialEntries={['/cases/1']}>
      <Routes>
        <Route path="/login" element={<p>登入頁</p>} />
        <Route element={<RequireLogin onSignedIn={onSignedIn} />}>
          <Route path="/cases/:caseId" element={page} />
          <Route path="/money" element={<p>帳務內容<Link to="/cases/1">回案件</Link></p>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
}

describe('RequireLogin', () => {
  afterEach(() => {
    vi.restoreAllMocks()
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

  it('stays open without a connection on a phone that was signed in, and checks the login once it is back', async () => {
    rememberSignedIn(true)
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))))
    renderGuarded()
    await act(async () => undefined)
    expect(screen.getByText('案件內容')).toBeInTheDocument()
    const answer = authAnswer(false)
    onLine.mockReturnValue(true)
    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    answer()
    expect(await screen.findByText('登入頁')).toBeInTheDocument()
  })

  it('asks for a connection on a page opened offline, and leaves an open page alone when the signal drops', async () => {
    rememberSignedIn(true)
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
    authAnswer(true)
    renderGuarded()
    act(() => screen.getByRole('link', { name: '收支' }).click())
    const go = (online: boolean) =>
      act(() => {
        onLine.mockReturnValue(online)
        window.dispatchEvent(new Event(online ? 'online' : 'offline'))
      })
    go(false)
    expect(screen.getByText('帳務內容')).toBeInTheDocument()
    act(() => screen.getByRole('link', { name: '回案件' }).click())
    act(() => screen.getByRole('link', { name: '收支' }).click())
    expect(await screen.findByText(/這裡要連線才看得到/)).toBeInTheDocument()
    expect(screen.queryByText('帳務內容')).not.toBeInTheDocument()
    go(true)
    expect(screen.getByText('帳務內容')).toBeInTheDocument()
  })

  it('still sends an expired session to the login page and forgets the hint', async () => {
    rememberSignedIn(true)
    const answer = authAnswer(false)
    renderGuarded()
    answer()
    expect(await screen.findByText('登入頁')).toBeInTheDocument()
    expect(probablySignedIn()).toBe(false)
  })

  it('preloads the other designer pages once the session is confirmed', async () => {
    vi.stubGlobal('requestIdleCallback', (task: () => void) => setTimeout(task, 0))
    vi.stubGlobal('cancelIdleCallback', (handle: number) => clearTimeout(handle))
    const signedIn = vi.fn()
    const answerIn = authAnswer(true)
    renderGuarded(signedIn)
    expect(signedIn).not.toHaveBeenCalled()
    answerIn()
    await vi.waitFor(() => expect(signedIn).toHaveBeenCalledTimes(1))
  })

  it('leaves the other pages until the open page has its own code and data', async () => {
    vi.stubGlobal('requestIdleCallback', (task: () => void) => setTimeout(task, 0))
    vi.stubGlobal('cancelIdleCallback', (handle: number) => clearTimeout(handle))
    rememberSignedIn(true)
    let giveCode = () => {}
    let giveData = () => {}
    vi.stubGlobal('fetch', (path: string) =>
      path === '/api/cases/1'
        ? new Promise<Response>((done) => {
            giveData = () => done(new Response('{"name":"林宅"}'))
          })
        : Promise.resolve(new Response('{"authenticated":true}')),
    )
    function CasePage() {
      const [name, setName] = useState('')
      useEffect(() => void casePageApi.getCase(1).then((found) => setName(found.name)), [])
      return <p>{name}</p>
    }
    const SlowPage = lazyPage(
      () =>
        new Promise<{ default: typeof CasePage }>((done) => {
          giveCode = () => done({ default: CasePage })
        }),
    )
    const signedIn = vi.fn()
    const longerThanAQuietMoment = () => act(() => new Promise((done) => setTimeout(done, 700)))
    renderGuarded(
      signedIn,
      <Suspense>
        <SlowPage />
      </Suspense>,
    )
    await longerThanAQuietMoment()
    expect(signedIn).not.toHaveBeenCalled()
    await act(async () => giveCode())
    await longerThanAQuietMoment()
    expect(signedIn).not.toHaveBeenCalled()
    giveData()
    expect(await screen.findByText('林宅')).toBeInTheDocument()
    await vi.waitFor(() => expect(signedIn).toHaveBeenCalledTimes(1))
  })

  it('does not preload designer pages for an expired session', async () => {
    vi.stubGlobal('requestIdleCallback', (task: () => void) => setTimeout(task, 0))
    vi.stubGlobal('cancelIdleCallback', (handle: number) => clearTimeout(handle))
    const signedIn = vi.fn()
    const answer = authAnswer(false)
    renderGuarded(signedIn)
    answer()
    expect(await screen.findByText('登入頁')).toBeInTheDocument()
    await new Promise((done) => setTimeout(done, 10))
    expect(signedIn).not.toHaveBeenCalled()
  })
})
