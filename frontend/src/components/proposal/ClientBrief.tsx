import type { FirstMeeting } from '../../api/types.ts'
import { notesWithoutStyles, styleConclusion } from '../../lib/clientTaste.ts'
import ClientStyles from '../ClientStyles.tsx'
import ErrorText from '../ErrorText.tsx'

type Props = { notes?: string; meeting: FirstMeeting | null; error: string }

function ClientBrief({ notes = '', meeting, error }: Props) {
  const conclusion = meeting && styleConclusion(meeting)
  const rest = conclusion ? notesWithoutStyles(notes) : notes.trim()
  if (!conclusion && !rest) {
    return null
  }
  return (
    <details className="help-fold client-brief">
      <summary>
        <span>業主需求與備註</span>
        {conclusion && <span className="client-brief__styles">{conclusion.text}</span>}
      </summary>
      <div className="stack">
        {meeting && <ClientStyles meeting={meeting} />}
        {error && <ErrorText message={`業主最新的風格沒讀到：${error}`} />}
        {rest && <p className="pre-wrap">{rest}</p>}
      </div>
    </details>
  )
}

export default ClientBrief
