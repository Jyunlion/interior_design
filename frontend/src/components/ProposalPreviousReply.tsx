import { useEffect, useState } from 'react'
import type { FamilyOpinion, Proposal } from '../api/types.ts'
import { formatShortDateTime } from '../lib/format.ts'
import { chosenText, decidedInPerson, hasInPersonNotes, previousReply, repliedAt, repliedPhotos, type RepliedPhoto } from '../lib/proposals.ts'
import '../styles/proposal-previous-reply.css'
import ErrorText from './ErrorText.tsx'
import ProposalFamily from './ProposalFamily.tsx'
import { casePageApi } from '../api/casePage.ts'
import { photoUrl, thumbUrl } from '../api/fileUrls.ts'

function ReplyPhotos({ label, photos }: { label: string; photos: RepliedPhoto[] }) {
  if (photos.length === 0) {
    return null
  }
  return (
    <div className="previous-reply__group">
      <strong>
        {label} {photos.length} 張
      </strong>
      <ul className="previous-reply__photos" aria-label={label}>
        {photos.map((photo, index) => (
          <li key={index}>
            <a href={photoUrl(photo.photoId)} target="_blank" rel="noreferrer">
              <img src={thumbUrl(photoUrl(photo.photoId))} alt={photo.title || `${photo.place}照片`} loading="lazy" />
            </a>
            {photo.title && <span>{photo.title}</span>}
            <span className="muted">{photo.place}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function ReplyAnswer({ reply }: { reply: Proposal }) {
  if (reply.askedAt) {
    return <strong>都不要，想再調整</strong>
  }
  if (!reply.confirmedAt && !hasInPersonNotes(reply)) {
    return <strong>還沒回覆，家人說過意見</strong>
  }
  if (!reply.confirmedAt && !reply.inPersonAt) {
    return <strong>當面標了照片，還沒選方案</strong>
  }
  return (
    <>
      {decidedInPerson(reply) && '當面'}<strong>{chosenText(reply)}</strong>
    </>
  )
}

function ProposalPreviousReply({ proposal }: { proposal: Proposal }) {
  const [reply, setReply] = useState<Proposal | null>(null)
  const [family, setFamily] = useState<FamilyOpinion[]>([])
  const [failed, setFailed] = useState(false)
  const { caseId, groupId, version } = proposal

  useEffect(() => {
    Promise.all([casePageApi.listProposals(caseId), casePageApi.listFamilyOpinions(caseId)])
      .then(([proposals, opinions]) => {
        const found = previousReply(proposals, { groupId, version }, new Set(opinions.flatMap(({ proposalId }) => proposalId ?? [])))
        setReply(found)
        setFamily(opinions.filter(({ proposalId }) => proposalId === found?.id))
      })
      .catch(() => setFailed(true))
  }, [caseId, groupId, version])

  if (failed) {
    return <ErrorText message="業主對舊版的回覆載入失敗，重新整理再試一次" />
  }
  if (!reply) {
    return null
  }
  return (
    <details className="card previous-reply" open>
      <summary>業主對第 {reply.version} 版的回覆</summary>
      <p>
        <ReplyAnswer reply={reply} /> <span className="muted">{formatShortDateTime(repliedAt(reply) ?? reply.inPersonAt ?? reply.updatedAt)}</span>
      </p>
      {reply.comment && <p className="pre-wrap">留言：{reply.comment}</p>}
      {family.length > 0 && <ProposalFamily options={reply.options} opinions={family} />}
      <ReplyPhotos label="不要" photos={repliedPhotos(reply.options, 'dislike')} />
      <ReplyPhotos label="喜歡" photos={repliedPhotos(reply.options, 'like')} />
    </details>
  )
}

export default ProposalPreviousReply
