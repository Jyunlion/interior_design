import type { CrewPinChange, EarlierPins, PlanPin, PlanPinKind } from '../api/types.ts'
import { distance, type Point } from './planView.ts'

export type SheetDot = Point & { key: string; pinId: number; kind: PlanPinKind; look: 'plain' | 'before' | 'after' }

export type CompareView = 'old' | 'split' | 'new'

const manyPins = 6

export const needsKinds = (marks: PlanPin[]) => marks.length > manyPins

export function dotsOf(marks: PlanPin[], hidden: PlanPinKind[]): SheetDot[] {
  return marks.filter(({ kind }) => !hidden.includes(kind)).map(({ id, kind, x, y }) => ({ key: String(id), pinId: id, kind, x, y, look: 'plain' }))
}

export function changedDots({ changes, marks: before }: EarlierPins, now: PlanPin[], view: CompareView): SheetDot[] {
  return changes.flatMap(({ pinId, kind, change }) => {
    const old = change === 'added' || view === 'new' ? undefined : before.find(({ id }) => id === pinId)
    const current = change === 'removed' || view === 'old' ? undefined : now.find(({ id }) => id === pinId)
    const dots: SheetDot[] = []
    if (old && (change !== 'relinked' || !current)) {
      dots.push({ key: `${pinId}-before`, pinId, kind, x: old.x, y: old.y, look: 'before' })
    }
    if (current) {
      dots.push({ key: `${pinId}-after`, pinId, kind, x: current.x, y: current.y, look: 'after' })
    }
    return dots
  })
}

export const changeName = ({ space, title }: Pick<CrewPinChange, 'space' | 'title'>) => [space, title].filter(Boolean).join(' ')

export function dotsNear(dots: SheetDot[], at: Point, onStage: (point: Point) => Point, reach: number, crowd: number): SheetDot[] {
  const away = dots.map((dot) => ({ dot, place: onStage(dot) })).map(({ dot, place }) => ({ dot, place, off: distance(place, at) }))
  const nearest = away.filter(({ off }) => off <= reach).sort((a, b) => a.off - b.off)[0]
  return nearest ? away.filter(({ place }) => distance(place, nearest.place) < crowd).sort((a, b) => a.off - b.off).map(({ dot }) => dot) : []
}

export function pinsMatchPicture(isPdf: boolean, shownPage: number, plan: { page?: number }): boolean {
  return !isPdf || shownPage === (plan.page || 1)
}
