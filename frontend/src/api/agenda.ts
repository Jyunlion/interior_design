import { agendaLineInput, agendaMinutesInput, agendaOwnLineInput, agendaPick, agendaPicksInput, selectionInPersonInput } from './pageInputs.ts'
import type { AgendaLineInput, AgendaPick, MeetingAgenda, MeetingChanges, MeetingNote, Selection } from './types.ts'
import { request } from './request.ts'

export const agendaApi = {
  get: (caseId: number) => request<MeetingAgenda>('GET', `/cases/${caseId}/meeting-agenda`),
  add: (caseId: number, title: string) => request<MeetingAgenda>('POST', `/cases/${caseId}/meeting-agenda/lines`, agendaOwnLineInput({ title })),
  save: (caseId: number, input: AgendaLineInput) => request<MeetingAgenda>('PUT', `/cases/${caseId}/meeting-agenda/lines`, agendaLineInput(input)),
  pick: (caseId: number, lines: AgendaPick[], picked: boolean) => request<MeetingAgenda>('PUT', `/cases/${caseId}/meeting-agenda/picks`, agendaPicksInput({ lines: lines.map(agendaPick), picked })),
  start: (caseId: number) => request<MeetingChanges>('POST', `/cases/${caseId}/meeting-agenda/start`),
  choose: (selectionId: number, chosen: boolean) => request<Selection>('POST', `/selections/${selectionId}/in-person`, selectionInPersonInput({ chosen })),
  createMeeting: (caseId: number, changes: string[]) => request<MeetingNote>('POST', `/cases/${caseId}/meeting-agenda/meetings`, agendaMinutesInput({ changes })),
}
