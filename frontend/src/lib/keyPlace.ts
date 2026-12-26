import type { KeyHolder, KeysToCollect } from '../api/types.ts'
import { titledCrew } from './greeting.ts'

const places = { me: '你這裡', office: '管理室', lockbox: '信箱密碼盒', client: '業主那裡' }

export function keyPerson(name: string): string {
  return titledCrew(name, '師傅') || name
}

export function keyPlace(holder?: KeyHolder): string {
  if (!holder) {
    return ''
  }
  return holder.kind === 'crew' ? `${keyPerson(holder.name)}那裡` : places[holder.kind]
}

export function keysOutText(out: KeysToCollect[]): string {
  return `該收回的鑰匙：${out.map(({ holder, names }) => `${keyPerson(holder.name)}的${names.join('、')}`).join('；')}`
}
