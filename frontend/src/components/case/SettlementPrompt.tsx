import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api } from '../../api/client.ts'
import type { Case } from '../../api/types.ts'

function SettlementPrompt({ caseData }: { caseData: Case }) {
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
    api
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

  if (!eligible || !needed) {
    return null
  }
  return (
    <div className="notice notice--action" role="status">
      <span>驗收已簽，可以產生結算單了</span>
      <Link className="button button--primary button--small" to={`/cases/${caseData.id}/settlement`}>
        產生結算單
      </Link>
    </div>
  )
}

export default SettlementPrompt
