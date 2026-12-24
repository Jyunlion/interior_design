import type { FirstMeeting } from '../api/types.ts'
import { styleConclusion } from '../lib/clientTaste.ts'

function ClientStyles({ meeting }: { meeting: FirstMeeting }) {
  const conclusion = styleConclusion(meeting)
  return (
    conclusion && (
      <p className="inspiration-likes">
        {conclusion.text}
        <br />
        <span className="muted">{conclusion.source}</span>
      </p>
    )
  )
}

export default ClientStyles
