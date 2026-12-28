import { Link } from 'react-router'
import type { WrapUpCrewFix } from '../../api/types.ts'
import { crewIssuesPath } from '../../lib/casePlaces.ts'
import { fixerName } from '../../lib/crewFixes.ts'
import { fixDetail } from '../../lib/wrapUp.ts'

function FixesAwaited({ fixes, today }: { fixes: WrapUpCrewFix[]; today: string }) {
  return (
    fixes.length > 0 && (
      <section className="wrap-group" aria-label="等師傅回來改">
        <h2>等師傅回來改</h2>
        <ul className="group">
          {fixes.map((fix) => (
            <li key={fix.issueId} className="wrap-row wrap-row--settled">
              <p>
                <Link to={crewIssuesPath(fix.caseId)}>等{fixerName(fix)}回來改</Link>
                <span className="muted">{fixDetail(fix, today)}</span>
              </p>
            </li>
          ))}
        </ul>
      </section>
    )
  )
}

export default FixesAwaited
