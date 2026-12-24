import { describe, expect, it } from 'vitest'
import { finalPath, listBackPath, listFromFinal } from './listEntry.ts'

const back = (path: string) => listBackPath(new URL(path, 'https://a.test').searchParams, 7)

describe('list entry', () => {
  it('goes back to the overview it was opened from, which goes back to the same case view', () => {
    expect(back(listFromFinal('outlets', 7, 'documents'))).toBe('/cases/7/final?from=documents')
    expect(back(listFromFinal('cabinets', 7, 'design'))).toBe('/cases/7/final')
    expect(back(listFromFinal('needs', 7, 'proposals'))).toBe('/cases/7/final?from=proposals')
    expect(finalPath(7, 'schedule')).toBe('/cases/7/final?from=schedule')
  })

  it('goes back to the case when opened from elsewhere, ignoring unknown views', () => {
    expect(back('/cases/7/outlets?from=schedule')).toBe('/cases/7?tab=schedule')
    expect(back('/cases/7/outlets?from=//evil')).toBe('/cases/7?tab=design')
    expect(back('/cases/7/outlets')).toBe('/cases/7?tab=design')
  })
})
