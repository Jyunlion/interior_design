export function shareSignatureUrl(token: string): string {
  return `/api/share/${encodeURIComponent(token)}/signature`
}

export function shareProgressSignatureUrl(token: string, kind: 'quote' | 'change_order', id: number): string {
  return `/api/share/${encodeURIComponent(token)}/signatures/${kind}/${id}`
}

export function shareDocumentUrl(token: string): string {
  return `/api/share/${encodeURIComponent(token)}/document`
}

export function shareProgressDocumentUrl(token: string, id: number): string {
  return `/api/share/${encodeURIComponent(token)}/documents/${id}`
}

export function crewVisitCalendarUrl(token: string): string {
  return `/api/share/${encodeURIComponent(token)}/calendar.ics`
}

export function crewScheduleCalendarUrl(token: string): string {
  return `/api/share/${encodeURIComponent(token)}/schedule.ics`
}

export function appointmentCalendarUrl(token: string, id: number): string {
  return `/api/share/${encodeURIComponent(token)}/appointments/${id}/calendar.ics`
}

export function sharePhotoUrl(token: string, id: number): string {
  return `/api/share/${encodeURIComponent(token)}/photos/${id}`
}
