import { addDays } from './dateText.ts'

export function agendaPath(caseId: number, from: 'home' | '' = ''): string {
  return `/cases/${caseId}/agenda${from && `?from=${from}`}`
}

export const agendaRecordPath = (caseId: number) => `/cases/${caseId}/agenda?view=record`

const viaAgenda = 'via=agenda'

export function openedFromAgenda(params: URLSearchParams): boolean {
  return params.get('via') === 'agenda'
}

export function viaAgendaPath(path: string): string {
  const [address, anchor] = path.split('#')
  return `${address}${address.includes('?') ? '&' : '?'}${viaAgenda}${anchor ? `#${anchor}` : ''}`
}

export function keepAgenda(path: string, params: URLSearchParams): string {
  return openedFromAgenda(params) ? viaAgendaPath(path) : path
}

export function caseTabBack(params: URLSearchParams, caseId: number, tab: string): string {
  return openedFromAgenda(params) ? agendaRecordPath(caseId) : `/cases/${caseId}?tab=${tab}`
}

export const meetingAnchor = (meetingId: number | '') => `meeting-${meetingId}`

export const firstMeetingPath = (caseId: number) => `/cases/${caseId}/first-meeting`

export const stylePhotosPath = (caseId: number, from: 'meeting' | 'needs' | 'library' = 'meeting') => `${firstMeetingPath(caseId)}/photos?from=${from}`

export const caseVisitsPath = (caseId: number) => `/cases/${caseId}?tab=visits`

export const bookMeetingPath = (caseId: number) => `${caseVisitsPath(caseId)}&visit=meet`

export function meetsSoon(day: string | undefined, today: string): boolean {
  return day === today || day === addDays(today, 1)
}
