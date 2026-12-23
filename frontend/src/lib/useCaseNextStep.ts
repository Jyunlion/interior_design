import { useEffect, useState } from 'react'
import { api } from '../api/client.ts'
import type { Case } from '../api/types.ts'
import { type NextStep, nextStepAfterSigning } from './caseNextStep.ts'

export function useCaseNextStep({ id, summary, archivedAt, acceptedAt }: Case, confirmed: boolean): NextStep | null {
  const [step, setStep] = useState<NextStep | null>(null)
  const due = (summary?.billingReady ?? 0) + (summary?.retentionDue ?? 0)
  const wanted = !archivedAt && (confirmed || due > 0)
  const accepted = Boolean(acceptedAt)

  useEffect(() => {
    if (!wanted) {
      return
    }
    let active = true
    Promise.all([api.listPayments(id), api.listCaseSchedule(id)])
      .then(([payments, crews]) => active && setStep(nextStepAfterSigning({ caseId: id, payments, confirmed, accepted, scheduled: crews.length > 0 })))
      .catch(() => active && setStep(null))
    return () => {
      active = false
    }
  }, [id, wanted, confirmed, accepted, due])

  return wanted ? step : null
}
