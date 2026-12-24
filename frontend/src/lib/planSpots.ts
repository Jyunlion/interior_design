import { createContext, useContext } from 'react'
import type { PlanSpots } from '../api/types.ts'

export type CasePlanSpots = PlanSpots & { caseId: number }

export const PlanSpotsContext = createContext<CasePlanSpots | null>(null)

export const usePlanSpots = () => useContext(PlanSpotsContext)
