import { describe, expect, it } from 'vitest'
import type { CrewFixWait } from '../api/types.ts'
import { crewFixDue, crewFixesReported, crewFixesText, crewFixSiteDay, nextCrewText } from './crewFixes.ts'

const today = '2026-12-26'
const yesterday = '2026-12-25'
const tomorrow = '2026-12-27'

const wait = (extra: Partial<CrewFixWait> = {}): CrewFixWait => ({ issueId: 4, assignmentId: 9, trade: '水電', crewName: '老陳', forTrade: '木作', state: 'waiting', sentOn: yesterday, ...extra })

const summary = (...crewFixes: CrewFixWait[]) => ({ crewFixes }) as unknown as Parameters<typeof crewFixDue>[0]

describe('等師傅回來改', () => {
  it.each([
    [{ state: 'unsent' }, '請水電 老陳回來改，還沒傳給師傅'],
    [{ state: 'reported' }, '水電 老陳說改好了，等你看過'],
    [{}, '等水電 老陳回來改'],
    [{ crewName: undefined }, '等水電師傅回來改'],
    [{ neededOn: '2026-12-28' }, '等水電 老陳回來改'],
    [{ neededOn: tomorrow }, '水電 老陳還沒改好，木作明天進場'],
    [{ neededOn: yesterday }, '水電 老陳還沒改好，木作在場等'],
    [{ neededOn: today, sentOn: today }, '等水電 老陳回來改，木作在場等'],
  ] as [Partial<CrewFixWait>, string][])('%o 說 %s', (extra, text) => {
    expect(crewFixesText([wait(extra)], today)).toBe(text)
  })

  it('好幾件時先說會卡住下一位師傅的', () => {
    expect(crewFixesText([wait(), wait({ state: 'reported' }), wait({ trade: '泥作', crewName: '阿土', neededOn: tomorrow })], today)).toBe('泥作 阿土還沒改好，木作明天進場（共 3 件）')
  })

  it('還沒傳、等你看的今天要處理；等師傅的到下一位要用的前一天才急', () => {
    expect(crewFixDue(summary(wait()), today)).toBeUndefined()
    expect(crewFixDue(summary(wait({ state: 'unsent' })), today)).toBe(today)
    expect(crewFixDue(summary(wait({ state: 'reported' })), today)).toBe(today)
    expect(crewFixSiteDay(summary(wait()), today)).toBeUndefined()
    expect(crewFixSiteDay(summary(wait({ neededOn: today, sentOn: today })), today)).toBeUndefined()
    expect(crewFixSiteDay(summary(wait({ neededOn: tomorrow }), wait({ neededOn: yesterday })), today)).toBe(today)
    expect(crewFixesReported(summary(wait(), wait({ state: 'reported' })))).toBe(1)
  })

  it('下一位師傅還早就不提', () => {
    expect(nextCrewText({ forTrade: '木作', neededOn: '2026-12-28' }, today)).toBe('')
  })
})
