import { describe, expect, it } from 'vitest'
import { waitedDays, waitedText } from './waitingSince.ts'

describe('waiting since', () => {
  it('counts days only for a kind of task with a date', () => {
    const summary = { waitingSince: { clientReplies: '2026-12-05' } }
    expect(waitedDays(summary, 'clientReplies', '2026-12-22')).toBe(17)
    expect(waitedDays(summary, 'crewIssues', '2026-12-22')).toBeUndefined()
    expect(waitedDays({}, 'clientReplies', '2026-12-22')).toBeUndefined()
    expect(waitedDays(summary, undefined, '2026-12-22')).toBeUndefined()
  })

  it('stays quiet on the first day', () => {
    expect(waitedText(17, true)).toBe('最久等了 17 天')
    expect(waitedText(3, false)).toBe('等了 3 天')
    expect(waitedText(0, true)).toBe('')
    expect(waitedText(undefined, false)).toBe('')
  })
})
