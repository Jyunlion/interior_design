import { useEffect, useRef } from 'react'
import type { Case, KeyHolder } from '../../api/types.ts'
import { formatNearDateTime } from '../../lib/format.ts'
import { itemsText, receivedLabel, waitingText, type KeyCrew, type WaitingHandover } from '../../lib/keyHandovers.ts'
import { bringIntoView, scrollBehavior } from '../../lib/reveal.ts'
import { holderName } from '../../lib/siteKeys.ts'
import HandoverMessages from './HandoverMessages.tsx'

type Props = {
  caseData: Case
  handover: WaitingHandover
  crewOf: (holder: KeyHolder) => KeyCrew
  open: boolean
  busy: boolean
  locked: boolean
  onOpen: (open: boolean) => void
  onReceived: () => void
  onCancel: () => void
}

function WaitingHandoverCard({ caseData, handover, crewOf, open, busy, locked, onOpen, onReceived, onCancel }: Props) {
  const { from, to, items, preparedAt } = handover
  const panel = useRef<HTMLDivElement>(null)
  const what = itemsText(items)
  const about = `${what}（${holderName(from)} → ${holderName(to)}）`

  useEffect(() => {
    if (open && panel.current) {
      bringIntoView(panel.current, 'start', scrollBehavior())
    }
  }, [open, what])

  return (
    <div ref={panel} className="key-waiting" role="group" aria-label={`約好的交接：${about}`}>
      <p className="key-waiting__text">
        <strong>{waitingText(to)}</strong>
        <span>{about}</span>
        <span className="muted">{formatNearDateTime(preparedAt)} 約好</span>
      </p>
      {!locked && (
        <div className="button-row">
          <button type="button" className="button button--primary button--small" disabled={busy} onClick={onReceived}>
            {receivedLabel(to)}
          </button>
          <button type="button" className="button button--secondary button--small" aria-expanded={open} onClick={() => onOpen(!open)}>
            {open ? '收起訊息' : 'LINE 訊息'}
          </button>
          <button type="button" className="button button--quiet button--small" disabled={busy} onClick={onCancel}>
            不拿了
          </button>
        </div>
      )}
      {open && !locked && <HandoverMessages caseData={caseData} handover={handover} crewOf={crewOf} />}
    </div>
  )
}

export default WaitingHandoverCard
