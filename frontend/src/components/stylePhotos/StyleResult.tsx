import { useState } from 'react'
import { firstMeetingApi } from '../../api/firstMeeting.ts'
import { inspirationPhotoUrl } from '../../api/inspirations.ts'
import type { FirstMeeting, Inspiration, ProposalReaction } from '../../api/types.ts'
import { loadDeclinedNeeds, saveDeclinedNeeds } from '../../lib/declinedNeeds.ts'
import { clientStyles, reactionCountText } from '../../lib/inspirationPicks.ts'
import { roomLabel } from '../../lib/inspirations.ts'
import type { SpreadPhoto } from '../../lib/proposalSpread.ts'
import {
  likedPlacesText, photosSeenBefore, reactionsOf, styleNeedChanges, styleRows, stylesWith, tallyStyles, type StyleOpinion, type StyleReaction, type StyleRow, withEarlier,
} from '../../lib/stylePhotos.ts'
import type { StylePhotosDraft } from '../../lib/stylePhotosDraft.ts'
import { usePhotoViewing } from '../../lib/usePhotoViewing.ts'
import ActionBar from '../ActionBar.tsx'
import ErrorText from '../ErrorText.tsx'
import InspirationBoard from '../InspirationBoard.tsx'
import PhotoViewer from '../present/PhotoViewer.tsx'
import { errorMessage } from '../../api/request.ts'

const surveyStyleNeeds = ['intake:stylesLiked', 'intake:stylesDisliked']
const opinionWords: Record<ProposalReaction, string> = { like: '喜歡', dislike: '不喜歡' }

type Props = {
  caseId: number
  meeting: FirstMeeting
  library: Inspiration[]
  draft: StylePhotosDraft
  onCorrect: (id: number, reaction: StyleReaction) => void
  onDraft: (change: Partial<StylePhotosDraft>) => void
  onLookAgain: () => void
  onSaved: (meeting: FirstMeeting) => void
}

function countsText({ liked, disliked, before, opinion }: StyleRow): string {
  const counts = [liked > 0 && `喜歡 ${liked} 張`, disliked > 0 && `不喜歡 ${disliked} 張`].filter(Boolean).join('、')
  return [counts, before && (before !== opinion || !counts) && `之前說${opinionWords[before]}`].filter(Boolean).join('；')
}

