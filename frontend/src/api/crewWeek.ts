import { crewDatesToldInput, crewDatesUntoldInput, crewWeekLinksInput } from './inputs.ts'
import type { CrewDatesTold, CrewDatesUntoldInput, CrewWeek } from './types.ts'
import { request } from './request.ts'

export const crewWeekApi = {
  week: (from: string) => request<CrewWeek>('GET', `/crew-week?from=${from}`),
  links: (from: string) => request<CrewWeek>('POST', '/crew-week/links', crewWeekLinksInput({ from })),
  told: (visits: CrewDatesTold[]) => request<{ sentAt: string }>('POST', '/crew-dates-told', crewDatesToldInput({ visits })),
  untold: (input: CrewDatesUntoldInput) => request<void>('POST', '/crew-dates-told/undo', crewDatesUntoldInput(input)),
}

export function rememberDatesTold(...visits: CrewDatesTold[]): Promise<unknown> {
  return crewWeekApi.told(visits).catch(() => undefined)
}
