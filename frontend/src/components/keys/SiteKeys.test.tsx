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
  { id: 1, trade: '水電', crewName: '王師傅', crewPhone: '0911-111-111', startsOn: today, endsOn: today, doneAt: `${today}T01:00:00Z` },
  { id: 2, trade: '木作', crewName: '李師傅', crewPhone: '0922-222-222', startsOn: addDays(today, 1), endsOn: addDays(today, 2), doneAt: null },
] as CaseCrewAssignment[]
const contacts = [{ id: 5, name: '阿昌', aliases: [], phone: '', trades: ['油漆'] }] as unknown as CrewContact[]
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

  const lee: KeyHolder = { kind: 'crew', name: '李師傅' }
  const promise = { id: 9, quantity: 1, from: wang, to: lee, preparedAt: since }
  const messageTo = (name: string) => decodeURIComponent(screen.getByRole('link', { name: `LINE 傳給${name}` }).getAttribute('href') ?? '')

  it('prepares a message for each side in one tap, and records only when the key is collected', async () => {
    const first = doorKey([[wang, 2, true]])
    const waiting = { ...first, handovers: [promise] }
    const handed = { id: 2, quantity: 1, from: wang, to: lee, movedAt: since }
    const calls = stubKeys([first], [waiting], [doorKey([[wang, 1, true], [lee, 1]], [handed, ...first.moves])], [waiting])
    const onChanged = show()
    fireEvent.click(await screen.findByRole('button', { name: '交給別人：大門鑰匙（王師傅）' }))
    fireEvent.click(screen.getByRole('button', { name: '少交一把' }))
    fireEvent.click(within(screen.getByRole('group', { name: '把大門鑰匙（王師傅）交給誰' })).getByRole('button', { name: '李師傅木作・明天進場' }))
    expect(await screen.findByText('李師傅還沒拿到')).toBeInTheDocument()
    expect(messageTo('李師傅')).toContain('李師傅您好，「陳宅」的大門鑰匙 1 把在王師傅（水電）那裡，請明天進場前先跟王師傅拿。王師傅的電話：0911-111-111。')
    expect(messageTo('王師傅')).toContain('請交給李師傅（木作），李師傅明天進場前會跟你拿。李師傅的電話：0922-222-222。')
    fireEvent.click(screen.getByRole('checkbox', { name: '寫上李師傅的電話 0922-222-222' }))
    expect(messageTo('王師傅')).not.toContain('0922')
    expect(messageTo('李師傅')).toContain('0911-111-111')
    screen.getByRole('link', { name: 'LINE 傳給李師傅' }).addEventListener('click', (event) => event.preventDefault())
    fireEvent.click(screen.getByRole('link', { name: 'LINE 傳給李師傅' }))
    expect(calls).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: '拿到了' }))
    const done = await screen.findByText('記好了：大門鑰匙 1 把已交給李師傅')
    expect(done.closest('.key-row')).not.toBeNull()
    expect(screen.queryByText('李師傅還沒拿到')).toBeNull()
    expect(onChanged).toHaveBeenCalledTimes(2)
    fireEvent.click(within(screen.getByRole('status')).getByRole('button', { name: '復原' }))
    expect(await screen.findByText('李師傅還沒拿到')).toBeInTheDocument()
    expect(calls.slice(1)).toEqual([
      'POST /api/cases/7/key-handovers {"from":{"kind":"crew","name":"王師傅"},"to":{"kind":"crew","name":"李師傅"},"keys":[{"id":3,"quantity":1}]}',
      'POST /api/cases/7/key-handovers/received {"ids":[9]}',
      'DELETE /api/key-moves/2',
    ])
  })

  it('still shows a prepared handover on the next visit, and lets it be called off', async () => {
    const calls = stubKeys([{ ...doorKey([[wang, 1]]), handovers: [promise] }], [doorKey([[wang, 1]])])
    show()
    expect(await screen.findByText('李師傅還沒拿到')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'LINE 傳給李師傅' })).toBeNull()
    expect(screen.queryByRole('button', { name: /^交給別人/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '不拿了' }))
    await vi.waitFor(() => expect(screen.queryByText('李師傅還沒拿到')).toBeNull())
    expect(calls[1]).toBe('POST /api/cases/7/key-handovers/cancelled {"ids":[9]}')
  })

  it('offers everything the next crew still needs in one step', async () => {
    const door = doorKey([[wang, 2]])
    const fob: CaseKey = { ...doorKey([[wang, 1]]), id: 4, kind: 'fob', quantity: 1 }
    const summary = { crewReadiness: [{ assignmentId: 2, trade: '木作', crewName: '李師傅', startsOn: addDays(today, 1), gaps: [{ kind: 'keys', names: ['大門鑰匙', '磁扣'], holder: wang }] }] }
    const calls = stubKeys([door, fob], [{ ...door, handovers: [promise] }, { ...fob, handovers: [{ ...promise, id: 10 }] }])
    show({ ...caseData, summary } as unknown as Case)
    expect(await screen.findByText('李師傅明天進場，還沒跟王師傅拿大門鑰匙 1 把、磁扣 1 個')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '備好訊息' }))
    expect(await screen.findAllByText('李師傅還沒拿到')).toHaveLength(1)
    expect(screen.queryByRole('button', { name: '備好訊息' })).toBeNull()
    expect(messageTo('王師傅')).toContain('大門鑰匙 1 把、磁扣 1 個請交給李師傅')
    expect(calls[1]).toContain('"keys":[{"id":3,"quantity":1},{"id":4,"quantity":1}]')
  })

  it('records at once when nobody has to be told', async () => {
    const calls = stubKeys([doorKey([[me, 2]])], [doorKey([[me, 1], [{ kind: 'lockbox', name: '' }, 1]])])
    show()
    fireEvent.click(await screen.findByRole('button', { name: '交給別人：大門鑰匙（我）' }))
    fireEvent.click(screen.getByRole('button', { name: '信箱密碼盒' }))
    expect(await screen.findByText('記好了：大門鑰匙 1 把已放在信箱密碼盒')).toBeInTheDocument()
    expect(calls[1]).toContain('POST /api/keys/3/moves')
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
    fireEvent.click(await screen.findByRole('button', { name: '＋ 磁扣' }))
    expect(screen.getByRole('button', { name: '磁扣' })).toHaveAttribute('aria-pressed', 'true')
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
