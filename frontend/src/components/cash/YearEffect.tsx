import { Link } from 'react-router'
import { yearGoalApi } from '../../api/yearGoal.ts'
import type { NextCase } from '../../lib/nextCase.ts'
import { useLoaded } from '../../lib/useLoaded.ts'
import { yearEffectText, yearGoalPath } from '../../lib/yearGoal.ts'

function YearEffect({ plan }: { plan: NextCase }) {
  const { value: year } = useLoaded('year-goal', yearGoalApi.get)
  if (!year) {
    return null
  }
  return (
    <p className="next-case__year">
      {yearEffectText(year, plan)}{' '}
      <Link to={yearGoalPath} state={{ back: '/money/cash-flow' }}>
        今年賺到哪了 ›
      </Link>
    </p>
  )
}

export default YearEffect