function StyleResult({ caseId, meeting, library, draft, onCorrect, onDraft, onLookAgain, onSaved }: Props) {
  const { photos, marks, corrected, replace } = draft
  const viewing = usePhotoViewing()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const reactionTo = (id: number) => marks.find((mark) => mark.id === id)?.reaction
  const marked = (reaction: ProposalReaction) => photos.filter(({ id }) => reactionTo(id) === reaction)
  const liked = marked('like')
  const disliked = marked('dislike')
  const left = photos.length - marks.length
  const earlier = photosSeenBefore(meeting, marks)
  const counted = replace ? marks : withEarlier(marks, earlier)
  const known = [...photos, ...library.filter(({ id }) => !photos.some((photo) => photo.id === id))]
  const rows = styleRows(tallyStyles(known, counted), clientStyles(meeting), corrected)
  const { inputs, changes } = styleNeedChanges(meeting.needs, rows)
  const places = likedPlacesText(known, counted)
  const shown = marks.flatMap(({ id }, index): SpreadPhoto[] => {
    const photo = photos.find((other) => other.id === id)
    return photo ? [{ item: { id, photoId: id, title: '', spec: '', reaction: '' }, label: `第 ${index + 1} 張`, title: '', spec: '', place: roomLabel(photo.room) || `第 ${index + 1} 張` }] : []
  })
  const start = shown.findIndex(({ item }) => item.id === viewing.viewed)
  const viewerMarks = Object.fromEntries(marks.flatMap(({ id, reaction }) => (reaction === 'skip' ? [] : [[id, reaction]])))

  function correct(key: string, opinion: StyleOpinion) {
    onDraft({ corrected: { ...corrected, [key]: opinion } })
  }

  async function save() {
    setBusy(true)
    setError('')
    try {
      const saved = await firstMeetingApi.savePhotos(caseId, { photos: reactionsOf(marks), replace, stylesLiked: stylesWith(rows, 'like'), stylesDisliked: stylesWith(rows, 'dislike'), needs: inputs })
      if (saved.intake) {
        saveDeclinedNeeds(caseId, [...new Set([...loadDeclinedNeeds(caseId), ...surveyStyleNeeds])])
      }
      onSaved(saved)
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  return (
    <>
      <section className="style-choose style-choose--answered" aria-labelledby="style-liked-title">
        <h2 id="style-liked-title">
          {liked.length > 0 ? `喜歡 ${liked.length} 張` : '沒有喜歡的'}
          <span className="muted">{places}</span>
        </h2>
        {liked.length > 0 && <InspirationBoard photos={liked} label="喜歡的照片" onTap={({ id }) => viewing.open(id)} />}
        {disliked.length > 0 && (
          <details className="style-disliked">
            <summary>不喜歡 {disliked.length} 張</summary>
            <InspirationBoard photos={disliked} label="不喜歡的照片" onTap={({ id }) => viewing.open(id)} />
          </details>
        )}
        <button type="button" className="button button--quiet style-again" onClick={onLookAgain}>
          {left > 0 ? `繼續看剩下的 ${left} 張` : '改最後一張'}
        </button>
      </section>
      {rows.length > 0 && (
        <section className="stack" aria-labelledby="style-rows-title">
          <h2 id="style-rows-title" className="section-title">
            風格
          </h2>
          <ul className="group style-rows">
            {rows.map((row) => (
              <li key={row.key} className="style-row">
                <span className="group__main">
                  <span className="group__title">{row.label}</span>
                  <span className="muted">{countsText(row)}</span>
                </span>
                <span className="style-row__opinions" role="group" aria-label={row.label}>
                  {(['like', 'dislike'] as const).map((opinion) => (
                    <button key={opinion} type="button" className={`proposal-mark proposal-mark--${opinion}`} aria-pressed={row.opinion === opinion} onClick={() => correct(row.key, row.opinion === opinion ? '' : opinion)}>
                      {opinionWords[opinion]}
                    </button>
                  ))}
                </span>
              </li>
            ))}
          </ul>
          {earlier.length > 0 && (
            <label className="checkbox">
              <input type="checkbox" checked={!replace} onChange={(event) => onDraft({ replace: !event.target.checked })} />
              <span>之前看的也算（{reactionCountText(earlier)}）</span>
            </label>
          )}
        </section>
      )}
      {changes.length > 0 && (
        <section className="stack" aria-labelledby="style-needs-title">
          <h2 id="style-needs-title" className="section-title">
            需求清單
          </h2>
          <ul className="card style-needs">
            {changes.map(({ before, after }) => (
              <li key={before + after}>
                {after && <strong>{after}</strong>}
                {before && before !== after && <span className="muted">{after ? `原本：${before}` : `拿掉「${before}」`}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
      <ErrorText message={error} />
      <ActionBar>
        <button type="button" className="button button--primary" disabled={busy || liked.length + disliked.length === 0} onClick={() => void save()}>
          {busy ? '儲存中…' : liked.length + disliked.length === 0 ? '還沒有喜歡或不喜歡的' : `存到「${meeting.case.name}」`}
        </button>
      </ActionBar>
      {start >= 0 && (
        <PhotoViewer photos={shown} start={start} photoSrc={inspirationPhotoUrl} marks={viewerMarks} onMark={(id, reaction) => onCorrect(id, reactionTo(id) === reaction ? 'skip' : reaction)} onClose={viewing.close} />
      )}
    </>
  )
}

export default StyleResult
