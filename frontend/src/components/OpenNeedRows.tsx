import type { Need } from '../api/types.ts'
import { needTitle, planAction } from '../lib/needs.ts'
import '../styles/needs.css'

function OpenNeedRows({ open, onPlan }: { open: Need[]; onPlan: (id: number) => Promise<void> }) {
  return (
    <ul className="need-gate">
      {open.map((need) => (
        <li key={need.id}>
          <span>
            {needTitle(need)}
            {need.landings && '（接的東西刪掉了）'}
          </span>
          <button type="button" className="button button--secondary button--small" aria-label={`${planAction(need)}：${needTitle(need)}`} onClick={() => void onPlan(need.id)}>
            {planAction(need)}
          </button>
        </li>
      ))}
    </ul>
  )
}

export default OpenNeedRows
