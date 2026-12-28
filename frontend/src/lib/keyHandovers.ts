import type { CaseCrewAssignment, CaseKey, CaseSummary, CrewContact, KeyHandover, KeyHandoverInput, KeyHolder, KeyKind } from '../api/types.ts'
import { contactNames } from './crews.ts'
import { addDays, formatDay } from './dateText.ts'
import { toCaseClient, toCrew, type MessageCase } from './myWords.ts'
import { calledName, comingVisits, holderName, keyCount, keyName, sameHolder, tradesBeside } from './siteKeys.ts'

export type HandoverItem = { keyId: number; kind: KeyKind; quantity: number; id: number }
export type WaitingHandover = { from: KeyHolder; to: KeyHolder; preparedAt: string; items: HandoverItem[] }

export function waitingHandovers(keys: CaseKey[]): WaitingHandover[] {
  const waiting: WaitingHandover[] = []
  for (const { id: keyId, kind, handovers = [] } of keys) {
    for (const { id, quantity, from, to, preparedAt } of handovers) {
      const item = { keyId, kind, quantity, id }
      const same = waiting.find((other) => sameHolder(other.from, from) && sameHolder(other.to, to))
      if (same) {
        same.items.push(item)
      } else {
        waiting.push({ from, to, preparedAt, items: [item] })
      }
    }
  }
  return waiting
}

export function promisedBy(holder: KeyHolder, handovers: KeyHandover[] = []): number {
  return handovers.filter(({ from }) => sameHolder(from, holder)).reduce((sum, { quantity }) => sum + quantity, 0)
}

export function itemsText(items: Pick<HandoverItem, 'kind' | 'quantity'>[]): string {
  return items.map(({ kind, quantity }) => `${keyName(kind)} ${keyCount(kind, quantity)}`).join('、')
}

const isPlace = ({ kind }: KeyHolder) => kind === 'office' || kind === 'lockbox'
const isPerson = ({ kind }: KeyHolder) => kind === 'crew' || kind === 'client'

export function someoneToTell(from: KeyHolder, to: KeyHolder): boolean {
  return isPerson(from) || isPerson(to)
}

export function waitingText(to: KeyHolder): string {
  if (isPlace(to)) {
    return `還沒放到${holderName(to)}`
  }
  return to.kind === 'me' ? '還沒拿回來' : `${holderName(to)}還沒拿到`
}

export function receivedLabel(to: KeyHolder): string {
  return isPlace(to) ? '放好了' : '拿到了'
}

export function recordedText(items: Pick<HandoverItem, 'kind' | 'quantity'>[], to: KeyHolder): string {
  const done = to.kind === 'me' ? '已收回' : `已${isPlace(to) ? '放在' : '交給'}${holderName(to)}`
  return `記好了：${itemsText(items)}${done}`
}

export type KeyCrew = { name: string; trade: string; phone: string; day: string }

type Visit = Pick<CaseCrewAssignment, 'trade' | 'crewName' | 'crewPhone' | 'startsOn' | 'endsOn' | 'doneAt'>

export function keyCrew({ name }: KeyHolder, visits: Visit[], contacts: CrewContact[], today: string): KeyCrew {
  const theirs = visits.filter((visit) => calledName(visit) === name)
  const coming = comingVisits(theirs, today)
  const contact = contacts.find((other) => contactNames(other).includes(name))
  const known = coming.length > 0 ? coming : theirs
  const trades = known.length > 0 ? known.map(({ trade }) => trade) : (contact?.trades ?? [])
  const phone = [...coming, ...theirs].map(({ crewPhone }) => crewPhone?.trim()).find(Boolean) ?? contact?.phone?.trim() ?? ''
  const startsOn = coming[0]?.startsOn ?? ''
  const day = startsOn <= today ? '' : startsOn === addDays(today, 1) ? '明天' : formatDay(startsOn)
  return { name, trade: tradesBeside(name, trades), phone, day }
}

export type HandoverSide = 'taker' | 'giver'
export type HandoverMessage = { side: HandoverSide; to: KeyHolder; about: KeyCrew | null; message: (withPhone: boolean) => string }

type Sides = Pick<WaitingHandover, 'from' | 'to' | 'items'>

function phoneOr(other: KeyCrew, called: string, withPhone: boolean): string {
  return withPhone && other.phone ? `${called}的電話：${other.phone}。` : '時間跟我說，我幫你們約。'
}

