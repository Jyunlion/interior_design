import { useEffect, useState } from 'react'
import { selectionsApi } from '../api/selections.ts'
import type { SelectionDecision, SelectionInput } from '../api/types.ts'

const typingPauseMs = 300

type Planned = Pick<SelectionInput, 'location' | 'item' | 'spec' | 'trade'>

export function useDecisionPreview(caseId: number, { location, item, spec, trade }: Planned, leadDays: number | undefined, enabled: boolean): SelectionDecision | null {
  const [decision, setDecision] = useState<SelectionDecision | null>(null)
  const asked = enabled && item.trim() !== ''

  useEffect(() => {
    if (!asked) {
      return
    }
    let active = true
    const timer = window.setTimeout(() => {
      selectionsApi
        .previewSelectionDecision(caseId, { location, item, spec, trade }, leadDays)
        .then((found) => active && setDecision(typeof found?.by === 'string' ? found : null))
        .catch(() => active && setDecision(null))
    }, typingPauseMs)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [caseId, asked, location, item, spec, trade, leadDays])

  return asked ? decision : null
}
