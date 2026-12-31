import { describe, expect, it } from 'vitest'
import { archivedRepliesTask } from './archivedReplies.ts'

const reply = { caseId: 8, caseName: '王宅', since: '2026-12-10T04:00:00Z' }

describe('what a client does in an archived case', () => {
  it.each([
    [{ requests: 1, requestKind: 'settlement' }, '/cases/8/settlement'],
    [{ requests: 1, requestKind: 'quote' }, '/cases/8?tab=quotes'],
    [{ requests: 1 }, '/cases/8?tab=changes'],
    [{ repairs: 1 }, '/cases/8?tab=punch'],
  ])('leads to where %o is handled', (came, to) => {
    expect(archivedRepliesTask([{ ...reply, ...came }]).to).toBe(to)
  })
})
