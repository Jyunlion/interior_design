import { useState } from 'react'
import type { Need } from '../api/types.ts'
import { loadWithin } from './loadWithin.ts'
import { unsettledMusts } from './needs.ts'
import { needsApi } from '../api/clientLists.ts'
import { errorMessage } from '../api/request.ts'

export type NeedsGate = {
  shown: boolean
  asked: number
  open: Need[]
  error: string
  checking: boolean
  failed: boolean
  guard: (send: () => void) => Promise<void>
  plan: (id: number) => Promise<void>
  close: () => void
}

export function useNeedsGate(caseId: number): NeedsGate {
  const [open, setOpen] = useState<Need[]>([])
  const [shown, setShown] = useState(false)
  const [asked, setAsked] = useState(0)
  const [error, setError] = useState('')
  const [checking, setChecking] = useState(false)
  const [failed, setFailed] = useState(false)

  async function guard(send: () => void) {
    setChecking(true)
    setFailed(false)
    const listed = await loadWithin(() => needsApi.list(caseId)).catch(() => null)
    setChecking(false)
    setError('')
    if (!listed) {
      setShown(false)
      setFailed(true)
      return
    }
    const found = unsettledMusts(listed.needs ?? [])
    setOpen(found)
    setShown(found.length > 0)
    setAsked((times) => times + 1)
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

  function close() {
    setShown(false)
    setFailed(false)
  }

  return { shown, asked, open, error, checking, failed, guard, plan, close }
}
