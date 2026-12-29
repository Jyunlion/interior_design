import { describe, expect, it } from 'vitest'
import { caseTabParam, caseTabs, type CaseTabState, resolveCaseTab } from './caseTabs.ts'

const landingViews: CaseTabState = { tab: 'quotes', designView: 'design', quoteView: 'quotes', moneyView: 'payments', siteView: 'logs' }

const everyLink: [string, Partial<CaseTabState>][] = [
  ['design', { tab: 'design' }],
  ['meetings', { tab: 'design', designView: 'meetings' }],
  ['design-agreement', { tab: 'design', designView: 'design-agreement' }],
  ['design-steps', { tab: 'design', designView: 'design-steps' }],
  ['proposals', { tab: 'design', designView: 'proposals' }],
  ['documents', { tab: 'design', designView: 'documents' }],
  ['selections', { tab: 'design', designView: 'selections' }],
  ['quotes', { tab: 'quotes' }],
  ['changes', { tab: 'quotes', quoteView: 'changes' }],
  ['payments', { tab: 'payments' }],
  ['expenses', { tab: 'payments', moneyView: 'expenses' }],
  ['deposits', { tab: 'payments', moneyView: 'deposits' }],
  ['site', { tab: 'site' }],
  ['logs', { tab: 'site' }],
  ['schedule', { tab: 'site', siteView: 'schedule' }],
  ['punch', { tab: 'punch' }],
]

describe('resolveCaseTab', () => {
  it('keeps the visits next to the design until the quote is signed, then next to the crews', () => {
    expect(resolveCaseTab('visits', 'design')).toMatchObject({ tab: 'design', designView: 'meetings' })
    expect(resolveCaseTab('visits')).toMatchObject({ tab: 'site', siteView: 'schedule' })
  })

  it.each(everyLink)('keeps ?tab=%s on the screen that shows it', (param, shown) => {
    expect(resolveCaseTab(param)).toEqual({ ...landingViews, ...shown })
    expect(resolveCaseTab(param, 'design')).toEqual({ ...landingViews, ...shown })
  })

  it('lands an unknown or missing tab where the stage of the case says', () => {
    expect(resolveCaseTab(null)).toEqual(landingViews)
    expect(resolveCaseTab('nope', 'design')).toEqual({ ...landingViews, tab: 'design' })
  })
})

describe('caseTabParam', () => {
  it('opens every tab on its own first screen', () => {
    expect(caseTabs.map(({ key }) => caseTabParam(key))).toEqual(['design', 'quotes', 'payments', 'logs', 'punch'])
    expect(caseTabs.map(({ key }) => resolveCaseTab(caseTabParam(key)).tab)).toEqual(caseTabs.map(({ key }) => key))
  })

  it('opens change orders once the quote is signed', () => {
    expect(caseTabParam('quotes', true)).toBe('changes')
    expect(caseTabParam('design', true)).toBe('design')
  })
})

it('stays within five tabs', () => {
  expect(caseTabs.length).toBeLessThanOrEqual(5)
})
