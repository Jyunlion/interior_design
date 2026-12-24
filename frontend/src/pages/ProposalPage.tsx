import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { api, errorMessage, photoUrl } from '../api/client.ts'
import type { Proposal } from '../api/types.ts'
import ActionBar from '../components/ActionBar.tsx'
import CaseNeeds from '../components/CaseNeeds.tsx'
import ErrorText from '../components/ErrorText.tsx'
import KeepPhoto, { KeepPhotoNotice } from '../components/KeepPhoto.tsx'
import LineShareLink from '../components/LineShareLink.tsx'
import PageHeader from '../components/PageHeader.tsx'
import ProposalBoard from '../components/ProposalBoard.tsx'
import ProposalDelete from '../components/ProposalDelete.tsx'
import ProposalEditor from '../components/ProposalEditor.tsx'
import ProposalRevisionNotice from '../components/ProposalRevisionNotice.tsx'
import ProposalPreviousReply from '../components/ProposalPreviousReply.tsx'
import ProposalSelections from '../components/ProposalSelections.tsx'
import SentShareCard from '../components/SentShareCard.tsx'
import StatusBadge from '../components/StatusBadge.tsx'
import { formatDateTime } from '../lib/format.ts'
import { openedLabel, useLinkOpens } from '../lib/linkOpens.ts'
import { chosenOptionName, proposalMessage, reactionSummary, repliedAt } from '../lib/proposals.ts'
import { roomOfSpace } from '../lib/roomOfSpace.ts'
import { messageWithLink } from '../lib/share.ts'
import { useKeptPhotos } from '../lib/useKeptPhotos.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import { leaveQuietly } from '../lib/leaving.ts'

function SentProposalBoard({ proposal: { caseId, options } }: { proposal: Proposal }) {
  const kept = useKeptPhotos(caseId)
  return (
    <>
      <ProposalBoard options={options} photoSrc={photoUrl} photoAction={(photoId, label, space) => <KeepPhoto kept={kept} photoId={photoId} label={label} room={roomOfSpace(space)} />} />
      <KeepPhotoNotice kept={kept} photoIds={options.flatMap(({ sections }) => sections).flatMap(({ items }) => items.map(({ photoId }) => photoId))} />
    </>
  )
}

function ProposalPage() {
  const proposalId = Number(useParams().proposalId)
  const navigate = useNavigate()
  const [loaded, setLoaded] = useState<Proposal | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const proposal = loaded?.id === proposalId ? loaded : null
  const findOpen = useLinkOpens(proposal?.caseId ?? 0)
  const ownerId = proposal?.caseId ?? 0
  const caseInfo = useLoaded(ownerId ? `case:${ownerId}` : null, () => api.getCase(ownerId))
  const caseData = caseInfo.value

  useEffect(() => {
    let active = true
    api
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

  const backTo = `/cases/${proposal.caseId}?tab=proposals`
  const backToList = () => leaveQuietly(() => navigate(backTo, { replace: true }))
  const title = `設計提案（第 ${proposal.version} 版）`

  async function reloadRevision() {
    const { revision } = await api.getProposal(proposalId).catch(() => ({ revision: proposal?.revision }))
    setLoaded((current) => current && { ...current, revision })
  }

  if (proposal.status === 'draft') {
    return (
      <main className="page page--with-bar">
        <PageHeader title={title} backTo={backTo} />
        <p className="row">
          <StatusBadge status="draft" />
          <span className="muted">{caseData?.name}</span>
        </p>
        {proposal.version > 1 && <p className="hint">業主手上的舊版不會變，按「傳給業主」後舊連結才會請業主看這一版。</p>}
        <ProposalRevisionNotice key={`revision-${proposal.id}`} proposal={proposal} onBilled={reloadRevision} />
        <ProposalEditor key={proposal.id} proposal={proposal} onSent={setLoaded} onDeleted={backToList}>
          {proposal.version > 1 && <ProposalPreviousReply proposal={proposal} />}
          <CaseNeeds notes={caseData?.notes} />
        </ProposalEditor>
      </main>
    )
  }

  const newerId = proposal.latestId && proposal.latestId !== proposal.id ? proposal.latestId : 0
  const asked = proposal.status === 'asked'
  const awaiting = proposal.status === 'sent' && !proposal.superseded && Boolean(proposal.shareToken)
  const message = proposalMessage(caseData ?? { name: '', clientName: '' }, proposal)
  const marked = reactionSummary(proposal.options)

  async function revise() {
    setBusy(true)
    try {
      const draft = await api.reviseProposal(proposalId)
      navigate(`/proposals/${draft.id}`)
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    await api.deleteProposal(proposalId)
    backToList()
  }

  return (
    <main className={`page${newerId ? '' : ' page--with-bar'}`}>
      <PageHeader title={title} backTo={backTo} />
      {awaiting ? (
        <SentShareCard token={proposal.shareToken ?? ''} message={message} needs={[caseInfo]} opened={openedLabel(findOpen('proposal', proposal.id))} />
      ) : (
        <p className="row">
          <StatusBadge status={proposal.status} label={proposal.status === 'sent' ? '已換新版' : undefined} />
          <span className="muted">{repliedAt(proposal) ? `${proposal.confirmedBy || proposal.askedBy} 於 ${formatDateTime(repliedAt(proposal))} 回覆` : '業主沒有回覆這一版'}</span>
        </p>
      )}
      {repliedAt(proposal) && (
        <div className={`notice ${asked ? 'notice--warning' : 'notice--done'} stack`}>
          <p>
            {asked ? <strong>業主都不要，想再調整</strong> : <>業主選了「<strong>{chosenOptionName(proposal)}</strong>」</>}
            {marked && `，照片${marked}`}
          </p>
          {proposal.comment && <p className="pre-wrap">業主留言：{proposal.comment}</p>}
        </div>
      )}
      {proposal.status === 'confirmed' && !proposal.superseded && <ProposalSelections key={proposal.id} proposal={proposal} />}
      {!newerId && <ProposalRevisionNotice key={`revision-${proposal.id}`} proposal={proposal} onBilled={reloadRevision} />}
      <ErrorText message={error || caseInfo.error} />
      {newerId > 0 && (
        <Link className="button button--secondary button--block" to={`/proposals/${newerId}`}>
          這份有較新的版本，去看最新版
        </Link>
      )}
      <h2>{proposal.title}</h2>
      {proposal.designerNote && <p className="hint pre-wrap">內部備註（業主看不到）：{proposal.designerNote}</p>}
      <SentProposalBoard proposal={proposal} />
      {proposal.status === 'sent' && !newerId && <ProposalDelete label={proposal.title} linkSent onDelete={remove} />}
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
