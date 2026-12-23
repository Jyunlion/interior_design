import type { SurfaceChoice, SurfaceInput, SurfaceKey, SurfaceSchedule } from '../api/types.ts'
import { foldText } from './clientList.ts'
import { isWetOrOutdoor, roomsNamedIn } from './roomNames.ts'
import { finishDraft, partsOf, readDraft, scheduleRooms, surfaceLabels } from './surfaces.ts'

export type SurfaceSuggestion = { space: string; surface: SurfaceKey; choice: SurfaceChoice }

const notWholeSurface = /燈|插座|開關|櫃|掛|暖|漏|門檻|填縫|矽利康|五金|電視牆|主牆|床頭|造型/
const wholeHomePattern = /^(全室|全屋|全家|全部|整間|室內)?$/
const surfacePatterns: [SurfaceKey, RegExp][] = [
  ['floor', /地/],
  ['wall', /牆|壁/],
  ['ceiling', /天花|平頂/],
]

function surfacesNamedIn(item: string): SurfaceKey[] {
  if (notWholeSurface.test(item)) {
    return []
  }
  return /踢腳/.test(item) ? ['skirting'] : surfacePatterns.filter(([, pattern]) => pattern.test(item)).map(([surface]) => surface)
}

function closeness(location: string, space: string): number {
  if (foldText(location) === foldText(space)) {
    return 3
  }
  if (roomsNamedIn(location, [{ name: space }])?.length) {
    return 2
  }
  return wholeHomePattern.test(location.trim()) && !isWetOrOutdoor(space) ? 1 : 0
}

export function nearChoices(choices: SurfaceChoice[], space: string, surface: SurfaceKey): SurfaceChoice[] {
  return choices.filter(({ location, item }) => closeness(location, space) > 0 && (surfacesNamedIn(item).length === 0 || surfacesNamedIn(item).includes(surface)))
}

export function suggestSurfaces(schedule: SurfaceSchedule): SurfaceSuggestion[] {
  return scheduleRooms(schedule)
    .filter(({ measured }) => measured)
    .flatMap(({ space, surfaces }) =>
      surfaces
        .filter(({ main }) => main.finish === null)
        .flatMap(({ surface }): SurfaceSuggestion[] => {
          const ranked = schedule.choices
            .filter(({ item }) => surfacesNamedIn(item).includes(surface))
            .map((choice) => ({ choice, fit: closeness(choice.location, space) }))
            .filter(({ fit }) => fit > 0)
            .sort((a, b) => b.fit - a.fit)
          return ranked.length > 0 ? [{ space, surface, choice: ranked[0].choice }] : []
        }),
    )
}

export function suggestionKey({ space, surface }: SurfaceSuggestion): string {
  return `${space} ${surfaceLabels[surface]}`
}

export function suggestedInputs(schedule: SurfaceSchedule, picked: SurfaceSuggestion[]): SurfaceInput[] {
  return picked.map(({ space, surface, choice }) => ({ space, surface, finishes: [{ ...readDraft(finishDraft()), selectionId: choice.id }, ...partsOf(schedule, space, surface)] }))
}
