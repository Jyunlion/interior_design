import type { SurfaceSchedule } from '../api/types.ts'
import type { OpenRow } from './openRows.ts'
import { scheduleRooms, surfaceLabels } from './surfaces.ts'

export function openSurfaces(schedule: SurfaceSchedule): OpenRow[] {
  const surfaces = scheduleRooms(schedule).flatMap((room) => room.surfaces)
  const used = new Set(surfaces.filter(({ main, parts }) => [main, ...parts].some(({ title }) => title)).map(({ surface }) => surface))
  return surfaces.flatMap(({ space, surface, main, parts }) =>
    [main, ...parts].flatMap(({ part, state, title, amount }) => {
      const place = `${space}${part || surfaceLabels[surface]}`
      if (state === 'unchosen') {
        return used.has(surface) ? [{ title: place, missing: ['材料'] }] : []
      }
      return title && amount === null ? [{ title: place, missing: ['面積'] }] : []
    }),
  )
}
