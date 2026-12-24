import { afterEach, describe, expect, it } from 'vitest'
import { currentLogin, recentsKey, rememberSignedIn } from './sessionHint.ts'

describe('signing out', () => {
  afterEach(() => localStorage.clear())

  it('removes the cases opened lately and keeps the unsent drafts', () => {
    rememberSignedIn(true)
    localStorage.setItem(recentsKey, '[]')
    localStorage.setItem('siteLogDraft:1', '{}')

    rememberSignedIn(false)

    expect(currentLogin()).toBeNull()
    expect(Object.keys(localStorage)).toEqual(['siteLogDraft:1'])
  })
})
