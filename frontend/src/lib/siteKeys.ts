import type { CaseCrewAssignment, CaseKey, CrewContact, KeyHolder, KeyHolding, KeyKind, KeyMove } from '../api/types.ts'
import { formatDay, taipeiDay } from './dateText.ts'
import { keyPerson, keyPlace } from './keyPlace.ts'
import { toCaseClient, toCrew, type MessageCase } from './myWords.ts'

export const maxKeyQuantity = 99
export const maxKeyNote = 40

export const keyKinds: readonly { kind: KeyKind; name: string; unit: string }[] = [
  { kind: 'door', name: '大門鑰匙', unit: '把' },
  { kind: 'fob', name: '磁扣', unit: '個' },
  { kind: 'card', name: '感應卡', unit: '張' },
  { kind: 'remote', name: '遙控器', unit: '個' },
  { kind: 'mailbox', name: '信箱鑰匙', unit: '把' },
  { kind: 'other', name: '其他鑰匙', unit: '把' },
]

export const withMe: KeyHolder = { kind: 'me', name: '' }

const placeNames = { me: '我', office: '管理室', lockbox: '信箱密碼盒', client: '業主' }

export const sharedPlaces: readonly KeyHolder[] = [
  { kind: 'office', name: '' },
  { kind: 'lockbox', name: '' },
  { kind: 'client', name: '' },
]

const spec = (kind: KeyKind) => keyKinds.find((known) => known.kind === kind) ?? keyKinds[0]

export function keyName(kind: KeyKind): string {
  return spec(kind).name
}

export function keyCount(kind: KeyKind, quantity: number): string {
  return `${quantity} ${spec(kind).unit}`
}

export function holderName(holder: KeyHolder): string {
  return holder.kind === 'crew' ? keyPerson(holder.name) : placeNames[holder.kind]
}

export function sameHolder(a: KeyHolder, b: KeyHolder): boolean {
  return a.kind === b.kind && a.name === b.name
}

export function heldSince({ since }: Pick<KeyHolding, 'since'>, today: string): string {
  const day = taipeiDay(since)
  return day === today ? '今天起' : `${formatDay(day)}起`
}

export type HolderChoice = { holder: KeyHolder; label: string; hint: string }

type Visit = Pick<CaseCrewAssignment, 'trade' | 'crewName' | 'startsOn' | 'endsOn' | 'doneAt'>

function dayHint({ startsOn }: Visit, today: string, tomorrow: string): string {
  if (startsOn <= today) {
    return '在場'
  }
  return startsOn === tomorrow ? '明天進場' : `${formatDay(startsOn)}進場`
}

export function crewChoices(visits: Visit[], today: string, tomorrow: string): HolderChoice[] {
  const ahead = visits.filter(({ doneAt, endsOn }) => doneAt === null && endsOn >= today).sort((a, b) => a.startsOn.localeCompare(b.startsOn))
  const listed = new Map<string, HolderChoice>()
  for (const visit of ahead) {
    const name = visit.crewName.trim() || `${visit.trade}師傅`
    if (!listed.has(name)) {
      listed.set(name, { holder: { kind: 'crew', name }, label: keyPerson(name), hint: dayHint(visit, today, tomorrow) })
    }
  }
  return [...listed.values()].sort((a, b) => Number(b.hint === '明天進場') - Number(a.hint === '明天進場'))
}

export function otherContacts(contacts: Pick<CrewContact, 'id' | 'name' | 'trades'>[], choices: HolderChoice[]): Pick<CrewContact, 'id' | 'name' | 'trades'>[] {
  return contacts.filter(({ name }) => !choices.some(({ holder }) => holder.name === name))
}

export function moveText({ from, to, quantity }: KeyMove, kind: KeyKind): string {
  const count = keyCount(kind, quantity)
  if (from.kind === '') {
    return to.kind === '' ? count : `記下 ${count}：${holderName(to)}`
  }
  return to.kind === '' ? `少了 ${count}：${holderName(from)}` : `${holderName(from)} → ${holderName(to)}　${count}`
}

export function moveDoneText({ from, to, quantity }: KeyMove, kind: KeyKind): string {
  const what = `${keyCount(kind, quantity)}${keyName(kind)}`
  if (to.kind === 'me') {
    return `已收回 ${what}`
  }
  return to.kind === '' || from.kind === '' ? `已改成 ${what}` : `${what}已交給${holderName(to)}`
}


export function passOnTo(caseName: string, holder: string, names: string[], next: string, day: string): string {
  return toCrew(holder, `「${caseName}」${day}${keyPerson(next)}要進場，${names.join('、')}在你那邊，麻煩交給他，交了跟我說一聲，謝謝！`)
}

export function askClientForKeys(caseData: MessageCase, names: string[], day: string): string {
  return toCaseClient(caseData, `「${caseData.name}」${day}師傅要進場，想先跟您拿${names.join('、')}，什麼時間方便呢？謝謝！`)
}

export function returnKeysMessage(caseName: string, holder: string, kind: KeyKind, quantity: number): string {
  return toCrew(holder, `「${caseName}」你那邊做完了，${keyName(kind)} ${keyCount(kind, quantity)}還在你那裡，方便的時候拿還給我，或跟我說放在哪裡，謝謝！`)
}

export function keysGivenMessage(caseName: string, holder: string, kind: KeyKind, quantity: number): string {
  return toCrew(holder, `「${caseName}」的${keyName(kind)} ${keyCount(kind, quantity)}交給你了，做完請記得還我，謝謝！`)
}

export type KeyTotal = { name: string; quantity: number }

export function keyTotals(keys: CaseKey[]): KeyTotal[] {
  return keyKinds.map(({ kind, name }) => ({ name, quantity: keys.filter((key) => key.kind === kind).reduce((sum, { quantity }) => sum + quantity, 0) })).filter(({ quantity }) => quantity > 0)
}

export function notYetBack(keys: CaseKey[]): string {
  const out = keys.flatMap(({ kind, holdings }) => holdings.filter(({ holder }) => holder.kind !== 'me' && holder.kind !== 'client').map(({ holder, quantity }) => `${keyPlace(holder)} ${keyName(kind)} ${keyCount(kind, quantity)}`))
  return out.length > 0 ? `還沒收回：${out.join('、')}` : ''
}
