import { describe, expect, it } from 'vitest'
import { draftText, dropQuickDraft, listQuickDrafts, newQuickDraft, photoCount, saveQuickDraft } from './quickDrafts.ts'

const target = { id: 7, name: '大安陳宅' }

describe('quick records that are not saved yet', () => {
  it('stay on the phone, newest first, until they are dropped', async () => {
    const todo = { ...newQuickDraft('todo', target, '2026-12-24'), value: { title: '問磁磚', dueOn: '', forClient: false } }
    const log = { ...newQuickDraft('log', target, '2026-12-24'), value: { summary: '', concealedWork: false, photoIds: [4] }, photosWaiting: 2 }
    expect(todo.id).not.toBe(log.id)
    saveQuickDraft(todo, new Date('2026-12-24T01:00:00Z'))
    saveQuickDraft(log, new Date('2026-12-24T02:00:00Z'))
    expect(listQuickDrafts().map((draft) => [draft.kind, draftText(draft), photoCount(draft)])).toEqual([
      ['log', '', 3],
      ['todo', '問磁磚', 0],
    ])
    await dropQuickDraft(log.id)
    expect(listQuickDrafts()).toHaveLength(1)
  })

  it('are not kept while empty, and disappear when emptied again', () => {
    const expense = { ...newQuickDraft('expense', target, '2026-12-24'), value: { amount: '300', invoiceNo: '', input: { payee: '', trade: '', note: '', photoIds: [], spentOn: '2026-12-24' } } }
    saveQuickDraft(expense)
    expect(listQuickDrafts()).toHaveLength(1)
    saveQuickDraft({ ...expense, value: { ...expense.value, amount: ' ' } })
    expect(listQuickDrafts()).toHaveLength(0)
  })

  it('ignores broken entries', () => {
    localStorage.setItem('quickDraft:1', '{"id":"1","kind":"nothing"}')
    expect(listQuickDrafts()).toEqual([])
  })
})
