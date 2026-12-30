import { useSearchParams } from 'react-router'
import { yearChoices } from '../lib/reportPeriods.ts'
import PeriodStepper from './PeriodStepper.tsx'

function ReportYearSelect({ year, today }: { year: string; today: string }) {
  const [, setSearchParams] = useSearchParams()
  return <PeriodStepper label="年度" unit="年" value={year} newestFirst={yearChoices(today, year)} onChange={(picked) => setSearchParams({ year: picked }, { replace: true })} />
}

export default ReportYearSelect
