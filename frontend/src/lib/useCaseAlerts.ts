import { useCallback, useMemo, useState } from 'react'
import type { Case } from '../api/types.ts'
import { mergeCaseAlerts, type ReportedAlerts } from './caseAlertSources.ts'
import type { CaseAlert, CaseSection, ReportCaseAlerts } from './caseAlerts.ts'
import { combineLines } from './caseAlertLines.ts'
import { caseSummaryAlerts } from './caseSummaryAlerts.ts'
import { todayInTaipei } from './format.ts'

type CaseAlertsState = { alerts: CaseAlert[]; report: ReportCaseAlerts; hasContent: (section: CaseSection) => boolean }

export function useCaseAlerts(caseData: Case | null): CaseAlertsState {
  const [reported, setReported] = useState<ReportedAlerts>({})
  const report = useCallback<ReportCaseAlerts>((source, alerts) => {
    setReported((current) => (alerts.length === 0 && !current[source]?.length ? current : { ...current, [source]: alerts }))
  }, [])
  const alerts = useMemo(() => {
    if (!caseData) {
      return []
    }
    const today = todayInTaipei()
    return combineLines(mergeCaseAlerts(caseSummaryAlerts(caseData, today), reported), today)
  }, [caseData, reported])
  const hasContent = (section: CaseSection) =>
    Boolean(reported[section]?.length) || alerts.some(({ opens }) => 'section' in opens && opens.section === section)
  return { alerts, report, hasContent }
}
