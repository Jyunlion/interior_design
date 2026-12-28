import { useEffect, useState } from 'react'
import { needsApi } from '../api/clientLists.ts'

export function useNeedSpaces(caseId: number, editing: boolean): string[] {
  const [spaces, setSpaces] = useState<string[]>([])

  useEffect(() => {
    if (!caseId || !editing) {
      return
    }
    needsApi
      .list(caseId)
      .then((list) => setSpaces((list.needs ?? []).map((need) => need.space)))
      .catch(() => undefined)
  }, [caseId, editing])

  return spaces
}
