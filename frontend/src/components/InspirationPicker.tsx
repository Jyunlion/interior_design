import { useState } from 'react'
import { Link } from 'react-router'
import { errorMessage } from '../api/client.ts'
import { firstMeetingApi } from '../api/firstMeeting.ts'
import { inspirationsApi } from '../api/inspirations.ts'
import { keptPhotosApi } from '../api/keptPhotos.ts'
import type { CaseInspirationPhoto, FirstMeetingPhoto, Inspiration, ProposalItemInput } from '../api/types.ts'
import { clientStyles, clientStylesText, type ClientStyles, likedFirst, maxInspirationPicks, photoMarks, suggestedFilter } from '../lib/inspirationPicks.ts'
import { newInspirationsPath } from '../lib/inspirationPlaces.ts'
import { filterInspirations, type InspirationFilter } from '../lib/inspirations.ts'
import { useDialogKeys } from '../lib/useDialogKeys.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import ErrorText from './ErrorText.tsx'
import InspirationBoard from './InspirationBoard.tsx'
import InspirationFilters from './InspirationFilters.tsx'

type Loaded = { photos: Inspiration[]; used: CaseInspirationPhoto[]; styles: ClientStyles; seen: FirstMeetingPhoto[] }

type Props = {
  caseId: number
  space: string
  placed: number[]
  onAdd: (items: ProposalItemInput[]) => void
  onClose: () => void
}

async function loadPicker(caseId: number): Promise<Loaded> {
  const [{ photos }, used, meeting] = await Promise.all([inspirationsApi.list(), keptPhotosApi.listOfCase(caseId), firstMeetingApi.get(caseId)])
  return { photos, used, styles: clientStyles(meeting), seen: meeting.photos }
}

function PickList({ caseId, space, placed, photos, used, styles, seen, onAdd, onClose }: Props & Loaded) {
  const [filter, setFilter] = useState<InspirationFilter>(() => suggestedFilter(photos, space, styles.liked, seen.filter(({ reaction }) => reaction === 'like').map(({ inspirationId }) => inspirationId)))
  const [selected, setSelected] = useState<number[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const marks = photoMarks(used, placed, seen)
  const shown = likedFirst(filterInspirations(photos, filter), marks)
  const stylesText = clientStylesText(styles)

  function toggle({ id }: Inspiration) {
    setError('')
    if (selected.includes(id)) {
      setSelected(selected.filter((other) => other !== id))
    } else if (selected.length < maxInspirationPicks) {
      setSelected([...selected, id])
    } else {
      setError(`一次最多選 ${maxInspirationPicks} 張`)
    }
  }

  async function add() {
    setBusy(true)
    setError('')
    try {
      onAdd(await inspirationsApi.toProposalItems(caseId, selected))
      onClose()
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  return (
    <>
      {stylesText && <p className="inspiration-likes">{stylesText}</p>}
      <InspirationFilters photos={photos} filter={filter} likedStyles={styles.liked} onChange={setFilter} />
      {shown.length === 0 ? <p className="empty">沒有符合的照片。</p> : <InspirationBoard photos={shown} selected={selected} marks={marks} onTap={toggle} />}
      <div className="inspiration-picker__bar">
        <ErrorText message={error} />
        <button type="button" className="button button--primary button--block" disabled={busy || selected.length === 0} onClick={() => void add()}>
          {busy ? '加入中…' : selected.length > 0 ? `加入 ${selected.length} 張` : '點照片來選'}
        </button>
      </div>
    </>
  )
}

function InspirationPicker(props: Props) {
  const { caseId, onClose } = props
  const loaded = useLoaded(`inspiration-picker:${caseId}`, () => loadPicker(caseId))
  const closeButton = useDialogKeys<HTMLButtonElement>({ Escape: onClose })

  return (
    <>
      <button type="button" className="sheet-backdrop" aria-label="關閉靈感圖庫" onClick={onClose} />
      <div className="sheet inspiration-picker" role="dialog" aria-modal="true" aria-label="從靈感圖庫挑">
        <div className="sheet__header sheet__header--title">
          <h2 className="sheet__title">從靈感圖庫挑</h2>
          <button ref={closeButton} type="button" className="button button--secondary" onClick={onClose}>
            關閉
          </button>
        </div>
        {loaded.phase === 'loading' && <p className="muted">載入中…</p>}
        <ErrorText message={loaded.error} />
        {loaded.value && loaded.value.photos.length > 0 && <PickList {...props} {...loaded.value} />}
        {loaded.value?.photos.length === 0 && (
          <>
            <p className="empty">靈感圖庫還是空的。</p>
            <Link className="button button--secondary button--block" to={newInspirationsPath}>
              加照片到圖庫
            </Link>
          </>
        )}
      </div>
    </>
  )
}

export default InspirationPicker
