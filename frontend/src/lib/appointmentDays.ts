import type { AppointmentInput } from '../api/types.ts'
import { addDays } from './dateText.ts'

export type When = Pick<AppointmentInput, 'startsOn' | 'startsAt'>

export function appointmentDayLabel(startsOn: string, today: string): string {
  if (startsOn === today) {
    return '今天'
  }
  return startsOn === addDays(today, 1) ? '明天' : ''
}

export function stillOn<T extends { moving?: boolean }>(visits: T[]): T[] {
  return visits.filter(({ moving }) => !moving)
}

export function upcomingAppointments<T extends When>(appointments: T[], today: string): T[] {
  return appointments.filter((appointment) => appointment.startsOn >= today)
}
