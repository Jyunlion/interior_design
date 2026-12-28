import { useEffect, useState } from 'react'
import type { Case } from '../../api/types.ts'
import { settlementAlerts } from '../../lib/caseAlertSources.ts'
import type { ReportCaseAlerts } from '../../lib/caseAlerts.ts'
import { casePageApi } from '../../api/casePage.ts'

function SettlementPrompt({ caseData, onAlerts }: { caseData: Case; onAlerts: ReportCaseAlerts }) {
  const [needed, setNeeded] = useState(false)
  const eligible = caseData.acceptedAt !== null && caseData.summary.confirmedQuoteTotal > 0
  const [wasEligible, setWasEligible] = useState(eligible)
  if (wasEligible !== eligible) {
    setWasEligible(eligible)
    if (!eligible) {
      setNeeded(false)
    }
  }

  useEffect(() => {
    if (!eligible) {
      return
    }
    let active = true
    casePageApi
      .getSettlement(caseData.id)
      .then((overview) => {
        if (active) {
          setNeeded(overview.ready && overview.latest === null)
        }
      })
      .catch(() => {
        if (active) {
          setNeeded(false)
        }
      })
    return () => {
      active = false
    }
  }, [caseData, eligible])

  useEffect(() => onAlerts('settlement', settlementAlerts(caseData.id, eligible && needed)), [caseData.id, eligible, needed, onAlerts])

  return null
}

export default SettlementPrompt
