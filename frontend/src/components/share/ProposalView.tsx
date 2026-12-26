import { type ReactNode, type Ref, useEffect, useMemo, useRef, useState } from 'react'
import type { FamilyOpinion, ProposalOption, ProposalReaction, ShareProposal, ShareView, StudioLogo } from '../../api/types.ts'
import { familyComments, likedBy, photoMarksOf, photoOpinion, proposalDifferences, proposalOpinion, toggledOpinion, whoSaid, withComment, withPhotoMarks } from '../../lib/family.ts'
import { formatDateTime } from '../../lib/format.ts'
import { clearLocalProposalReply, loadLocalProposalReply, saveLocalProposalReply } from '../../lib/localDrafts.ts'
import { changeComment, chosenText, noneFits, proposalOptionAnchor, reactionSummary, revisionCountText, shownOptionName } from '../../lib/proposals.ts'
import { coverPhoto } from '../../lib/proposalSpread.ts'
import { revealMessage } from '../../lib/reveal.ts'
import { useFamily } from '../../lib/useFamily.ts'
import { useFieldError } from '../../lib/useFieldError.ts'
import FamilyNames from '../FamilyNames.tsx'
import ProposalBoard from '../ProposalBoard.tsx'
import ProposalHero from '../ProposalHero.tsx'
import ConfirmForm from './ConfirmForm.tsx'
import DocumentLink from './DocumentLink.tsx'
import FamilyDifferences from './FamilyDifferences.tsx'
import FamilyLike from './FamilyLike.tsx'
import FamilyPanel, { familyPanel } from './FamilyPanel.tsx'
import FamilyTalk, { FamilyProblemText } from './FamilyTalk.tsx'
import FoldLink from './FoldLink.tsx'
import NextStep from './NextStep.tsx'
import ProposalSinceNote from './ProposalSinceNote.tsx'
import ProposalChoice, { type ProposalAnswer, type ProposalField } from './ProposalChoice.tsx'
import ShareTopBar from './ShareTopBar.tsx'
import type { UpdateProps } from './updateProps.ts'
import '../../styles/selections.css'
import { shareApi } from '../../api/share.ts'
import { sharePhotoUrl } from '../../api/shareUrls.ts'
import { ApiError } from '../../api/request.ts'

export type Masthead = { caseName: string; address: string; studioName?: string; logo?: StudioLogo; titleRef?: Ref<HTMLHeadingElement> }

type Props = UpdateProps & { proposal: ShareProposal; family?: FamilyOpinion[]; masthead: Masthead; children?: ReactNode }

const marksWait = 900
const familyComment = 'comment'

