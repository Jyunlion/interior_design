import { useState } from 'react'
import { groupPlaces, rememberedGrouping, rememberGrouping, type MaterialPlace, type PlaceGroup, type WallGrouping } from './materialWall.ts'

export function useWallGrouping(places: MaterialPlace[]): { by: WallGrouping; groups: PlaceGroup[]; change: (by: WallGrouping) => void } {
  const [by, setBy] = useState(rememberedGrouping)
  return {
    by,
    groups: groupPlaces(places, by),
    change: (next) => {
      rememberGrouping(next)
      setBy(next)
    },
  }
}
