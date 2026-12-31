import { describe, expect, it } from 'vitest'
import { askedDocument, clientRequestTitle, openQuestion, questionPath } from './clientRequestNames.ts'

describe('client request names', () => {
  it('names the item a selection question is about and opens the selections tab', () => {
    const title = clientRequestTitle({ location: '客廳・沙發', sourceKind: 'selections' })
    expect(title).toBe('選材的問題：客廳・沙發')
    expect(questionPath(3, askedDocument(title))).toBe('/cases/3?tab=selections')
    expect(questionPath(3, askedDocument('報價單的問題'))).toBe('/cases/3?tab=quotes')
    expect(askedDocument('客廳')).toBeUndefined()
  })

  it('opens the tab where the waiting question is answered', () => {
    expect(questionPath(3, openQuestion({ openSelectionQuestions: 1 }))).toBe('/cases/3?tab=selections')
    expect(questionPath(3, openQuestion({ openDrawingQuestions: 1 }))).toBe('/cases/3?tab=documents')
    expect(questionPath(3, openQuestion({ openMeetingQuestions: 1 }))).toBe('/cases/3?tab=meetings')
    expect(questionPath(3, askedDocument('圖面的問題：平面圖'))).toBe('/cases/3?tab=documents')
    expect(questionPath(3, askedDocument('會議紀錄的問題：第一次會議'))).toBe('/cases/3?tab=meetings')
    expect(questionPath(3, openQuestion({ openAgreementQuestions: 1, openSelectionQuestions: 1 }))).toBe('/cases/3?tab=design-agreement')
    expect(questionPath(3, openQuestion({ openSettlementQuestions: 1 }))).toBe('/cases/3/settlement')
    expect(questionPath(3, askedDocument('結算單的問題'))).toBe('/cases/3/settlement')
    expect(questionPath(3, openQuestion({}))).toBe('/cases/3?tab=changes')
  })
})
