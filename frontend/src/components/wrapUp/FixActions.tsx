import { useState } from 'react'
import { Link } from 'react-router'
import { casePageApi } from '../../api/casePage.ts'
import type { WrapUpCrewFix } from '../../api/types.ts'
import { visitsApi } from '../../api/visits.ts'
import { crewIssuesPath } from '../../lib/casePlaces.ts'
import { fixerName } from '../../lib/crewFixes.ts'
import { crewFixMessage, fixNote } from '../../lib/crewIssues.ts'
import { shareUrl } from '../../lib/share.ts'
import LineShareLink from '../LineShareLink.tsx'
import type { RowTools } from './WrapUpRow.tsx'

function FixActions({ fix, tools: { busy, act } }: { fix: WrapUpCrewFix; tools: RowTools }) {
  const [message, setMessage] = useState('')
  const who = fixerName(fix)

  if (fix.state === 'reported') {
    return (
      <div className="wrap-row__actions">
        <Link className="button button--secondary" to={crewIssuesPath(fix.caseId)} aria-label={`看${who}改好沒`}>
          看改好沒
        </Link>
      </div>
    )
  }

  async function prepare() {
    const { token } = await casePageApi.crewAssignmentLink(fix.assignmentId)
    setMessage(crewFixMessage({ ...fix, note: fixNote(fix.forTrade, fix.description) }, fix.caseName, fix.hasPhotos, shareUrl(token)))
  }

  async function told() {
    await visitsApi.recordCrewFixSent(fix.issueId)
    return { text: `傳給${who}了，等對方回來改` }
  }

  return (
    <div className="wrap-row__actions">
      {message ? (
        <LineShareLink className="button button--line" label={`LINE 傳給${who}`} message={message} onShared={() => act(told)}>
          {`LINE 傳給${who}`}
        </LineShareLink>
      ) : (
        <button type="button" className="button button--primary" aria-label={`準備訊息給${who}`} disabled={busy} onClick={() => act(prepare)}>
          準備訊息
        </button>
      )}
    </div>
  )
}

export default FixActions
