import { useState } from 'react'
import type { Proposal } from '../../api/types.ts'
import { chosenOption, reactionSummary } from '../../lib/proposals.ts'
import { firstPhoto } from '../../lib/proposalSlides.ts'
import ErrorText from '../ErrorText.tsx'
import { photoUrl, thumbUrl } from '../../api/fileUrls.ts'
import { errorMessage } from '../../api/request.ts'

type Props = { proposal: Proposal; editable: boolean; onChoose: (optionId: number) => Promise<void>; onExit: () => void }

type ConfirmProps = { name: string; locksVersion?: number; onChoose: () => Promise<void>; onCancel: () => void }

function ConfirmChoice({ name, locksVersion, onChoose, onCancel }: ConfirmProps) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function choose() {
    setBusy(true)
    try {
      await onChoose()
      onCancel()
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  return (
    <div className="present-choose__confirm" role="group" aria-label={`當面選定${name}`}>
      <p>
        <strong>當面選定{name}？</strong>
      </p>
      <p>記為當面決定，不算業主簽名確認。{locksVersion && `選定後第 ${locksVersion} 版就不能再改。`}</p>
      <ErrorText message={error} />
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" disabled={busy} onClick={onCancel}>
          再想想
        </button>
        <button type="button" className="button button--primary" autoFocus disabled={busy} onClick={() => void choose()}>
          確定選定
        </button>
      </div>
    </div>
  )
}

function ChooseSlide({ proposal: { options, status, version }, editable, onChoose, onExit }: Props) {
  const [askedId, setAskedId] = useState(0)
  const single = options.length === 1
  const chosen = chosenOption(options)
  const action = single ? '就照這個' : '選這個'

  return (
    <div className="present-choose">
      <h2>{single ? '就照這個方向嗎？' : '喜歡哪一個方案？'}</h2>
      <ul className="present-choose__options">
        {options.map((option) => {
          const photo = firstPhoto(option)
          const marked = reactionSummary([option])
          const picked = chosen?.id === option.id
          const asked = askedId === option.id
          return (
            <li key={option.id} className={`present-choose__option${picked ? ' present-choose__option--picked' : ''}`}>
              {photo && <img src={thumbUrl(photoUrl(photo.photoId))} alt="" draggable={false} />}
              <div className="present-choose__row">
                <div className="present-choose__text">
                  <strong>{option.name}</strong>
                  {marked && <span className="muted">{marked}</span>}
                </div>
                {picked && <span className="badge badge--confirmed">{option.chosen ? '業主已選定' : '當面選定'}</span>}
                {editable && !picked && !asked && (
                  <button type="button" className="button button--secondary" aria-label={`${action}：${option.name}`} onClick={() => setAskedId(option.id)}>
                    {action}
                  </button>
                )}
              </div>
              {asked && (
                <ConfirmChoice
                  name={single ? '這個方向' : `「${option.name}」`}
                  locksVersion={status === 'draft' ? version : undefined}
                  onChoose={() => onChoose(option.id)}
                  onCancel={() => setAskedId(0)}
                />
              )}
            </li>
          )
        })}
      </ul>
      {!askedId && (
        <button type="button" className={`button ${chosen ? 'button--primary' : 'button--quiet'}`} onClick={onExit}>
          結束簡報
        </button>
      )}
    </div>
  )
}

export default ChooseSlide
