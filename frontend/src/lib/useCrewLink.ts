import { useState } from 'react'
import { errorMessage } from '../api/request.ts'

type Actions = { make: () => Promise<unknown>; revoke: () => Promise<unknown>; onChanged: () => void }

export function useCrewLink({ make, revoke, onChanged }: Actions) {
  const [created, setCreated] = useState(false)
  const [busy, setBusy] = useState(false)
  const [confirmingRenew, setConfirmingRenew] = useState(false)
  const [error, setError] = useState('')

  async function run(action: () => Promise<unknown>) {
    setBusy(true)
    try {
      await action()
      setError('')
      setConfirmingRenew(false)
      onChanged()
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return {
    created,
    busy,
    error,
    confirmingRenew,
    setConfirmingRenew,
    create() {
      setCreated(true)
      void run(make)
    },
    renew: () => run(make),
    revoke: () => run(revoke),
  }
}

export type CrewLink = ReturnType<typeof useCrewLink>
