import { describe, expect, it } from 'vitest'
import { draftText, dropQuickDraft, listQuickDrafts, loadQuickDraft, newQuickDraft, photoCount, saveQuickDraft, sendsByItself } from './quickDrafts.ts'
import { currentLogin, rememberSignedIn } from './sessionHint.ts'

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

describe('a record saved without a connection', () => {
  it('is sent by itself only for the sign-in it was saved under and until it is refused', () => {
    rememberSignedIn(true)
    const draft = { ...newQuickDraft('todo', target, '2026-12-24'), value: { title: '問磁磚' } }
    const pressed = { ...draft, pressed: { login: currentLogin() } }
    expect(sendsByItself(draft)).toBe(false)
    expect(sendsByItself(pressed)).toBe(true)
    expect(sendsByItself({ ...pressed, refused: '找不到資料' })).toBe(false)
    rememberSignedIn(false)
    expect(sendsByItself(pressed)).toBe(false)
    rememberSignedIn(true)
    expect(sendsByItself(pressed)).toBe(false)
  })

  it('reads drafts kept by an earlier version as not saved yet', () => {
    const { key, pressed, refused, ...earlier } = { ...newQuickDraft('todo', target, '2026-12-24'), value: { title: '問磁磚' } }
    localStorage.setItem(`quickDraft:${earlier.id}`, JSON.stringify(earlier))
    expect([key.length, pressed, refused]).toEqual([32, null, ''])
    expect(loadQuickDraft(earlier.id)).toMatchObject({ pressed: null, refused: '', key: expect.stringMatching(/^[0-9a-f]{32}$/) })
  })
})
