import { type ReactNode, useEffect, useRef, useState } from 'react'
import type { CrewBookVisit } from '../../api/types.ts'
import { revealWhenSettled } from '../../lib/reveal.ts'
import { clashQuestion, elsewhere } from '../../lib/standIn.ts'

type Props = { name: string; busyAt: CrewBookVisit[]; caseId: number; label: string; text: string; tone: 'primary' | 'secondary'; busy: boolean; onChoose: () => void; children?: ReactNode }

function ChooseCrew({ name, busyAt, caseId, label, text, tone, busy, onChoose, children }: Props) {
  const [asking, setAsking] = useState(false)
  const clashes = elsewhere(busyAt, caseId)
  const question = useRef<HTMLDivElement>(null)

  useEffect(() => (asking && question.current ? revealWhenSettled(question.current) : undefined), [asking])

  if (asking && clashes.length > 0) {
    return (
      <div ref={question} className="notice notice--danger stand-in-clash" role="alert">
        <p>{clashQuestion(name, clashes)}還是要請他嗎？</p>
        <div className="stand-in__actions">
          <button type="button" className="button button--primary button--small" disabled={busy} onClick={onChoose}>
            照樣請{name}
          </button>
          <button type="button" className="button button--secondary button--small" onClick={() => setAsking(false)}>
            先不要
          </button>
        </div>
      </div>
    )
  }
  return (
    <div className="stand-in__actions">
      {children}
      <button type="button" className={`button button--small button--${tone}`} disabled={busy} aria-label={label} onClick={() => (clashes.length > 0 ? setAsking(true) : onChoose())}>
        {text}
      </button>
    </div>
  )
}

export default ChooseCrew
