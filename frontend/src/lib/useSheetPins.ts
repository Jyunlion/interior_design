import { useState } from 'react'
import { plansApi } from '../api/plans.ts'
import type { DrawingPlan, EarlierPins } from '../api/types.ts'
import { useFreshLoad } from './useFreshLoad.ts'

export type SheetPlan = { plan?: DrawingPlan; failed: boolean; reload: () => void }

export function useSheetPlan(caseId: number, groupId: number): SheetPlan {
  const [plans, setPlans] = useState<Record<number, DrawingPlan>>({})
  const [failedGroup, setFailedGroup] = useState(0)
  const { load } = useFreshLoad(
    `${caseId}-${groupId}`,
    () => plansApi.plan(caseId, groupId),
    (plan) => {
      setFailedGroup(0)
      setPlans((current) => ({ ...current, [plan.groupId]: plan }))
    },
    () => setFailedGroup(groupId),
  )
  return { plan: plans[groupId], failed: failedGroup === groupId, reload: () => void load() }
}

export function useEarlierPins(documentId: number): { pins?: EarlierPins; failed: boolean; retry: () => void } {
  const [loaded, setLoaded] = useState<{ documentId: number; pins?: EarlierPins }>({ documentId: 0 })
  const { load } = useFreshLoad(
    documentId,
    async () => (documentId ? await plansApi.earlierPins(documentId) : undefined),
    (pins) => setLoaded({ documentId, pins }),
    () => setLoaded({ documentId }),
  )
  const current = loaded.documentId === documentId ? loaded : undefined
  return { pins: current?.pins, failed: Boolean(documentId && current && !current.pins), retry: () => void load() }
}
