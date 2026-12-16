import { describe, expect, it } from 'vitest'
import { isSharePath } from './sharePage.ts'

describe('isSharePath', () => {
  it('matches share links only', () => {
    expect(isSharePath('/s/abc123')).toBe(true)
    expect(isSharePath('/s')).toBe(false)
    expect(isSharePath('/search')).toBe(false)
    expect(isSharePath('/cases/1')).toBe(false)
  })
})
