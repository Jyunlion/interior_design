import type { CrewAssignment, VisitLeave } from '../../api/types.ts'
import { leaveRecordText } from '../../lib/leaveSite.ts'
import TakeOverLine from './TakeOverLine.tsx'
import '../../styles/take-over-line.css'

function LeaveLines({ leaves: [latest, ...earlier] }: { leaves: VisitLeave[] }) {
  if (earlier.length === 0) {
    return <p className="take-over-line">{leaveRecordText(latest)}</p>
  }
  return (
    <details className="take-over-line">
      <summary>{leaveRecordText(latest)}</summary>
      <ul>
        {earlier.map((leave) => (
          <li key={leave.workOn}>{leaveRecordText(leave)}</li>
        ))}
      </ul>
    </details>
  )
}

function VisitRecords({ visit: { takeOver, leaves } }: { visit: Pick<CrewAssignment, 'takeOver' | 'leaves'> }) {
  return (
    <>
      {takeOver && <TakeOverLine taken={takeOver} />}
      {leaves && <LeaveLines leaves={leaves} />}
    </>
  )
}

export default VisitRecords
