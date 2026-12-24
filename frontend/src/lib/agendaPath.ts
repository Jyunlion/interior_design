export function agendaPath(caseId: number, from: 'home' | '' = ''): string {
  return `/cases/${caseId}/agenda${from && `?from=${from}`}`
}

export const meetingAnchor = (meetingId: number | '') => `meeting-${meetingId}`

export const firstMeetingPath = (caseId: number) => `/cases/${caseId}/first-meeting`

export const stylePhotosPath = (caseId: number, from: 'meeting' | 'needs' | 'library' = 'meeting') => `${firstMeetingPath(caseId)}/photos?from=${from}`

export const bookMeetingPath = (caseId: number) => `/cases/${caseId}?tab=schedule&visit=meet`
