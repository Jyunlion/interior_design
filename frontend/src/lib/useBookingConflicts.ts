import { api } from '../api/client.ts'
import type { CrewAssignment, WorkCalendar } from '../api/types.ts'
import { type Booking, bookingConflicts, bookingRange } from './crews.ts'
import { addDays } from './schedule.ts'
import type { Needed } from './useLoaded.ts'
import { useSettledLoad } from './useSettledLoad.ts'

type BookingCheck = Needed & { conflicts: CrewAssignment[] }

export function useBookingConflicts(booking: Booking, calendar: WorkCalendar | undefined, excludeId?: number): BookingCheck {
  const { crewName, startsOn, endsOn } = booking
  const range = bookingRange({ crewName, startsOn, endsOn })
  const from = range?.from ?? ''
  const to = range && range.to > addDays(range.from, 62) ? addDays(range.from, 62) : (range?.to ?? '')
  const nearby = useSettledLoad(range ? `bookings:${from}:${to}` : null, () => api.listSchedule(from, to))
  return { phase: nearby.phase, reload: nearby.reload, conflicts: bookingConflicts(nearby.value ?? [], booking, calendar, excludeId) }
}
