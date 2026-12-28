import type { MeetingChanges, MeetingSize } from '../api/types.ts'
import { cabinetChanges } from './cabinets.ts'
import { listChanges } from './clientList.ts'
import { doorChanges } from './doors.ts'
import { airconChanges } from './aircons.ts'
import { lightChanges } from './lights.ts'
import { needChanges } from './needs.ts'
import { outletChanges } from './outlets.ts'

const maxChangeLength = 600

function sizeChanges(before: MeetingSize[], after: MeetingSize[]): string[] {
  return listChanges(
    before,
    after,
    ({ name, size }) => [name, size].filter(Boolean).join(' '),
    (was, is) => (is.size && is.size !== was.size ? [`「${is.name}」尺寸${was.size ? '改成' : '填了'} ${is.size}`] : is.name === was.name ? [] : [`「${was.name}」改成「${is.name}」`]),
  )
}

export function meetingChanges({ before, after, proposals }: MeetingChanges): string[] {
  const lists: [string, string[]][] = [
    ['設計提案', proposals.map(({ title, option }) => `${title}當面${option ? `選定「${option}」` : '同意照這個方向'}`)],
    ['需求清單', needChanges(before.needs, after.needs)],
    ['開關插座表', outletChanges(before.outlets, after.outlets)],
    ['燈具表', lightChanges(before.lights, after.lights)],
    ['室內門表', doorChanges(before.doors, after.doors)],
    ['冷氣配置表', airconChanges(before.aircons, after.aircons)],
    ['櫃體表', cabinetChanges(before.cabinets, after.cabinets)],
    ['家電家具尺寸', sizeChanges(before.sizes, after.sizes)],
  ]
  return lists.flatMap(([name, lines]) => lines.map((line) => `${name}：${line}`.slice(0, maxChangeLength)))
}
