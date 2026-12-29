import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { inPersonApi } from '../api/inPerson.ts'
import type { FamilyOpinion, Proposal } from '../api/types.ts'
import ActionBar from '../components/ActionBar.tsx'
import BoardLink from '../components/board/BoardLink.tsx'
import ErrorText from '../components/ErrorText.tsx'
import LineShareLink from '../components/LineShareLink.tsx'
import PageHeader from '../components/PageHeader.tsx'
import ClientBrief from '../components/proposal/ClientBrief.tsx'
import ProposalDelete from '../components/ProposalDelete.tsx'
import ProposalEditor from '../components/ProposalEditor.tsx'
import ProposalFamily from '../components/ProposalFamily.tsx'
import ProposalOverview from '../components/ProposalOverview.tsx'
import ProposalRevisionNotice from '../components/ProposalRevisionNotice.tsx'
import ProposalPreviousReply from '../components/ProposalPreviousReply.tsx'
import ProposalSelections from '../components/ProposalSelections.tsx'
import NoticeStack from '../components/sheet/NoticeStack.tsx'
import SentShareCard from '../components/SentShareCard.tsx'
import StatusBadge from '../components/StatusBadge.tsx'
import { schemeBoardPath } from '../lib/boardPaths.ts'
import { caseTabBack, keepAgenda } from '../lib/agendaPath.ts'
import { loadClientTaste } from '../lib/clientTaste.ts'
import { formatDateTime, formatNearDateTime } from '../lib/format.ts'
import { openedLabel } from '../lib/linkOpens.ts'
import { chosenText, decidedInPerson, proposalMessage, reactionSummary, repliedAt } from '../lib/proposals.ts'
import { presentPath } from '../lib/proposalSlides.ts'
import { spaceBackPath } from '../lib/spacePaths.ts'
import { messageWithLink } from '../lib/share.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import { leaveQuietly } from '../lib/leaving.ts'
import { casePageApi } from '../api/casePage.ts'
import { designApi } from '../api/design.ts'
import { errorMessage } from '../api/request.ts'
import { useLinkOpens } from '../lib/useLinkOpens.ts'
import SeenBy from '../components/SeenBy.tsx'

