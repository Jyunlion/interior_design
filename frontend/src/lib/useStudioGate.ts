import { useRef, useState } from 'react'
import { api } from '../api/client.ts'
import type { Studio } from '../api/types.ts'
import { rememberIssuesInvoices } from './receiptNo.ts'
import { gateSkipped, skipGate, studioGaps, type StudioGateKind } from './studioProfile.ts'
import { rememberTargetMargin } from './targetMargin.ts'
import { useLoaded, type Needed } from './useLoaded.ts'
import { useWhenLoaded } from './useWhenLoaded.ts'

export type StudioGate = {
  kind: StudioGateKind
  guard: (action: () => void) => void
  gaps: string[]
  unasked: string[]
  dismiss: () => void
  asked: number
  skip: () => void
  needs: Needed[]
  checking: boolean
  failed: boolean
  retry: () => void
  skipCheck: () => void
}

async function loadStudio(): Promise<Studio> {
  const loaded = await api.getStudio()
  rememberTargetMargin(loaded.targetMarginPercent)
  rememberIssuesInvoices(loaded.issuesInvoices)
  return loaded
}

export function useStudioGate(kind: StudioGateKind): StudioGate {
  const studio = useLoaded('studio', loadStudio)
  const [asking, setAsking] = useState(false)
  const [asked, setAsked] = useState(0)
  const held = useRef<() => void>(() => undefined)
  const needs = gateSkipped(kind) ? [] : [studio]
  const gaps = studio.value ? studioGaps(studio.value, kind) : []

  const check = useWhenLoaded(needs, () => {
    if (!gateSkipped(kind) && gaps.length > 0) {
      setAsking(true)
      setAsked((times) => times + 1)
      return
    }
    held.current()
  })

  function guard(action: () => void) {
    if (check.waiting) {
      return
    }
    held.current = action
    setAsking(false)
    check.start()
  }

  function dismiss() {
    skipGate(kind)
    setAsking(false)
  }

  function skip() {
    dismiss()
    held.current()
  }

  return { kind, guard, gaps: asking ? gaps : [], unasked: gateSkipped(kind) ? [] : gaps, dismiss, asked, skip, needs, checking: check.waiting, failed: check.failed, retry: check.start, skipCheck: check.skip }
}
