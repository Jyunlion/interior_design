import { type ReactNode, useState } from 'react'
import { plansApi } from '../../api/plans.ts'
import type { PlanSpots as Spots } from '../../api/types.ts'
import { PlanSpotsContext } from '../../lib/planSpots.ts'
import { useFreshLoad } from '../../lib/useFreshLoad.ts'

type Props = { caseId: number; version?: number | object; children: ReactNode }

function PlanSpots({ caseId, version = caseId, children }: Props) {
  const [spots, setSpots] = useState<Spots | null>(null)
  useFreshLoad(version, () => plansApi.spots(caseId), (found) => setSpots(found.drawings?.length > 0 ? found : null), () => setSpots(null))
  return <PlanSpotsContext value={spots && { ...spots, caseId }}>{children}</PlanSpotsContext>
}

export default PlanSpots