function InPersonNotice({ proposal, onUndone }: { proposal: Proposal; onUndone: (proposal: Proposal) => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const marked = reactionSummary(proposal.options)

  async function undo() {
    setBusy(true)
    try {
      onUndone(await inPersonApi.choose(proposal.id, { optionId: 0 }))
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  return (
    <section className="notice notice--done stack" aria-label="當面選定">
      <p>
        當面<strong>{chosenText(proposal)}</strong>{marked && `，照片${marked}`}
      </p>
      <p className="muted">{formatNearDateTime(proposal.inPersonAt ?? null)} 你在簡報時記的，業主還沒從連結確認</p>
      <button type="button" className="button button--quiet button--small in-person-undo" disabled={busy} onClick={() => void undo()}>
        改回還沒選
      </button>
      <ErrorText message={error} />
    </section>
  )
}

const noOpinions: FamilyOpinion[] = []

function ProposalPage() {
  const proposalId = Number(useParams().proposalId)
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [loaded, setLoaded] = useState<Proposal | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const proposal = loaded?.id === proposalId ? loaded : null
  const findOpen = useLinkOpens(proposal?.caseId ?? 0)
  const ownerId = proposal?.caseId ?? 0
  const caseInfo = useLoaded(ownerId ? `case:${ownerId}` : null, () => casePageApi.getCase(ownerId))
  const caseData = caseInfo.value
  const taste = useLoaded(proposal?.status === 'draft' ? `client-taste:${ownerId}` : null, () => loadClientTaste(ownerId))

  const family = useLoaded(ownerId ? `family:${proposalId}` : null, () => casePageApi.listFamilyOpinions(ownerId).then((opinions) => opinions.filter((opinion) => opinion.proposalId === proposalId)))

  useEffect(() => {
    let active = true
    designApi
      .getProposal(proposalId)
      .then((found) => {
        if (!active) {
          return
        }
        setLoaded(found)
        setError('')
      })
      .catch((failure) => {
        if (active) {
          setError(errorMessage(failure))
        }
      })
    return () => {
      active = false
    }
  }, [proposalId])

  if (!proposal) {
    return (
      <main className="page">
        <PageHeader title="設計提案" backTo="/" />
        <ErrorText message={error} />
      </main>
    )
  }

  const backTo = spaceBackPath(params, proposal.caseId) ?? caseTabBack(params, proposal.caseId, 'proposals')
  const backToList = () => leaveQuietly(() => navigate(backTo, { replace: true }))
  const title = `設計提案（第 ${proposal.version} 版）`

  async function reloadRevision() {
    const { revision } = await designApi.getProposal(proposalId).catch(() => ({ revision: proposal?.revision }))
    setLoaded((current) => current && { ...current, revision })
  }

  if (proposal.status === 'draft') {
    return (
      <main className="page page--with-bar page--wide desk">
        <PageHeader title={title} backTo={backTo} />
        <ProposalEditor key={proposal.id} proposal={proposal} caseName={caseData?.name} taste={taste} onSent={setLoaded} onDeleted={backToList}>
          {proposal.version > 1 && <p className="hint">業主手上的舊版不會變，按「傳給業主」後舊連結才會請業主看這一版。</p>}
          <NoticeStack>
            <ProposalRevisionNotice key={`revision-${proposal.id}`} proposal={proposal} open onBilled={reloadRevision} />
          </NoticeStack>
          {proposal.version > 1 && <ProposalPreviousReply proposal={proposal} />}
          <ClientBrief notes={caseData?.notes} meeting={taste.value?.meeting ?? null} error={taste.error} />
        </ProposalEditor>
      </main>
    )
  }

  const newerId = proposal.latestId && proposal.latestId !== proposal.id ? proposal.latestId : 0
  const asked = proposal.status === 'asked'
  const awaiting = proposal.status === 'sent' && !proposal.superseded && Boolean(proposal.shareToken)
  const inPerson = awaiting && decidedInPerson(proposal)
  const message = proposalMessage(caseData ?? { name: '', clientName: '' }, proposal)
  const marked = reactionSummary(proposal.options)

  async function revise() {
    setBusy(true)
    try {
      const draft = await designApi.reviseProposal(proposalId)
      navigate(keepAgenda(`/proposals/${draft.id}`, params))
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    await designApi.deleteProposal(proposalId)
    backToList()
  }

  return (
    <main className={`page${newerId ? '' : ' page--with-bar'}`}>
      <PageHeader title={title} backTo={backTo} actions={<BoardLink to={schemeBoardPath(proposal.caseId, proposal.id)} />} />
      {inPerson && <InPersonNotice proposal={proposal} onUndone={setLoaded} />}
      {awaiting && !inPerson && (
        <SentShareCard token={proposal.shareToken ?? ''} message={message} needs={[caseInfo]} opened={openedLabel(findOpen('proposal', proposal.id))} />
      )}
      {!awaiting && (
        <p className="row proposal-reply">
          <StatusBadge status={proposal.status} label={proposal.status === 'sent' ? '已換新版' : undefined} />
          <span className="muted">{repliedAt(proposal) ? `${proposal.confirmedBy || proposal.askedBy} 於 ${formatDateTime(repliedAt(proposal))} 回覆` : '業主沒有回覆這一版'}</span>
        </p>
      )}
      <NoticeStack>
        {repliedAt(proposal) && (
          <div className={`notice ${asked ? 'notice--warning' : 'notice--done'} notice-lead`}>
            <p>
              {asked ? <strong>業主都不要，想再調整</strong> : <>業主<strong>{chosenText(proposal)}</strong></>}
              {marked && `，照片${marked}`}
            </p>
            {proposal.comment && <p className="pre-wrap">業主留言：{proposal.comment}</p>}
          </div>
        )}
        {!newerId && <ProposalRevisionNotice key={`revision-${proposal.id}`} proposal={proposal} onBilled={reloadRevision} />}
      </NoticeStack>
      {awaiting && !inPerson && marked && <p>簡報時當面標了{marked}</p>}
      {family.value && family.value.length > 0 && (
        <section className="card stack" aria-label="家人各自的意見">
          <strong>家人各自的意見{awaiting && '（還沒決定）'}</strong>
          <ProposalFamily options={proposal.options} opinions={family.value} />
        </section>
      )}
      {(proposal.status === 'confirmed' || inPerson) && !proposal.superseded && <ProposalSelections key={proposal.id} proposal={proposal} />}
      <ErrorText message={error || caseInfo.error || family.error} />
      {newerId > 0 && (
        <Link className="button button--secondary button--block" to={keepAgenda(`/proposals/${newerId}`, params)}>
          這份有較新的版本，去看最新版
        </Link>
      )}
      <div className="row proposal-title">
        <h2>{proposal.title}</h2>
        {!proposal.superseded && (
          <Link className="button button--secondary button--small" to={presentPath(proposal.id)}>
            簡報給業主看
          </Link>
        )}
      </div>
      {proposal.designerNote && <p className="hint pre-wrap">內部備註<SeenBy who="me" /> {proposal.designerNote}</p>}
      <ProposalOverview key={`overview-${proposal.id}`} proposal={proposal} family={family.value ?? noOpinions} />
      {proposal.status === 'sent' && !newerId && !inPerson && <ProposalDelete label={proposal.title} linkSent onDelete={remove} />}
      {!newerId && (
        <ActionBar>
          <button type="button" className={`button ${asked ? 'button--primary' : 'button--secondary'}`} disabled={busy} onClick={() => void revise()}>
            改成第 {proposal.version + 1} 版
          </button>
          {awaiting && (
            <LineShareLink className="button button--line" message={messageWithLink(message, proposal.shareToken ?? '')} needs={[caseInfo]}>
              傳到 LINE
            </LineShareLink>
          )}
        </ActionBar>
      )}
    </main>
  )
}

export default ProposalPage
