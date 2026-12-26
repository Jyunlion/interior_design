import type { AppointmentReminder, CrewReminder } from '../api/types.ts'
import { appointmentMessage, appointmentWhen } from './appointments.ts'
import { toClient } from './myWords.ts'
import { crewMessage } from './schedule.ts'
import { shareUrl } from './share.ts'

const keyPrefix = 'reminded:'

export function crewReminderKey(crew: Pick<CrewReminder, 'id'>): string {
  return `crew-${crew.id}`
}

export function appointmentReminderKey(appointment: Pick<AppointmentReminder, 'id' | 'intakeId'>): string {
  if (appointment.intakeId) {
    return `intake-${appointment.intakeId}`
  }
  return `appointment-${appointment.id}`
}

export function loadReminded(today: string): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(keyPrefix + today) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter((key): key is string => typeof key === 'string') : []
  } catch {
    return []
  }
}

export function saveReminded(today: string, keys: string[]): void {
  try {
    for (let index = localStorage.length - 1; index >= 0; index--) {
      const key = localStorage.key(index)
      if (key?.startsWith(keyPrefix) && key !== keyPrefix + today) {
        localStorage.removeItem(key)
      }
    }
    localStorage.setItem(keyPrefix + today, JSON.stringify(keys))
  } catch {
    return
  }
}

export function crewReminderMessage(crew: CrewReminder, token: string): string {
  return crewMessage(crew, shareUrl(token), crew.work, false, crew.selections, crew)
}

export function appointmentReminderMessage(appointment: AppointmentReminder, token: string): string {
  if (appointment.intakeId) {
    return newClientMeetingMessage(appointment)
  }
  return appointmentMessage({ name: appointment.caseName, clientName: appointment.clientName, address: appointment.caseAddress }, appointment, token && shareUrl(token))
}

function newClientMeetingMessage({ clientName, startsOn, startsAt, place }: AppointmentReminder): string {
  const lines = [
    '跟您確認明天的見面：',
    `時間：${appointmentWhen({ startsOn, startsAt })}`,
    place && `地點：${place}`,
    `時間${place ? '或地點' : ''}需要調整的話，直接回覆我就可以，謝謝！`,
  ]
  return toClient(clientName ?? '', lines.filter(Boolean).join('\n'))
}

export function rememberReminded(today: string, key: string): void {
  saveReminded(today, [...loadReminded(today).filter((other) => other !== key), key])
}

export function forgetReminded(today: string, key: string): void {
  saveReminded(today, loadReminded(today).filter((other) => other !== key))
}
