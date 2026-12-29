import { useEffect, useRef } from 'react'
import type { WeeklyPhotoChoice } from '../../api/types.ts'
import PhotoUploader from '../PhotoUploader.tsx'
import { photoUrl, thumbUrl } from '../../api/fileUrls.ts'
import { formatDay } from '../../lib/dateText.ts'

type Props = { caseId: number; choices: WeeklyPhotoChoice[]; crewPhotos?: WeeklyPhotoChoice[]; from: string; today: string; used: number[]; onPick: (choice: WeeklyPhotoChoice) => void; onClose: () => void }

function Choices({ title, choices, onPick }: Pick<Props, 'choices' | 'onPick'> & { title: string }) {
  if (choices.length === 0) {
    return null
  }
  return (
    <section className="stack week-sheet__group" aria-label={title}>
      <h3>{title}</h3>
      <div className="photo-grid photo-pick-grid">
        {choices.map((choice, index) => (
          <button key={choice.photoId} type="button" className="photo-pick" aria-label={`${title} ${index + 1}：${[formatDay(choice.takenOn), choice.spot].filter(Boolean).join(' ')}`} onClick={() => onPick(choice)}>
            <img src={thumbUrl(photoUrl(choice.photoId))} alt="" loading="lazy" />
          </button>
        ))}
      </div>
    </section>
  )
}

function WeekPhotoSheet({ caseId, choices, crewPhotos = [], from, today, used, onPick, onClose }: Props) {
  const close = useRef<HTMLButtonElement>(null)
  useEffect(() => close.current?.focus(), [])
  const unused = ({ photoId }: WeeklyPhotoChoice) => !used.includes(photoId)
  const open = choices.filter(unused)
  return (
    <>
      <button type="button" className="sheet-backdrop" aria-label="關閉選照片" onClick={onClose} />
      <section className="sheet" role="dialog" aria-modal="true" aria-label="選照片" onKeyDown={(event) => event.key === 'Escape' && onClose()}>
        <div className="sheet__header sheet__header--title">
          <h2 className="sheet__title">選照片</h2>
          <button ref={close} type="button" className="button button--secondary" onClick={onClose}>
            關閉
          </button>
        </div>
        <PhotoUploader caseId={caseId} addLabel="上傳照片" inputLabel="上傳本週進度的照片" waitingAction="放進本週進度" onUploaded={(photoId) => onPick({ photoId, takenOn: today })} />
        <Choices title="這週" choices={open.filter(({ takenOn }) => takenOn >= from)} onPick={onPick} />
        <Choices title="更早" choices={open.filter(({ takenOn }) => takenOn < from)} onPick={onPick} />
        <Choices title="師傅完工時拍的" choices={crewPhotos.filter(unused)} onPick={onPick} />
      </section>
    </>
  )
}

export default WeekPhotoSheet
