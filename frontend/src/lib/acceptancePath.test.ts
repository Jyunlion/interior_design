import { describe, expect, it } from 'vitest'
import type { HandoverItem, PunchItem } from '../api/types.ts'
import { acceptancePath, stepNow } from './acceptancePath.ts'

const defect = (status: PunchItem['status'], reported = false) => ({ status, fixReport: reported ? { by: '阿明' } : null }) as PunchItem
const key = (receivedAt: string | null) => ({ receivedAt }) as HandoverItem
const signedAt = '2026-12-20T02:00:00Z'
const nothing = { items: [], acceptedAt: null, waitingForClient: false, handover: null }

describe('the way from defects to handing over the keys', () => {
  it.each([
    ['nothing is recorded yet', {}, 'fix', ['', '', '']],
    ['a defect is open', { items: [defect('open'), defect('fixed')] }, 'fix', ['1 項待改善', '', '']],
    ['a crew says it is fixed', { items: [defect('open', true)] }, 'fix', ['1 項待複驗', '', '']],
    ['a defect is open while the client has the link', { items: [defect('open')], waitingForClient: true }, 'fix', ['1 項待改善', '等業主簽', '']],
    ['every defect is fixed', { items: [defect('fixed')] }, 'accept', ['都改善了', '', '']],
    ['the link went out without any defect', { waitingForClient: true }, 'accept', ['', '等業主簽', '']],
    ['the client accepted', { acceptedAt: signedAt, handover: { items: [key(null)], signedAt: null, sharedAt: null } }, 'handover', ['', '業主已簽', '1 項']],
    ['the client is ticking', { acceptedAt: signedAt, handover: { items: [key(signedAt), key(null)], signedAt: null, sharedAt: signedAt } }, 'handover', ['', '業主已簽', '已勾 1／2']],
    ['everything is signed', { acceptedAt: signedAt, handover: { items: [key(signedAt)], signedAt, sharedAt: signedAt } }, undefined, ['', '業主已簽', '業主已簽收']],
  ])('knows where the case is when %s', (_when, facts, now, states) => {
    const path = acceptancePath({ ...nothing, ...facts })
    expect(stepNow(path)).toBe(now)
    expect(path.map(({ state }) => state)).toEqual(states)
  })
})
