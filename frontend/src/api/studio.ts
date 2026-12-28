import type { Studio, CalendarFeed, StudioPatch } from './types.ts'
import { request } from './request.ts'
import { studioPatch } from './pageInputs.ts'

export const studioApi = {
  updateStudio: (patch: StudioPatch) => request<Studio>('PATCH', '/studio', studioPatch(patch)),
  getCalendarFeed: () => request<CalendarFeed>('GET', '/calendar-feed'),
  rotateCalendarFeed: () => request<CalendarFeed>('POST', '/calendar-feed'),
  disableCalendarFeed: () => request<void>('DELETE', '/calendar-feed'),
}
