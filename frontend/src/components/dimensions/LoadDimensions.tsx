import { useEffect, useMemo } from 'react'
import { photoDimensionsApi } from '../../api/photoDimensions.ts'
import type { Dimensions } from '../../lib/dimensionContext.ts'
import { dimensionsOf } from '../../lib/dimensionContext.ts'
import { measureDrafts, withWaiting } from '../../lib/photoDimensions.ts'
import { useWhenRecorded } from '../../lib/recorded.ts'
import { useLoaded } from '../../lib/useLoaded.ts'
import { useUnsavedDrafts } from '../../lib/useUnsavedDrafts.ts'
import { DimensionOverlay } from '../lazyOverlay.ts'
import type { FoundDimensions } from './CaseDimensions.tsx'

function LoadDimensions({ caseId, onFound }: { caseId: number; onFound: (found: FoundDimensions) => void }) {
  const { value, phase, reload } = useLoaded(`photo-dimensions:${caseId}`, () => photoDimensionsApi.listOfCase(caseId))
  useWhenRecorded(caseId, reload)
  const drafts = useUnsavedDrafts()
  const { photos, waiting } = useMemo(() => withWaiting(value, measureDrafts(drafts, caseId)), [value, drafts, caseId])
  const lines = useMemo<Dimensions>(() => {
    const drawn = dimensionsOf(photos)
    return {
      ...drawn,
      carry: async (from, to, justDrawn = false) => {
        if (justDrawn || drawn.linesOf(from).length > 0) {
          await photoDimensionsApi.copy(to, from)
          reload()
        }
      },
    }
  }, [photos, reload])

  useEffect(() => {
    onFound({ caseId, ofCase: { photos, waiting, sentByOthers: value?.sentByOthers ?? [], phase, reload }, lines })
  }, [caseId, photos, waiting, value, phase, reload, lines, onFound])

  useEffect(() => void DimensionOverlay.preload(), [])

  return null
}

export default LoadDimensions
