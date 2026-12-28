import { describe, expect, it } from 'vitest'
import { askedDocumentTab, clientRequestTitle, openRequestTab } from './clientRequestNames.ts'

describe('client request names', () => {
  it('names the item a selection question is about and opens the selections tab', () => {
    const title = clientRequestTitle({ location: '客廳・沙發', sourceKind: 'selections' })
    expect(title).toBe('選材的問題：客廳・沙發')
    expect(askedDocumentTab(title)).toBe('selections')
    expect(askedDocumentTab('報價單的問題')).toBe('quotes')
    expect(askedDocumentTab('客廳')).toBeUndefined()
  })

  it('opens the tab where the waiting question is answered', () => {
    expect(openRequestTab({ openSelectionQuestions: 1 })).toBe('selections')
    expect(openRequestTab({ openAgreementQuestions: 1, openSelectionQuestions: 1 })).toBe('design-agreement')
    expect(openRequestTab({})).toBe('changes')
  })
})
