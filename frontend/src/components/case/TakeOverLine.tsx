import type { CrewTakeOver } from '../../api/types.ts'
import { crewIssuesAnchor } from '../../lib/casePlaces.ts'
import { formatShortDateTime } from '../../lib/format.ts'
import { stillWrong, takeOverResult } from '../../lib/takeOver.ts'
import '../../styles/take-over-line.css'

function TakeOverLine({ taken }: { taken: CrewTakeOver }) {
  const reported = taken.issueId !== undefined && !taken.withdrawn
  return (
    <details className="take-over-line">
      <summary>
        {formatShortDateTime(taken.at)} 接手{taken.afterTrade}，<span className={stillWrong(taken) ? 'text-warning' : undefined}>{takeOverResult(taken)}</span>
      </summary>
      <p>{taken.by}看過：</p>
      <ul>
        {taken.lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      {reported && <a href={`#${crewIssuesAnchor}`}>看回報的問題 ›</a>}
    </details>
  )
}

export default TakeOverLine
