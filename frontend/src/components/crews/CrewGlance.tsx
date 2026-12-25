import type { CrewTrack } from '../../api/types.ts'
import { crewGlance } from '../../lib/crewRecord.ts'
import '../../styles/crew-record.css'

function CrewGlance({ track }: { track?: CrewTrack }) {
  const text = crewGlance(track)
  return text ? <span className="crew-glance">{text}</span> : null
}

export default CrewGlance
