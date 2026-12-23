export function agendaPath(caseId: number, from: 'home' | '' = ''): string {
  return `/cases/${caseId}/agenda${from && `?from=${from}`}`
}

export const meetingAnchor = (meetingId: number | '') => `meeting-${meetingId}`
