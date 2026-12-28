import { describe, expect, it } from 'vitest'
import type { CaseKey, KeyHolder } from '../api/types.ts'
import { keysOutText, keyPlace } from './keyPlace.ts'
import { readinessGapText } from './readinessGaps.ts'
import { askClientForKeys, crewChoices, keyTotals, moveDoneText, moveText, notYetBack, otherContacts, passOnTo, returnKeysMessage } from './siteKeys.ts'

const wang: KeyHolder = { kind: 'crew', name: '王大明' }
const me: KeyHolder = { kind: 'me', name: '' }
const nobody = { kind: '', name: '' } as const

function key(id: number, kind: CaseKey['kind'], held: [KeyHolder, number][]): CaseKey {
  return { id, kind, note: '', quantity: held.reduce((sum, [, quantity]) => sum + quantity, 0), moves: [], holdings: held.map(([holder, quantity]) => ({ holder, quantity, since: '2026-12-20T02:00:00Z', collect: false })) }
}

describe('who has the keys', () => {
  it('offers the crew entering tomorrow first, each crew once', () => {
    const visit = (crewName: string, trade: string, startsOn: string, endsOn: string, doneAt: string | null = null) => ({ crewName, trade, startsOn, endsOn, doneAt })
    const choices = crewChoices(
      [visit('王大明', '水電', '2026-12-18', '2026-12-22'), visit('王大明', '水電', '2027-01-05', '2027-01-06'), visit('', '木作', '2026-12-22', '2026-12-24'), visit('阿忠', '拆除', '2026-12-10', '2026-12-11', 'done')],
      '2026-12-21',
      '2026-12-22',
    )
    expect(choices.map(({ label, hint }) => `${label} ${hint}`)).toEqual(['木作師傅 明天進場', '王大明師傅 在場'])
    expect(otherContacts([{ id: 1, name: '王大明', trades: [] }, { id: 2, name: '阿昌', trades: ['油漆'] }], choices).map(({ id }) => id)).toEqual([2])
  })

  it('writes each move and what is still out in plain words', () => {
    const at = { id: 1, movedAt: '' }
    expect(moveText({ ...at, quantity: 3, from: nobody, to: me }, 'door')).toBe('記下 3 把：我')
    expect(moveText({ ...at, quantity: 1, from: me, to: wang }, 'card')).toBe('我 → 王大明師傅　1 張')
    expect(moveText({ ...at, quantity: 1, from: me, to: nobody }, 'fob')).toBe('少了 1 個：我')
    expect(moveDoneText({ ...at, quantity: 1, from: me, to: wang }, 'door')).toBe('1 把大門鑰匙已交給王大明師傅')
    expect(moveDoneText({ ...at, quantity: 1, from: wang, to: me }, 'door')).toBe('已收回 1 把大門鑰匙')
    const keys = [key(1, 'door', [[me, 1], [wang, 2]]), key(2, 'door', [[{ kind: 'client', name: '' }, 1]]), key(3, 'fob', [[{ kind: 'lockbox', name: '' }, 1]])]
    expect(keyTotals(keys)).toEqual([{ name: '大門鑰匙', quantity: 4 }, { name: '磁扣', quantity: 1 }])
    expect(notYetBack(keys)).toBe('還沒收回：王大明師傅那裡 大門鑰匙 2 把、信箱密碼盒 磁扣 1 個')
    expect(notYetBack([key(1, 'door', [[me, 3]])])).toBe('')
    expect(keysOutText([{ holder: wang, names: ['大門鑰匙', '磁扣'], quantity: 2 }])).toBe('該收回的鑰匙：王大明師傅的大門鑰匙、磁扣')
  })

  it('asks the one who has the key to pass it on, and never names a crew to the client', () => {
    expect(readinessGapText({ kind: 'keys', names: ['大門鑰匙'], holder: wang }, '2026-12-22', '2026-12-21')).toBe('大門鑰匙在王大明師傅那裡，請他交接過來')
    expect(readinessGapText({ kind: 'keys', names: ['大門鑰匙'], holder: me }, '2026-12-22', '2026-12-21')).toBe('大門鑰匙在你這裡，還沒交給師傅')
    expect(keyPlace()).toBe('')
    expect(passOnTo('陳宅', '王大明', ['大門鑰匙', '磁扣'], '李師傅', '明天')).toBe('王大明師傅您好，「陳宅」明天李師傅要進場，大門鑰匙、磁扣在你那邊，麻煩交給他，交了跟我說一聲，謝謝！')
    expect(returnKeysMessage('陳宅', '王大明', 'door', 2)).toContain('大門鑰匙 2 把還在你那裡')
    expect(askClientForKeys({ name: '信義案', clientName: '陳小姐' }, ['大門鑰匙'], '明天')).toBe('陳小姐您好，「信義案」明天師傅要進場，想先跟您拿大門鑰匙，什麼時間方便呢？謝謝！')
  })
})
