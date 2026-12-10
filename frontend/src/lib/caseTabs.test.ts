import { describe, expect, it } from 'vitest'
import { caseTabParam, caseTabs, resolveCaseTab } from './caseTabs.ts'

describe('resolveCaseTab', () => {
  it('keeps old schedule and logs links on the site tab', () => {
    expect(resolveCaseTab('schedule')).toEqual({ tab: 'site', siteView: 'schedule' })
    expect(resolveCaseTab('logs')).toEqual({ tab: 'site', siteView: 'logs' })
    expect(resolveCaseTab('selections')).toEqual({ tab: 'site', siteView: 'selections' })
  })

  it('opens site logs by default', () => {
    expect(resolveCaseTab('site')).toEqual({ tab: 'site', siteView: 'logs' })
    expect(caseTabParam('site')).toBe('logs')
  })

  it('falls back to quotes for unknown or missing tabs', () => {
    expect(resolveCaseTab(null).tab).toBe('quotes')
    expect(resolveCaseTab('nope').tab).toBe('quotes')
    expect(resolveCaseTab('payments').tab).toBe('payments')
  })

  it('stays within five tabs', () => {
    expect(caseTabs.length).toBeLessThanOrEqual(5)
  })
})
