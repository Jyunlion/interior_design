import { describe, expect, it } from 'vitest'
import { finalPath, listBackPath, listFromFinal } from './listEntry.ts'
import { backToQuote } from './quoteLinks.ts'
import { fromSpace } from './spacePaths.ts'

const back = (path: string) => listBackPath(new URL(path, 'https://a.test').searchParams, 7)

describe('list entry', () => {
  it('goes back to the overview it was opened from, which goes back to the same case view', () => {
    expect(back(listFromFinal('outlets', 7, 'documents'))).toBe('/cases/7/final?from=documents')
    expect(back(listFromFinal('cabinets', 7, 'design'))).toBe('/cases/7/final')
    expect(back(listFromFinal('needs', 7, 'proposals'))).toBe('/cases/7/final?from=proposals')
    expect(finalPath(7, 'schedule')).toBe('/cases/7/final?from=schedule')
  })

  it('goes back to the space page it was opened from', () => {
    expect(back(fromSpace('/cases/7/outlets?item=3', '主臥 2'))).toBe(`/cases/7/spaces/${encodeURIComponent('主臥 2')}`)
    expect(fromSpace('/cases/7?tab=punch#punch-3', '主臥')).toBe(`/cases/7?tab=punch&space=${encodeURIComponent('主臥')}#punch-3`)
  })

  it('goes back to the quote that asked for the missing decision', () => {
    expect(back(backToQuote('/cases/7/aircons', 4))).toBe('/quotes/4?case=7')
    expect(back('/cases/7/aircons?quote=//evil')).toBe('/cases/7?tab=design')
  })

  it('goes back to the case when opened from elsewhere, ignoring unknown views', () => {
    expect(back('/cases/7/outlets?from=schedule')).toBe('/cases/7?tab=schedule')
    expect(back('/cases/7/outlets?from=//evil')).toBe('/cases/7?tab=design')
    expect(back('/cases/7/outlets')).toBe('/cases/7?tab=design')
  })
})
