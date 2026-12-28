import { afterEach, describe, expect, it } from 'vitest'
import type { CaseCrewAssignment, CrewContact, KeyHolder } from '../api/types.ts'
import { handoverMessages, keyCrew, recordedText, someoneToTell } from './keyHandovers.ts'
import { rememberMessageStyle } from './keptStyle.ts'
import { noStyle } from './messageStyle.ts'

const today = '2026-12-21'
const visits = [
  { trade: '水電', crewName: '王大明', crewPhone: '', startsOn: '2026-12-10', endsOn: '2026-12-11', doneAt: 'done' },
  { trade: '木作', crewName: '', crewPhone: '0933', startsOn: '2026-12-22', endsOn: '2026-12-24', doneAt: null },
] as CaseCrewAssignment[]
const contacts = [{ id: 1, name: '王老闆', aliases: ['王大明'], phone: ' 0911 ', trades: ['水電'] }, { id: 2, name: '阿昌', aliases: [], phone: '', trades: ['油漆'] }] as unknown as CrewContact[]
const crew = (name: string): KeyHolder => ({ kind: 'crew', name })
const place = (kind: Exclude<KeyHolder['kind'], 'crew'>): KeyHolder => ({ kind, name: '' })
const crewOf = (holder: KeyHolder) => keyCrew(holder, visits, contacts, today)
const caseData = { name: '信義案', clientName: '陳小姐' }

function told(from: KeyHolder, to: KeyHolder, withPhone = true): string[] {
  return handoverMessages(caseData, { from, to, items: [{ keyId: 1, kind: 'door', quantity: 1, id: 1 }] }, crewOf).map(({ side, message }) => `${side}：${message(withPhone)}`)
}

afterEach(() => rememberMessageStyle(null))

describe('telling both sides about a key', () => {
  it('finds the trade and phone from the schedule first, then from the directory', () => {
    expect(crewOf(crew('木作師傅'))).toEqual({ name: '木作師傅', trade: '', phone: '0933', day: '明天' })
    expect(crewOf(crew('王大明'))).toEqual({ name: '王大明', trade: '水電', phone: '0911', day: '' })
    expect(crewOf(crew('阿昌'))).toEqual({ name: '阿昌', trade: '油漆', phone: '', day: '' })
  })

  it('writes whom to contact and the number, unless it is taken out or unknown', () => {
    expect(told(crew('王大明'), crew('木作師傅'))).toEqual([
      'taker：木作師傅您好，「信義案」的大門鑰匙 1 把在王大明師傅（水電）那裡，請明天進場前先跟王大明師傅拿。王大明師傅的電話：0911。拿到了跟我說一聲，做完記得還我，謝謝！',
      'giver：王大明師傅您好，「信義案」的大門鑰匙 1 把請交給木作師傅，木作師傅明天進場前會跟你拿。木作師傅的電話：0933。交了跟我說一聲，謝謝！',
    ])
    expect(told(crew('王大明'), crew('木作師傅'), false).join()).not.toMatch(/09|電話/)
    expect(told(crew('阿昌'), crew('王大明'))[0]).toContain('時間跟我說，我幫你們約')
  })

  it('never gives a client a crew name or phone, nor a crew the client’s', () => {
    const [taker, giver] = told(place('client'), crew('王大明'))
    expect(taker).toBe('taker：王大明師傅您好，「信義案」的大門鑰匙 1 把在業主那裡，我跟業主約好時間再跟你說，謝謝！')
    expect(giver).toBe('giver：陳小姐您好，「信義案」師傅要進場，想先跟您拿大門鑰匙 1 把，什麼時間方便呢？謝謝！')
    const [client, handingBack] = told(crew('王大明'), place('client'))
    expect(client).toBe('taker：陳小姐您好，「信義案」的大門鑰匙 1 把要交給您，什麼時間方便呢？謝謝！')
    expect(handingBack).not.toMatch(/09|陳小姐/)
  })

  it('tells only the person involved when the other side is the designer or a place', () => {
    expect(told(place('me'), crew('木作師傅'))).toEqual(['taker：木作師傅您好，「信義案」的大門鑰匙 1 把在我這裡，請明天進場前先跟我拿，做完記得還我，謝謝！'])
    expect(told(crew('王大明'), place('office'))).toEqual(['giver：王大明師傅您好，「信義案」的大門鑰匙 1 把請放到管理室，放好了跟我說一聲，謝謝！'])
    expect(told(place('lockbox'), crew('阿昌'))[0]).toContain('在信箱密碼盒，請先去拿')
    expect(someoneToTell(place('me'), place('lockbox'))).toBe(false)
  })

  it('uses the designer’s own words', () => {
    rememberMessageStyle({ ...noStyle, crew: { ...noStyle.crew, hello: '哈囉', title: '大哥', closing: '木與光 小林' } })
    expect(told(crew('王大明'), crew('木作師傅'))[1]).toMatch(/^giver：哈囉王大明大哥，[\s\S]*\n木與光 小林$/)
  })

  it('says what was recorded', () => {
    expect(recordedText([{ kind: 'door', quantity: 2 }], place('me'))).toBe('記好了：大門鑰匙 2 把已收回')
    expect(recordedText([{ kind: 'fob', quantity: 1 }], crew('王大明'))).toBe('記好了：磁扣 1 個已交給王大明師傅')
  })
})
