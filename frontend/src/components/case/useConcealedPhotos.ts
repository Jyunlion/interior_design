import { useEffect, useState } from 'react'
import type { ConcealedPhotoGroup } from '../../api/types.ts'
import { casePageApi } from '../../api/casePage.ts'

export function useConcealedPhotos(caseId: number): ConcealedPhotoGroup[] {
  const [groups, setGroups] = useState<ConcealedPhotoGroup[]>([])
  useEffect(() => {
    casePageApi
      .concealedPhotos(caseId)
      .then(setGroups)
      .catch(() => setGroups([]))
  }, [caseId])
  return groups
}
