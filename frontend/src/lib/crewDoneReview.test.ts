import { describe, expect, it } from 'vitest'
import { crewDoneConfirmedMessage, crewReviewState, crewReworkMessage, openPunchConfirmText, pastReworkRequest } from './crewDoneReview.ts'

const rework = { requestedAt: '2026-12-20T02:00:00Z', note: '補矽利康', photoIds: [], doneAt: null, doneBy: '', doneNote: '' }

describe('crewReviewState', () => {
  it('asks a crew that never reported done to fix something too', () => {
    const rework = { note: '出線盒歪了', photoIds: [], requestedAt: '2026-12-13T02:00:00Z', doneAt: null }
    expect(crewReviewState({ doneAt: null, rework } as unknown as Parameters<typeof crewReviewState>[0])).toBe('rework')
  })

  it('follows the done report, rework and confirmation', () => {
    expect(crewReviewState({ doneAt: null })).toBe('none')
    expect(crewReviewState({ doneAt: '2026-12-20T01:00:00Z' })).toBe('pending')
    expect(crewReviewState({ doneAt: '2026-12-20T01:00:00Z', rework })).toBe('rework')
    expect(crewReviewState({ doneAt: '2026-12-20T01:00:00Z', rework: { ...rework, doneAt: '2026-12-21T01:00:00Z' } })).toBe('pending')
    expect(crewReviewState({ doneAt: '2026-12-20T01:00:00Z', rework, doneConfirmedAt: '2026-12-21T01:00:00Z' })).toBe('confirmed')
  })
})

describe('pastReworkRequest', () => {
  it('keeps the rework request once the crew reported it done or the work is confirmed', () => {
    const done = { ...rework, doneAt: '2026-12-21T01:00:00Z' }
    expect(pastReworkRequest({ doneAt: '2026-12-20T01:00:00Z', rework })).toBeNull()
    expect(pastReworkRequest({ doneAt: '2026-12-20T01:00:00Z' })).toBeNull()
    expect(pastReworkRequest({ doneAt: '2026-12-20T01:00:00Z', rework: done })).toBe(done)
    expect(pastReworkRequest({ doneAt: '2026-12-20T01:00:00Z', rework, doneConfirmedAt: '2026-12-21T01:00:00Z' })).toBe(rework)
  })
})

describe('openPunchConfirmText', () => {
  it('asks again only when punch items are still open', () => {
    expect(openPunchConfirmText(undefined)).toBe('')
    expect(openPunchConfirmText(0)).toBe('')
    expect(openPunchConfirmText(2)).toBe('仍有 2 項缺失未改善，仍要確認完工？')
  })
})

describe('crew review LINE messages', () => {
  const crew = { crewName: '阿明', caseName: '林宅', trade: '水電' }

  it('greets the crew and confirms the work', () => {
    expect(crewDoneConfirmedMessage(crew, 'https://x/s/t')).toBe('阿明師傅您好，「林宅」水電我看過了，確認完工，辛苦了！\nhttps://x/s/t')
  })

  it('lists the rework note with the link', () => {
    expect(crewReworkMessage({ ...crew, crewName: '' }, '門檻收邊', 'https://x/s/t')).toBe(
      '師傅您好，「林宅」水電還有地方要麻煩補做：\n門檻收邊\n照片在連結裡，補好後請在連結按「補做完成回報」：https://x/s/t',
    )
  })
})
