import { type ReactNode, useId, useState } from 'react'
import type { ShareLeave } from '../../api/types.ts'
import { errorMessage } from '../../api/request.ts'
import { headingHome, leaveAnswerText, leaveChoices, leaveTitle } from '../../lib/leaveSite.ts'
import { useReloadWhenChanged } from '../../lib/sharedPage.ts'
import ErrorText from '../ErrorText.tsx'
import '../../styles/leave-check.css'

const refreshed = '要看的剛剛改過，已更新成最新的，請再看一次'

type Props = { leave: ShareLeave; main: boolean; done?: boolean; bare?: boolean; signer?: ReactNode; onLeave: (last: boolean) => Promise<void> }

function Lines({ lines }: { lines: string[] }) {
  return (
    <ul className="leave-check__lines">
      {lines.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  )
}

function LeaveCheck({ leave, main, done = false, bare = false, signer, onLeave }: Props) {
  const titleId = useId()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const reloadWhenChanged = useReloadWhenChanged()
  const { lines, lastLines, alone, answer } = leave

  async function choose(last: boolean) {
    setBusy(true)
    setError('')
    try {
      await onLeave(last)
    } catch (failure) {
      setError((await reloadWhenChanged(failure)) ? refreshed : errorMessage(failure))
    }
    setBusy(false)
  }

  if (answer) {
    return (
      <div className="leave-check__answer">
        <p className="notice notice--done" role="status">
          {leaveAnswerText(answer)}
        </p>
        {!answer.last && lastLines.length > 0 && (
          <button type="button" className="button button--secondary button--block leave-check__later no-print" disabled={busy} onClick={() => void choose(true)}>
            後來是我最後走，{lastLines.join('、')}
          </button>
        )}
        <ErrorText message={error} />
      </div>
    )
  }
  if (!done && !headingHome()) {
    return <p className="hint">離開工地前，請再打開這一頁看一下水、電、門。</p>
  }
  const choices = leaveChoices(leave)
  const button = ({ last, label }: (typeof choices)[number], strong: boolean) => (
    <button key={label} type="button" className={`button ${strong ? 'button--primary button--large' : 'button--secondary'} button--block no-print`} disabled={busy} onClick={() => void choose(last)}>
      {label}
    </button>
  )
  const asked = (
    <>
      <Lines lines={alone ? [...lines, ...lastLines] : lines} />
      {signer}
      <ErrorText message={error} />
      {choices.length > 1 && button(choices[0], main)}
      {!alone && lastLines.length > 0 && (
        <>
          <p>最後離開的人還要：</p>
          <Lines lines={lastLines} />
        </>
      )}
      {button(choices[choices.length - 1], main && choices.length === 1)}
    </>
  )
  return bare ? (
    <div className="stack leave-check">{asked}</div>
  ) : (
    <section className="card stack leave-check" aria-labelledby={titleId}>
      <h2 id={titleId}>{leaveTitle}</h2>
      {asked}
    </section>
  )
}

export default LeaveCheck
