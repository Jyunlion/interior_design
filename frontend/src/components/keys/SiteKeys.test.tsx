import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case, CaseCrewAssignment, CaseKey, CrewContact, KeyHolder } from '../../api/types.ts'
import { addDays } from '../../lib/dateText.ts'
import { todayInTaipei } from '../../lib/format.ts'
import SiteKeys from './SiteKeys.tsx'

const caseData = { id: 7, name: '陳宅', archivedAt: null, acceptedAt: null, summary: {} } as unknown as Case
const today = todayInTaipei()
const visits = [
  { id: 1, trade: '水電', crewName: '王師傅', startsOn: today, endsOn: today, doneAt: `${today}T01:00:00Z` },
  { id: 2, trade: '木作', crewName: '李師傅', startsOn: addDays(today, 1), endsOn: addDays(today, 2), doneAt: null },
] as CaseCrewAssignment[]
const contacts = [{ id: 5, name: '阿昌', trades: ['油漆'] }] as CrewContact[]
const wang: KeyHolder = { kind: 'crew', name: '王師傅' }
const me: KeyHolder = { kind: 'me', name: '' }
const since = `${today}T01:00:00Z`

function doorKey(holdings: [KeyHolder, number, boolean?][], moves: CaseKey['moves'] = [{ id: 1, quantity: 2, from: { kind: '', name: '' }, to: wang, movedAt: since }]): CaseKey {
  return { id: 3, kind: 'door', note: '', quantity: 2, holdings: holdings.map(([holder, quantity, collect = false]) => ({ holder, quantity, since, collect })), moves }
}

function stubKeys(...answers: CaseKey[][]) {
  const calls: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      calls.push([init?.method ?? 'GET', String(input), init?.body].filter(Boolean).join(' '))
      return Promise.resolve(new Response(JSON.stringify(answers[Math.min(calls.length, answers.length) - 1]), { headers: { 'Content-Type': 'application/json' } }))
    }),
  )
  return calls
}

function show(data = caseData, onChanged = vi.fn()) {
  render(<SiteKeys caseData={data} visits={visits} contacts={contacts} onChanged={onChanged} />, { wrapper: MemoryRouter })
  return onChanged
}

describe('SiteKeys', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('hands part of the keys to tomorrow\'s crew in two taps, and takes it back with undo', async () => {
    const lee: KeyHolder = { kind: 'crew', name: '李師傅' }
    const first = doorKey([[wang, 2, true]])
    const handed = { id: 2, quantity: 1, from: wang, to: lee, movedAt: since }
    const calls = stubKeys([first], [doorKey([[wang, 1, true], [lee, 1]], [handed, ...first.moves])], [first])
    const onChanged = show()
    fireEvent.click(await screen.findByRole('button', { name: '交給別人：大門鑰匙（王師傅）' }))
    fireEvent.click(screen.getByRole('button', { name: '少交一把' }))
    fireEvent.click(within(screen.getByRole('group', { name: '把大門鑰匙（王師傅）交給誰' })).getByRole('button', { name: '李師傅明天進場' }))
    expect(await screen.findByText('1 把大門鑰匙已交給李師傅')).toBeInTheDocument()
    expect(onChanged).toHaveBeenCalledOnce()
    expect(decodeURIComponent(screen.getByRole('link', { name: 'LINE 跟他說' }).getAttribute('href') ?? '')).toContain('大門鑰匙 1 把交給你了')
    fireEvent.click(screen.getByRole('button', { name: '復原' }))
    await vi.waitFor(() => expect(screen.queryByText('1 把大門鑰匙已交給李師傅')).toBeNull())
    expect(calls.slice(1)).toEqual(['POST /api/keys/3/moves {"quantity":1,"from":{"kind":"crew","name":"王師傅"},"to":{"kind":"crew","name":"李師傅"}}', 'DELETE /api/key-moves/2'])
  })

  it('takes keys back from a crew that is done', async () => {
    const calls = stubKeys([doorKey([[wang, 2, true]])], [doorKey([[me, 2]])])
    show()
    expect(decodeURIComponent((await screen.findByRole('link', { name: 'LINE 請王師傅還大門鑰匙' })).getAttribute('href') ?? '')).toContain('大門鑰匙 2 把還在你那裡')
    fireEvent.click(screen.getByRole('button', { name: '收回來了：大門鑰匙（王師傅）' }))
    await screen.findByText('今天起')
    expect(calls[1]).toBe('POST /api/keys/3/moves {"quantity":2,"from":{"kind":"crew","name":"王師傅"},"to":{"kind":"me","name":""}}')
  })

  it('records a key with someone from the directory', async () => {
    const calls = stubKeys([], [doorKey([[{ kind: 'crew', name: '阿昌' }, 2]])])
    show()
    fireEvent.click(await screen.findByRole('button', { name: '記一種' }))
    fireEvent.click(screen.getByRole('button', { name: '磁扣' }))
    fireEvent.change(screen.getByLabelText('通訊錄的其他師傅'), { target: { value: '阿昌' } })
    fireEvent.click(screen.getByRole('button', { name: '記下' }))
    expect(await screen.findByText('阿昌師傅')).toBeInTheDocument()
    expect(calls[1]).toBe('POST /api/cases/7/keys {"kind":"fob","quantity":1,"note":"","holder":{"kind":"crew","name":"阿昌"}}')
  })

  it('stays out of the way of a finished case without keys', async () => {
    const calls = stubKeys([])
    show({ ...caseData, acceptedAt: since })
    await vi.waitFor(() => expect(calls).toHaveLength(1))
    expect(screen.queryByRole('region')).toBeNull()
  })
})
