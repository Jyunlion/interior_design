import { afterEach, describe, expect, it } from 'vitest'
import { currentLogin, recentsKey, rememberSignedIn, shiftNoticePrefix } from './sessionHint.ts'

describe('signing out', () => {
  afterEach(() => localStorage.clear())

  it('removes who is left to tell about moved dates, with their links, and keeps the unsent drafts', () => {
    rememberSignedIn(true)
    localStorage.setItem(recentsKey, '[]')
    localStorage.setItem(`${shiftNoticePrefix}1`, '{"visits":[{"shareToken":"t"}]}')
    localStorage.setItem(`${shiftNoticePrefix}2`, '{}')
    localStorage.setItem('siteLogDraft:1', '{}')

    rememberSignedIn(false)

    expect(currentLogin()).toBeNull()
    expect(Object.keys(localStorage)).toEqual(['siteLogDraft:1'])
  })
})