function ProposalView({ token, proposal, family: shared, masthead, children, onUpdated }: Props) {
  const { superseded, latestVersion, latestToken } = proposal
  const options = proposal.options.map((option) => ({ ...option, name: shownOptionName(option.name, proposal.options.length === 1) }))
  const answering = proposal.status === 'sent' && !superseded
  const [saved] = useState(() => (answering ? loadLocalProposalReply(token) : null))
  const [ownMarks, setOwnMarks] = useState<Record<string, ProposalReaction>>(saved?.marks ?? {})
  const [answer, setAnswer] = useState<ProposalAnswer>({ optionId: saved?.optionId ?? 0, reasons: saved?.reasons ?? [], comment: saved?.comment ?? '' })
  const { optionId } = answer
  const asking = optionId === noneFits
  const field = useFieldError<ProposalField>()
  const [submitted, setSubmitted] = useState(false)
  const result = useRef<HTMLDivElement>(null)
  const family = useFamily(token, proposal, shared, showLatest)
  const { member, opinions } = family
  const marks = useMemo(() => (member ? photoMarksOf(opinions, member) : ownMarks), [member, opinions, ownMarks])

  useEffect(() => {
    if (submitted) {
      revealMessage(result.current)
    }
  }, [submitted])

  useEffect(() => {
    if (answering) {
      saveLocalProposalReply(token, { ...answer, marks })
    }
  }, [answering, token, answer, marks])

  async function showLatest(failure: unknown): Promise<boolean> {
    if (!(failure instanceof ApiError) || failure.status !== 409) {
      return false
    }
    const view = (await shareApi.getShare(token)) as ShareView
    setSubmitted(true)
    onUpdated(view)
    return true
  }

  function say(next: FamilyOpinion[], place: string, delayMs = 0, as = member): Promise<boolean> {
    return family.say(next, 'proposal', place, () => shareApi.saveProposalOpinion(token, proposalOpinion(next, as)), delayMs)
  }

  function become(name: string) {
    family.become(name)
    if (!member && Object.keys(ownMarks).length > 0) {
      void say(withPhotoMarks(opinions, name, ownMarks), familyPanel, 0, name)
    }
  }

  function mark(itemId: number, reaction: ProposalReaction) {
    if (member) {
      void say(toggledOpinion(opinions, member, { itemId }, reaction), `photo-${itemId}`, marksWait)
      return
    }
    setOwnMarks((current) => {
      const { [itemId]: previous, ...others } = current
      return previous === reaction ? others : { ...others, [itemId]: reaction }
    })
  }

  function answered(): boolean {
    if (!asking && !options.some((option) => option.id === optionId)) {
      field.fail('option', options.length > 1 ? '請選一個方案' : '請選一個')
      return false
    }
    if (asking && !changeComment(answer.reasons, answer.comment) && !Object.values(marks).includes('dislike')) {
      field.fail('change', '請點一個想調整的地方，或寫幾個字')
      return false
    }
    return true
  }

  async function reply(name: string) {
    await family.settle()
    const view = await shareApi.replyProposal(token, {
      name,
      optionId: asking ? 0 : optionId,
      asksChange: asking,
      comment: asking ? changeComment(answer.reasons, answer.comment) : answer.comment.trim(),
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
  const photoSrc = (id: number) => sharePhotoUrl(token, id)
  const photoNote = (itemId: number) => {
    const said = photoOpinion(opinions, itemId, member)
    const place = `photo-${itemId}`
    return said || family.problem?.place === place ? (
      <>
        <FamilyNames text={said} />
        <FamilyProblemText family={family} place={place} />
      </>
    ) : null
  }
  const optionNote = ({ id, name }: ProposalOption) => (
    <>
      <FamilyLike family={family} subject={{ optionId: id }} name={name} onToggle={() => void say(toggledOpinion(opinions, member, { optionId: id }), `option-${id}`)} />
      <FamilyProblemText family={family} place={`option-${id}`} />
    </>
  )
  const { caseName, address, studioName, logo, titleRef } = masthead

  return (
    <section className="stack proposal-share">
      <ProposalHero title={proposal.title} options={options} photoSrc={photoSrc} headingRef={titleRef} top={<ShareTopBar logo={logo} studioName={studioName} namesStudio />}>
        <p>{caseName}</p>
        <p className="proposal-hero__small">
          {address && !caseName.includes(address) && <span>{address}</span>}
          <span>第 {proposal.version} 版</span>
        </p>
      </ProposalHero>
      {children}
      {proposal.revision && <p className="muted">{revisionCountText(proposal.revision)}</p>}
      {superseded && (
        <div ref={proposal.confirmedAt || proposal.askedAt ? undefined : result} className="notice notice--warning stack">
          <p>這是舊版，設計師已傳新版（第 {latestVersion} 版）。</p>
          {latestToken && (
            <DocumentLink className="button button--primary button--block no-print" token={latestToken}>
              看第 {latestVersion} 版
            </DocumentLink>
          )}
        </div>
      )}
      {proposal.confirmedAt && (
        <div ref={result} className="notice notice--done stack" role="status">
          <p>
            {proposal.confirmedBy} 已於 {formatDateTime(proposal.confirmedAt)} {chosenText(proposal)}
          </p>
          {proposal.comment && <p className="pre-wrap">留言：{proposal.comment}</p>}
        </div>
      )}
      {proposal.askedAt && (
        <div ref={result} className="notice notice--warning stack" role="status">
          <p>
            <strong>已請設計師修改，還沒選方案</strong>
          </p>
          {proposal.comment && <p className="pre-wrap">您寫的：{proposal.comment}</p>}
          {!superseded && <p>改好會再傳新的一版給您選。</p>}
          <p className="muted">
            {proposal.askedBy} 於 {formatDateTime(proposal.askedAt)} 送出
          </p>
        </div>
      )}
      {(proposal.confirmedAt || proposal.askedAt) && <NextStep />}
      {answering && proposal.since && <ProposalSinceNote since={proposal.since} />}
      {answering && <FamilyPanel token={token} family={family} what="設計師幫我們做了設計提案" why="點一下，您標的喜歡和不要家人就看得到；" howTo={options.length > 1 ? '在方案和照片按「喜歡」，' : '在照片按「喜歡」或「不要」，'} onBecome={become} />}
      {answering && options.length > 1 && (
        <>
          <p>共 {options.length} 個方案，看完後在最下面回覆。</p>
          <nav className="chip-row proposal-nav no-print" aria-label="跳到方案">
            {options.map((option) => (
              <FoldLink key={option.id} className="chip-link" to={proposalOptionAnchor(option)}>
                {option.name}
              </FoldLink>
            ))}
          </nav>
        </>
      )}
      <ProposalBoard options={options} coverId={coverPhoto(options)?.id} photoSrc={photoSrc} marks={marks} onMark={answering ? mark : undefined} chosenLabel="您選這個" photoNote={answering ? photoNote : undefined} optionNote={answering && options.length > 1 ? optionNote : undefined} />
      {answering && (
        <div className="stack no-print">
          <ProposalChoice options={options} answer={answer} marked={marked} likedBy={(id) => likedBy(whoSaid(opinions, { optionId: id }))} field={field} onChange={(change) => setAnswer((current) => ({ ...current, ...change }))} />
          {(member || familyComments(opinions).length > 0) && (
            <section className="card stack" aria-label="家人說的話">
              <span className="group__title">家人說的話</span>
              <FamilyProblemText family={family} place={familyComment} />
              <FamilyTalk family={family} title="這份提案" onSay={(comment) => say(withComment(opinions, member, [], {}, comment), familyComment)} />
            </section>
          )}
          {optionId !== 0 && <FamilyDifferences lines={proposalDifferences(options, optionId, opinions)} />}
          <ConfirmForm
            label={asking ? '送出，請設計師修改' : '送出我的選擇'}
            hint={asking ? '設計師改好會再傳新的一版給您選。' : '送出後就不能再改；之後想調整，設計師會傳新版給您。'}
            precheck={answered}
            onConfirm={reply}
            onUpdated={onUpdated}
          />
        </div>
      )}
    </section>
  )
}

export default ProposalView
