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
    expect(openRequestTab({ openDrawingQuestions: 1 })).toBe('documents')
    expect(openRequestTab({ openMeetingQuestions: 1 })).toBe('meetings')
    expect(askedDocumentTab('圖面的問題：平面圖')).toBe('documents')
    expect(askedDocumentTab('會議紀錄的問題：第一次會議')).toBe('meetings')
    expect(openRequestTab({ openAgreementQuestions: 1, openSelectionQuestions: 1 })).toBe('design-agreement')
    expect(openRequestTab({})).toBe('changes')
  })
})
