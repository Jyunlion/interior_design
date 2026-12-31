import { useState } from 'react'
import type { CrewIssueInput, ShareCrew, ShareTakeOver, ShareView } from '../../api/types.ts'
import { crewShareApi } from '../../api/crewShare.ts'
import { ApiError, errorMessage } from '../../api/request.ts'
import { takeOverSituations } from '../../lib/crewIssues.ts'
import { asksTakeOver, takeOverAnswerText } from '../../lib/takeOver.ts'
import { useReloadWhenChanged } from '../../lib/sharedPage.ts'
import { missingNameError, useSignerField } from '../../lib/signerName.ts'
import ErrorText from '../ErrorText.tsx'
import { IssueForm, issuesTitleId } from './CrewIssues.tsx'
import FoldLink from './FoldLink.tsx'
import CrewIcon from './CrewIcon.tsx'
import ShareFold from './ShareFold.tsx'
import SignerNameField from './SignerNameField.tsx'
import type { UpdateProps } from './updateProps.ts'
import '../../styles/crew-take-over.css'

const titleId = 'crew-take-over-title'
const title = '開工前先看一眼'
const arrivedWords = '✓ 已告訴設計師你到了，都沒問題'
const refreshed = '要看的地方剛剛改過，已更新成最新的，請再看一次'

function Checks({ takeOver }: { takeOver: ShareTakeOver }) {
  return (
    <ul className="crew-take-over__checks">
      {takeOver.lines.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  )
}

type Props = UpdateProps & { crew: Pick<ShareCrew, 'startsOn' | 'takeOver'>; today: string; main: boolean }

function Answered({ takeOver, today, onProblem }: { takeOver: ShareTakeOver; today: string; onProblem?: () => void }) {
  const { answer } = takeOver
  if (!answer) {
    return null
  }
  const waiting = answer.reported && !answer.withdrawn && answer.outcome !== 'fixed' && answer.outcome !== 'handled'
  return (
    <div className="crew-take-over__answer">
      <p className={`notice ${waiting ? '' : 'notice--done'}`} role="status">
        {takeOverAnswerText(takeOver.afterTrade, answer, today)}
        {waiting && !answer.outcome && (
          <>
            ，回覆會出現在 <FoldLink to={issuesTitleId}>「現場問題」</FoldLink>
          </>
        )}
      </p>
      {onProblem && (!answer.reported || answer.withdrawn) && (
        <button type="button" className="button button--quiet button--small no-print" onClick={onProblem}>
          按錯了，有問題
        </button>
      )}
    </div>
  )
}

function CrewTakeOver({ token, crew, today, main, onUpdated }: Props) {
  const [reporting, setReporting] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const signer = useSignerField()
  const reloadWhenChanged = useReloadWhenChanged()
  const { takeOver } = crew
  if (!takeOver) {
    return null
  }
  const { seen } = takeOver

  async function send(input: CrewIssueInput, fine = false): Promise<ShareView> {
    try {
      return await crewShareApi.takeOverSite(token, { ...input, fine, seen })
    } catch (failure) {
      if (await reloadWhenChanged(failure)) {
        throw new ApiError(409, 'content_changed', refreshed)
      }
      throw failure
    }
  }

  const arriving = crew.startsOn === today
  const ahead = crew.startsOn > today

  async function sayFine() {
    const name = signer.name.trim()
    if (!name) {
      setError(missingNameError(signer))
      return
    }
    setBusy(true)
    try {
      const view = await send({ name, description: '', waiting: false, photoIds: [] }, true)
      signer.remember(name)
      setError('')
      onUpdated(view, arriving ? arrivedWords : undefined)
    } catch (failure) {
      setError(errorMessage(failure))
    }
    setBusy(false)
  }

  if (takeOver.answer && !reporting) {
    return <Answered takeOver={takeOver} today={today} onProblem={arriving ? () => setReporting(true) : undefined} />
  }
  const answers = reporting ? (
    <IssueForm token={token} onUpdated={onUpdated} onClose={() => setReporting(false)} situations={takeOverSituations} placeholder={`例：${takeOver.afterTrade}做好的地方，門邊有一條縫`} send={(input) => send(input)} />
  ) : ahead ? (
    <button type="button" className="button button--secondary button--block no-print" onClick={() => setReporting(true)}>
      先去看過，有問題拍照回報
    </button>
  ) : (
    <>
      <SignerNameField field={signer} />
      <ErrorText message={error} />
      <div className="crew-take-over__buttons no-print">
        <button type="button" className={`button ${main ? 'button--primary button--large' : 'button--secondary'} button--block`} disabled={busy} onClick={() => void sayFine()}>
          {arriving ? '我到了，都沒問題' : '都沒問題'}
        </button>
        <button type="button" className="button button--secondary button--block" disabled={busy} onClick={() => setReporting(true)}>
          有問題，拍照回報
        </button>
      </div>
      <p className="hint">留個紀錄，以後才分得清是誰弄的。沒按也可以開工。</p>
    </>
  )
  const body = (
    <>
      <p>
        前一個工種：<strong>{takeOver.afterTrade}</strong>
      </p>
      <Checks takeOver={takeOver} />
      {answers}
    </>
  )
  if (!arriving) {
    return (
      <ShareFold icon={<CrewIcon shape="look" />} id={titleId} title={title} meta={ahead ? '明天' : asksTakeOver(crew) ? '還沒回覆' : undefined} className="crew-take-over">
        {body}
      </ShareFold>
    )
  }
  return (
    <section className="card stack crew-take-over" aria-labelledby={titleId}>
      <h2 id={titleId}>{title}</h2>
      {body}
    </section>
  )
}

export default CrewTakeOver