function toTakingCrew({ from, to }: Sides, what: string, taker: KeyCrew, giver: KeyCrew | null, withPhone: boolean): string {
  const first = `請${taker.day && `${taker.day}進場前`}先`
  const where = holderName(from)
  const body = {
    me: `在我這裡，${first}跟我拿，做完記得還我，謝謝！`,
    crew: giver ? `在${where}${giver.trade && `（${giver.trade}）`}那裡，${first}跟${where}拿。${phoneOr(giver, where, withPhone)}拿到了跟我說一聲，做完記得還我，謝謝！` : '',
    office: `在${where}，${first}去拿，拿到了跟我說一聲，做完記得還我，謝謝！`,
    lockbox: `在${where}，${first}去拿，打不開就跟我說，做完記得還我，謝謝！`,
    client: '在業主那裡，我跟業主約好時間再跟你說，謝謝！',
  }[from.kind]
  return toCrew(to.name, `${what}${body}`)
}

function toGivingCrew({ from, to }: Sides, what: string, taker: KeyCrew | null, withPhone: boolean): string {
  const who = holderName(to)
  const body = {
    me: '請拿還給我，什麼時間方便呢？謝謝！',
    crew: taker ? `請交給${who}${taker.trade && `（${taker.trade}）`}，${who}${taker.day && `${taker.day}進場前`}會跟你拿。${phoneOr(taker, who, withPhone)}交了跟我說一聲，謝謝！` : '',
    office: `請放到${who}，放好了跟我說一聲，謝謝！`,
    lockbox: `請放到${who}，放好了跟我說一聲，謝謝！`,
    client: '請交還給業主，我跟業主約好時間再跟你說，謝謝！',
  }[to.kind]
  return toCrew(from.name, `${what}${body}`)
}

function toGivingClient(caseData: MessageCase, { to, items }: Sides, taker: KeyCrew | null): string {
  if (isPlace(to)) {
    return toCaseClient(caseData, `「${caseData.name}」的${itemsText(items)}麻煩您放到${holderName(to)}，放好了跟我說一聲，謝謝！`)
  }
  return toCaseClient(caseData, `「${caseData.name}」${taker ? `${taker.day}師傅要進場，` : ''}想先跟您拿${itemsText(items)}，什麼時間方便呢？謝謝！`)
}

export function handoverMessages(caseData: MessageCase, handover: Sides, crewOf: (holder: KeyHolder) => KeyCrew): HandoverMessage[] {
  const { from, to, items } = handover
  const what = `「${caseData.name}」的${itemsText(items)}`
  const giver = from.kind === 'crew' ? crewOf(from) : null
  const taker = to.kind === 'crew' ? crewOf(to) : null
  const messages: HandoverMessage[] = []
  if (taker) {
    messages.push({ side: 'taker', to, about: giver, message: (withPhone) => toTakingCrew(handover, what, taker, giver, withPhone) })
  } else if (to.kind === 'client') {
    const body = isPlace(from) ? `放在${holderName(from)}，請您方便的時候去拿，謝謝！` : '要交給您，什麼時間方便呢？謝謝！'
    messages.push({ side: 'taker', to, about: null, message: () => toCaseClient(caseData, `${what}${body}`) })
  }
  if (giver) {
    messages.push({ side: 'giver', to: from, about: taker, message: (withPhone) => toGivingCrew(handover, what, taker, withPhone) })
  } else if (from.kind === 'client') {
    messages.push({ side: 'giver', to: from, about: null, message: () => toGivingClient(caseData, handover, taker) })
  }
  return messages
}

export type HandoverToPrepare = KeyHandoverInput & { startsOn: string; items: Pick<HandoverItem, 'kind' | 'quantity'>[] }

export function handoversToPrepare(summary: Pick<CaseSummary, 'crewReadiness'> | undefined, keys: CaseKey[]): HandoverToPrepare[] {
  const wanted: HandoverToPrepare[] = []
  for (const { crewName = '', trade, startsOn, gaps } of summary?.crewReadiness ?? []) {
    const to: KeyHolder = { kind: 'crew', name: calledName({ crewName, trade }) }
    for (const { kind, holder, names = [], arranged } of gaps) {
      if (kind !== 'keys' || !holder || arranged) {
        continue
      }
      const waitingForThem = (name: string) => keys.some((key) => keyName(key.kind) === name && key.handovers?.some((handover) => sameHolder(handover.to, to)))
      const free = names.filter((name) => !waitingForThem(name)).flatMap((name) => keys.find((key) => keyName(key.kind) === name && key.holdings.some((held) => sameHolder(held.holder, holder) && held.quantity > promisedBy(holder, key.handovers))) ?? [])
      if (free.length > 0) {
        wanted.push({ from: holder, to, startsOn, keys: free.map(({ id }) => ({ id, quantity: 1 })), items: free.map((key) => ({ kind: key.kind, quantity: 1 })) })
      }
    }
  }
  return wanted
}
