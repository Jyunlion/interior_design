import { useState } from 'react'
import { errorMessage, needsApi } from '../api/client.ts'
import type { Need } from '../api/types.ts'
import { unsettledMusts } from './needs.ts'

export type NeedsGate = {
  shown: boolean
  open: Need[]
  error: string
  checking: boolean
  guard: (send: () => void) => Promise<void>
  plan: (id: number) => Promise<void>
  close: () => void
}

export function useNeedsGate(caseId: number): NeedsGate {
  const [open, setOpen] = useState<Need[]>([])
  const [shown, setShown] = useState(false)
  const [error, setError] = useState('')
  const [checking, setChecking] = useState(false)

  async function guard(send: () => void) {
    setChecking(true)
    const found = await needsApi
      .list(caseId)
      .then((list) => unsettledMusts(list.needs))
      .catch(() => [])
    setChecking(false)
    setError('')
    setOpen(found)
    setShown(found.length > 0)
    if (found.length === 0) {
      send()
    }
  }

  async function plan(id: number) {
    try {
      setOpen(unsettledMusts((await needsApi.setStatus(id, { status: 'planned', reason: '' })).needs))
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  return { shown, open, error, checking, guard, plan, close: () => setShown(false) }
}
