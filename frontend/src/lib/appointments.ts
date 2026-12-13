import type { AppointmentInput, Case } from '../api/types.ts'
import { clientGreeting } from './clientMessages.ts'
import { addDays, formatDay } from './schedule.ts'

export const appointmentTitles = ['丈量', '選材', '水電確認', '木作確認', '驗收', '點交', '家電進場']

type When = Pick<AppointmentInput, 'startsOn' | 'startsAt'>

export function appointmentWhen(appointment: When): string {
  return appointment.startsAt ? `${formatDay(appointment.startsOn)} ${appointment.startsAt}` : formatDay(appointment.startsOn)
}

export function appointmentDayLabel(startsOn: string, today: string): string {
  if (startsOn === today) {
    return '今天'
  }
  return startsOn === addDays(today, 1) ? '明天' : ''
}

export function upcomingAppointments<T extends When>(appointments: T[], today: string): T[] {
  return appointments.filter((appointment) => appointment.startsOn >= today)
}

export function appointmentMessage(
  caseData: Pick<Case, 'name' | 'clientName' | 'address'>,
  appointment: AppointmentInput,
  link: string,
): string {
  const place = appointment.place || caseData.address.trim()
  const lines = [
    `${clientGreeting(caseData)}，提醒您「${caseData.name}」有一個需要您親自到場的行程：`,
    `日期：${appointmentWhen(appointment)}`,
    `事項：${appointment.title}`,
    place && `地點：${place}`,
    appointment.note && `備註：${appointment.note}`,
    link && `所有到場行程與施工進度都在這裡：\n${link}`,
  ]
  return lines.filter(Boolean).join('\n')
}
