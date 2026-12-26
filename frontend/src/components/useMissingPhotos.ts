import { useState } from 'react'
import type { MissingPhotoItem } from '../api/types.ts'
import { casePageApi } from '../api/casePage.ts'
import { visitsApi } from '../api/visits.ts'
import { errorMessage } from '../api/request.ts'

export function useMissingPhotos(crewId: number, items: MissingPhotoItem[]) {
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function attempt(work: () => Promise<void>) {
    setBusy(true)
    try {
      await work()
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
    setBusy(false)
  }

  const askCrew = (onAsked?: () => void) =>
    attempt(async () => {
      await visitsApi.askCrewForPhotosAgain(crewId)
      setToken((await casePageApi.crewAssignmentLink(crewId)).token)
      onAsked?.()
    })

  const waiveAll = (onWaived: () => void) =>
    attempt(async () => {
      for (const item of items) {
        await visitsApi.setPhotoItemWaived(item.id, true)
      }
      onWaived()
    })

  return { token, busy, error, askCrew, waiveAll, close: () => setToken('') }
}
