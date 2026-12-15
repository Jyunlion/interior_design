import { useEffect, useState } from 'react'
import { api } from '../api/client.ts'
import type { Studio } from '../api/types.ts'
import { rememberIssuesInvoices } from './receiptNo.ts'
import { rememberTargetMargin } from './targetMargin.ts'
import { gateSkipped, skipGate, studioGaps, type StudioGateKind } from './studioProfile.ts'

export type StudioGate = {
  guard: (action: () => void) => void
  gaps: string[]
  skip: () => void
}

export function useStudioGate(kind: StudioGateKind): StudioGate {
  const [studio, setStudio] = useState<Studio | null>(null)
  const [pending, setPending] = useState<(() => void) | null>(null)

  useEffect(() => {
    api
      .getStudio()
      .then((loaded) => {
        rememberTargetMargin(loaded.targetMarginPercent)
        rememberIssuesInvoices(loaded.issuesInvoices)
        setStudio(loaded)
      })
      .catch(() => setStudio(null))
  }, [])

  function guard(action: () => void) {
    if (studio && !gateSkipped(kind) && studioGaps(studio, kind).length > 0) {
      setPending(() => action)
      return
    }
    action()
  }

  function skip() {
    skipGate(kind)
    const run = pending
    setPending(null)
    run?.()
  }

  return { guard, gaps: pending && studio ? studioGaps(studio, kind) : [], skip }
}
