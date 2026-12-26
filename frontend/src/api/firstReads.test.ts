import { afterEach, describe, expect, it, vi } from 'vitest'
import { rememberSignedIn } from '../lib/sessionHint.ts'
import { mayBeKeptHeader } from '../offline/names.ts'
import { firstReads, startFirstReads, takeStarted } from './firstReads.ts'

describe('firstReads', () => {
  it('names what the opened page shows first', () => {
    expect(firstReads('/', '')).toEqual(['/cases'])
    expect(firstReads('/', '?archived=true')).toEqual(['/cases?archived=true'])
    expect(firstReads('/quotes/40', '')).toEqual(['/quotes/40'])
    expect(firstReads('/quotes/40', '?case=7')).toEqual(['/quotes/40', '/cases/7'])
    expect(firstReads('/cases/7', '')).toEqual(['/cases/7'])
    expect(firstReads('/cases/7', '?tab=schedule')).toEqual(['/cases/7', '/cases/7/schedule'])
    expect(firstReads('/cases/7/', '?tab=selections')).toEqual(['/cases/7', '/cases/7/selections'])
  })

  it('asks for nothing on share links, other pages and odd addresses', () => {
    for (const [pathname, search] of [['/s/abc', ''], ['/login', ''], ['/cases/new', ''], ['/quotes/40/trial', ''], ['/cases/7/edit', '']]) {
      expect(firstReads(pathname, search)).toEqual([])
    }
    expect(firstReads('/quotes/40', '?case=../auth')).toEqual(['/quotes/40'])
    expect(firstReads('/cases/7', '?tab=toString')).toEqual(['/cases/7'])
  })
})

describe('startFirstReads', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('sends the same request the app would, and hands each answer over once', async () => {
    rememberSignedIn(true)
    const answer = new Response('[]')
    const fetcher = vi.fn().mockResolvedValue(answer)
    vi.stubGlobal('fetch', fetcher)
    startFirstReads({ pathname: '/', search: '' })
    expect(fetcher).toHaveBeenCalledExactlyOnceWith('/api/cases', { method: 'GET', credentials: 'same-origin', headers: { [mayBeKeptHeader]: '1' } })
    expect(await takeStarted('/cases')).toBe(answer)
    expect(takeStarted('/cases')).toBeUndefined()
  })

  it('stays quiet for someone who has not signed in on this device', () => {
    const fetcher = vi.fn()
    vi.stubGlobal('fetch', fetcher)
    startFirstReads({ pathname: '/quotes/40', search: '' })
    expect(fetcher).not.toHaveBeenCalled()
  })
})
