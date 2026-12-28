import { useState } from 'react'
import { Link } from 'react-router'
import { drawingSetApi } from '../../api/drawingSet.ts'
import { errorMessage } from '../../api/request.ts'
import type { DrawingSet, DrawingSetSheet } from '../../api/types.ts'
import type { DocumentGroup } from '../../lib/documents.ts'
import { setCounts } from '../../lib/drawingSet.ts'
import { foldRows } from '../../lib/foldRows.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { drawingsOnLineLabel } from '../../lib/readinessGaps.ts'
import ErrorText from '../ErrorText.tsx'
import MoreRows from '../MoreRows.tsx'
import UndoNotice from '../UndoNotice.tsx'
import MissingSheet from './MissingSheet.tsx'
import SettledSheet from './SettledSheet.tsx'
import '../../styles/drawing-set.css'
import '../../styles/list-cards.css'

const shownMissing = 3

type Props = { caseId: number; set: DrawingSet; groups: DocumentGroup[]; onSet: (set: DrawingSet) => void; onUploaded: () => void; onReminder?: () => void }

function DrawingSetCheck({ caseId, set, groups, onSet, onUploaded, onReminder }: Props) {
  const [open, setOpen] = useState(false)
  const [skippedNow, setSkippedNow] = useState<DrawingSetSheet | null>(null)
  const [skips, setSkips] = useState(0)
  const [error, setError] = useState('')
  const today = todayInTaipei()
  const { missing, settled, skipped } = setCounts(set)
  const { first, hidden } = foldRows(missing, shownMissing)
  const drawings = groups.filter(({ latest }) => latest.category === 'drawing')

  if (!set.hasTrades) {
    return (
      <p className="drawing-set__empty">
        <Link to={`/cases/${caseId}?tab=quotes`}>做好報價</Link>或<Link to={`/cases/${caseId}?tab=schedule`}>排好工班</Link>，這裡就會列出每個工種進場前要有哪些圖。
      </p>
    )
  }
  if (set.sheets.length === 0) {
    return null
  }

  async function skip(sheet: DrawingSetSheet, wanted: boolean) {
    onSet(await drawingSetApi.skip(caseId, { kind: sheet.kind, skipped: wanted }))
    setSkippedNow(wanted ? sheet : null)
    setSkips((count) => count + Number(wanted))
  }

  async function attempt(work: () => Promise<unknown>) {
    try {
      await work()
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  const remind = (off: boolean) => attempt(async () => {
    onSet(await drawingSetApi.remind(caseId, { off }))
    onReminder?.()
  })

  const pick = async (sheet: DrawingSetSheet, groupId: number, is: boolean) => onSet(await drawingSetApi.pick(caseId, { kind: sheet.kind, groupId, is }))

  const rest = [settled.length > 0 && `${missing.length > 0 ? '已經有的' : '都有了'} ${settled.length} 張`, skipped.length > 0 && `不需要 ${skipped.length} 張`].filter(Boolean).join('・')

  return (
    <section className="drawing-set" aria-label="師傅進場前要有的圖">
      <h3>
        師傅進場前要有的圖
        {missing.length > 0 && <span className="drawing-set__count">還缺 {missing.length} 張</span>}
      </h3>
      {missing.length > 0 && (
        <ul className="group">
          {(open ? missing : first).map((sheet) => (
            <MissingSheet key={sheet.kind} caseId={caseId} sheet={sheet} drawings={drawings} today={today} onUploaded={onUploaded} onPick={(groupId) => pick(sheet, groupId, true)} onSkip={() => skip(sheet, true)} />
          ))}
          <MoreRows hidden={hidden} open={open} unit="張" onToggle={() => setOpen(!open)} />
        </ul>
      )}
      <UndoNotice removal={{ removedLabel: skippedNow?.name ?? '', removals: skips, done: '這案不需要', undo: () => skippedNow && void attempt(() => skip(skippedNow, false)) }} />
      {set.reminderOff ? (
        <p className="drawing-set__reminder">
          <span>這案的圖用 LINE 傳，不提醒缺圖</span>
          <button type="button" className="button button--secondary button--small" onClick={() => void remind(false)}>
            恢復提醒
          </button>
        </p>
      ) : (
        missing.length > 0 && (
          <button type="button" className="button button--quiet button--small" onClick={() => void remind(true)}>
            {drawingsOnLineLabel}
          </button>
        )
      )}
      <ErrorText message={error} />
      {rest && (
        <details className="fold-list drawing-set__rest">
          <summary>
            <span>
              {missing.length === 0 && settled.length > 0 && (
                <span className="set-sheet__tick" aria-hidden="true">
                  ✓
                </span>
              )}
              {rest}
            </span>
          </summary>
          {settled.length > 0 && (
            <ul className="group">
              {settled.map((sheet) => (
                <SettledSheet key={sheet.kind} caseId={caseId} sheet={sheet} groups={groups} today={today} onNotThis={(groupId) => void attempt(() => pick(sheet, groupId, false))} />
              ))}
            </ul>
          )}
          {skipped.length > 0 && (
            <div className="drawing-set__skipped">
              <span className="muted">這案不需要，點了加回來：</span>
              {skipped.map((sheet) => (
                <button key={sheet.kind} type="button" className="chip-link" onClick={() => void attempt(() => skip(sheet, false))}>
                  ＋ {sheet.name}
                </button>
              ))}
            </div>
          )}
        </details>
      )}
    </section>
  )
}

export default DrawingSetCheck
