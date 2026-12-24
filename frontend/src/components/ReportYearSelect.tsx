import { useSearchParams } from 'react-router'
import { annualYearOptions } from '../lib/annualSummary.ts'

function ReportYearSelect({ year, today }: { year: string; today: string }) {
  const [, setSearchParams] = useSearchParams()
  const options = annualYearOptions(today)
  return (
    <label className="field">
      <span>年度</span>
      <select className="input" value={year} onChange={(e) => setSearchParams({ year: e.target.value }, { replace: true })}>
        {!options.includes(year) && <option value={year}>{year} 年</option>}
        {options.map((option) => (
          <option key={option} value={option}>
            {option} 年
          </option>
        ))}
      </select>
    </label>
  )
}

export default ReportYearSelect
