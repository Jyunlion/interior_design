import { render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { rememberSignedIn } from '../lib/sessionHint.ts'
import { stubScreenWidth } from '../test/wideScreen.ts'
import AppNav from './AppNav.tsx'
import QuickCaptureButton from './quick/QuickCaptureButton.tsx'
import RequireLogin from './RequireLogin.tsx'

function openAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route element={<RequireLogin />}>
          <Route
            path="/"
            element={
              <main>
                <AppNav />
              </main>
            }
          />
          <Route
            path="/cases/:caseId"
            element={
              <main>
                <QuickCaptureButton pageCase={{ id: 7, name: '大安陳宅' }} />
              </main>
            }
          />
          <Route path="*" element={<main />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
}

const nav = () => screen.findByRole('navigation', { name: '主要導覽' })
const labels = (element: HTMLElement) => within(element).getAllByRole('link').map((link) => link.textContent)

async function currentPlace(path: string) {
  openAt(path)
  const links = await within(await nav()).findAllByRole('link')
  return links.filter((link) => link.hasAttribute('aria-current')).map((link) => `${link.textContent} ${link.getAttribute('aria-current')}`)
}

describe('SideNav', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ authenticated: true }), { status: 200, headers: { 'Content-Type': 'application/json' } })))
    rememberSignedIn(true)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('keeps the phone destinations in the same order and adds the places other pages lead to', async () => {
    stubScreenWidth(1280)
    openAt('/')
    await within(await nav()).findByRole('link', { name: '收支' })

    expect(labels(await nav())).toEqual(['案件', '收支', '素材庫', '搜尋', '工班行程', '洽談中的客人', '師傅通訊錄', '工作室資料'])
    expect(screen.getAllByRole('navigation', { name: '主要導覽' })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: '快速新增' })).toHaveLength(1)
  })

  it('goes back to the bottom navigation when the screen gets narrow', async () => {
    const resize = stubScreenWidth(1280)
    openAt('/')
    await within(await nav()).findByRole('link', { name: '工班行程' })
    resize(820)

    expect(labels(await nav())).toEqual(['案件', '收支', '素材庫', '搜尋'])
    expect(screen.getAllByRole('button', { name: '快速新增' })).toHaveLength(1)
  })

  it('leaves one quick add button on a case page', async () => {
    stubScreenWidth(1280)
    openAt('/cases/7')

    expect(await within(await nav()).findByRole('button', { name: '快速新增' })).toBeVisible()
    expect(screen.getAllByRole('button', { name: '快速新增' })).toHaveLength(1)
  })

  it.each([
    ['/', '案件 page'],
    ['/cases/7', '案件 true'],
    ['/quotes/3', '案件 true'],
    ['/money/report', '收支 true'],
    ['/catalog/portfolio', '素材庫 true'],
    ['/crews', '師傅通訊錄 page'],
    ['/studio/care-guides', '工作室資料 true'],
  ])('marks where %s belongs', async (path, expected) => {
    stubScreenWidth(1280)

    expect(await currentPlace(path)).toEqual([expected])
  })
})
