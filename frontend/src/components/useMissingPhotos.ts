import { useState } from 'react'
import { api, errorMessage } from '../api/client.ts'
import type { MissingPhotoItem } from '../api/types.ts'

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
      await api.askCrewForPhotosAgain(crewId)
      setToken((await api.crewAssignmentLink(crewId)).token)
      onAsked?.()
    })

  const waiveAll = (onWaived: () => void) =>
    attempt(async () => {
      for (const item of items) {
        await api.setPhotoItemWaived(item.id, true)
      }
      onWaived()
    })

  return { token, busy, error, askCrew, waiveAll, close: () => setToken('') }
}
