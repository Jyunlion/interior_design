import { useEffect, useState } from 'react'
import { api } from '../../api/client.ts'
import type { ConcealedPhotoGroup } from '../../api/types.ts'

export function useConcealedPhotos(caseId: number): ConcealedPhotoGroup[] {
  const [groups, setGroups] = useState<ConcealedPhotoGroup[]>([])
  useEffect(() => {
    api
      .concealedPhotos(caseId)
      .then(setGroups)
      .catch(() => setGroups([]))
  }, [caseId])
  return groups
}
