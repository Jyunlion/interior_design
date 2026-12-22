import { useCallback, useMemo, useState } from 'react'
import type { Case } from '../api/types.ts'
import { caseSummaryAlerts, mergeCaseAlerts } from './caseAlertSources.ts'
import type { CaseAlert, CaseAlertSource, CaseSection, ReportCaseAlerts } from './caseAlerts.ts'

type Reported = Partial<Record<CaseAlertSource, CaseAlert[]>>

type CaseAlertsState = { alerts: CaseAlert[]; report: ReportCaseAlerts; hasContent: (section: CaseSection) => boolean }

export function useCaseAlerts(caseData: Case | null): CaseAlertsState {
  const [reported, setReported] = useState<Reported>({})
  const report = useCallback<ReportCaseAlerts>((source, alerts) => {
    setReported((current) => (alerts.length === 0 && !current[source]?.length ? current : { ...current, [source]: alerts }))
  }, [])
  const alerts = useMemo(() => (caseData ? mergeCaseAlerts(caseSummaryAlerts(caseData), Object.values(reported).flat()) : []), [caseData, reported])
  const hasContent = (section: CaseSection) =>
    Boolean(reported[section]?.length) || alerts.some(({ opens }) => 'section' in opens && opens.section === section)
  return { alerts, report, hasContent }
}
