import { useEffect, useRef, useState } from 'react'
import { api, sharePhotoUrl } from '../../api/client.ts'
import type { ProposalReaction, ShareProposal } from '../../api/types.ts'
import { formatDateTime } from '../../lib/format.ts'
import { clearLocalProposalReply, loadLocalProposalReply, saveLocalProposalReply } from '../../lib/localDrafts.ts'
import { chosenOptionName, proposalOptionAnchor, reactionSummary, revisionCountText } from '../../lib/proposals.ts'
import { revealMessage } from '../../lib/reveal.ts'
import { useFieldError } from '../../lib/useFieldError.ts'
import ErrorText from '../ErrorText.tsx'
import ProposalBoard from '../ProposalBoard.tsx'
import ConfirmForm from './ConfirmForm.tsx'
import DocumentLink from './DocumentLink.tsx'
import FoldLink from './FoldLink.tsx'
import NextStep from './NextStep.tsx'
import type { UpdateProps } from './updateProps.ts'
import '../../styles/selections.css'

type Props = UpdateProps & { proposal: ShareProposal }

function ProposalView({ token, proposal, onUpdated }: Props) {
  const { options, superseded, latestVersion, latestToken } = proposal
  const answering = proposal.status === 'sent' && !superseded
  const [saved] = useState(() => (answering ? loadLocalProposalReply(token) : null))
  const [marks, setMarks] = useState<Record<string, ProposalReaction>>(saved?.marks ?? {})
  const [optionId, setOptionId] = useState(options.length === 1 ? options[0].id : (saved?.optionId ?? 0))
  const [comment, setComment] = useState(saved?.comment ?? '')
  const optionField = useFieldError<'option'>()
  const [submitted, setSubmitted] = useState(false)
  const answer = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (submitted) {
      revealMessage(answer.current)
    }
  }, [submitted])

  useEffect(() => {
    if (answering) {
      saveLocalProposalReply(token, { optionId, comment, marks })
    }
  }, [answering, token, optionId, comment, marks])

  function mark(itemId: number, reaction: ProposalReaction) {
    setMarks((current) => {
      const { [itemId]: previous, ...others } = current
      return previous === reaction ? others : { ...others, [itemId]: reaction }
    })
  }

  function optionPicked(): boolean {
    if (options.some((option) => option.id === optionId)) {
      return true
    }
    optionField.fail('option', '請選一個方案')
    return false
  }

  async function reply(name: string) {
    const view = await api.replyProposal(token, {
      name,
      optionId,
      comment: comment.trim(),
      reactions: Object.entries(marks).map(([itemId, reaction]) => ({ itemId: Number(itemId), reaction })),
    })
    clearLocalProposalReply(token)
    setSubmitted(true)
    return view
  }

  const marked = reactionSummary(options.map((option) => ({
    ...option,
    sections: option.sections.map((section) => ({ ...section, items: section.items.map((item) => ({ ...item, reaction: marks[item.id] ?? '' })) })),
  })))
  const chosen = chosenOptionName(proposal)

  return (
    <section className="stack">
      <div className="row">
        <h2>{proposal.title}</h2>
        <span className="badge">第 {proposal.version} 版</span>
      </div>
      {proposal.revision && <p className="muted">{revisionCountText(proposal.revision)}</p>}
      {superseded && (
        <div className="notice notice--warning stack">
          <p>這是舊版，設計師已傳新版（第 {latestVersion} 版）。</p>
          {latestToken && (
            <DocumentLink className="button button--primary button--block no-print" token={latestToken}>
              看第 {latestVersion} 版
            </DocumentLink>
          )}
        </div>
      )}
      {proposal.confirmedAt && (
        <div ref={answer} className="notice notice--done stack" role="status">
          <p>
            {proposal.confirmedBy} 已於 {formatDateTime(proposal.confirmedAt)} 選了「{chosen}」
          </p>
          {proposal.comment && <p className="pre-wrap">留言：{proposal.comment}</p>}
        </div>
      )}
      {proposal.confirmedAt && <NextStep />}
      {answering && options.length > 1 && (
        <>
          <p>共 {options.length} 個方案，看完後在最下面選一個。</p>
          <nav className="chip-row proposal-nav no-print" aria-label="跳到方案">
            {options.map((option) => (
              <FoldLink key={option.id} className="chip-link" to={proposalOptionAnchor(option)}>
                {option.name}
              </FoldLink>
            ))}
          </nav>
        </>
      )}
      <ProposalBoard options={options} photoSrc={(id) => sharePhotoUrl(token, id)} marks={marks} onMark={answering ? mark : undefined} chosenLabel="您選這個" />
      {answering && (
        <div className="stack no-print">
          <div className="card stack">
            {options.length > 1 && (
              <fieldset className="selection-choice stack" {...optionField.control('option')} tabIndex={-1}>
                <legend className="group__title">您喜歡哪一個方案？</legend>
                {options.map((option) => (
                  <label key={option.id} className={`selection-option${optionId === option.id ? ' selection-option--picked' : ''}`}>
                    <span className="checkbox">
                      <input
                        type="radio"
                        name="proposal-option"
                        checked={optionId === option.id}
                        onChange={() => {
                          setOptionId(option.id)
                          optionField.clear('option')
                        }}
                      />
                      <strong>{option.name}</strong>
                    </span>
                  </label>
                ))}
                <ErrorText message={optionField.message('option')} id={optionField.errorId('option')} />
              </fieldset>
            )}
            {marked && <p className="muted">照片：{marked}</p>}
            <label className="field">
              <span>想跟設計師說的話（選填）</span>
              <textarea className="input" rows={3} maxLength={1000} value={comment} placeholder="例：沙發想再淺一點，不要太多黑色" onChange={(e) => setComment(e.target.value)} />
            </label>
          </div>
          <ConfirmForm
            label="送出我的選擇"
            hint="送出後就不能再改；之後想調整，設計師會傳新版給您。"
            precheck={optionPicked}
            onConfirm={reply}
            onUpdated={onUpdated}
          />
        </div>
      )}
    </section>
  )
}

export default ProposalView
