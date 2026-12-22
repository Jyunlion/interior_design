import type { AppointmentReminder, CrewReminder } from '../api/types.ts'
import { appointmentMessage } from './appointments.ts'
import { crewMessage } from './schedule.ts'
import { shareUrl } from './share.ts'

const keyPrefix = 'reminded:'

export function crewReminderKey(crew: Pick<CrewReminder, 'id'>): string {
  return `crew-${crew.id}`
}

export function appointmentReminderKey(appointment: Pick<AppointmentReminder, 'id'>): string {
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
  return crewMessage(crew, shareUrl(token), crew.work, false, crew.selections, crew.drawings)
}

export function appointmentReminderMessage(appointment: AppointmentReminder, token: string): string {
  return appointmentMessage({ name: appointment.caseName, clientName: appointment.clientName, address: appointment.caseAddress }, appointment, token && shareUrl(token))
}
