import Money from './Money.tsx'

type Props = { period: string; total: number; after: number }

function StudioCostSummary({ period, total, after }: Props) {
  if (total === 0) {
    return null
  }
  return (
    <>
      <div>
        <dt>{period}工作室開銷</dt>
        <dd>
          <Money amount={total} />
        </dd>
      </div>
      <div className="report-summary__total">
        <dt>扣掉工作室開銷後</dt>
        <dd className={after < 0 ? 'text-danger' : undefined}>
          <Money amount={after} />
        </dd>
      </div>
    </>
  )
}

export default StudioCostSummary
