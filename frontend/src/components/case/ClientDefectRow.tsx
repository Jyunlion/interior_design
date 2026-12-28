import { useState } from 'react'
import type { DefectAcceptInput, DefectReport } from '../../api/types.ts'
import type { DefectEdit } from '../../lib/defectAnswers.ts'
import type { DefectChoices } from '../../lib/defectChoices.ts'
import { formatNearDateTime } from '../../lib/format.ts'
import { mainPhotoOf, markOn } from '../../lib/photoMark.ts'
import { screenUrl } from '../../lib/photoSizes.ts'
import { sameTrade } from '../../lib/tradeKey.ts'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'
import ChipField from '../ChipField.tsx'
import MarkedPhoto from '../MarkedPhoto.tsx'
import PhotoLinks from '../PhotoLinks.tsx'
import DeclineDefectForm from './DeclineDefectForm.tsx'
import { photoUrl } from '../../api/fileUrls.ts'

type Props = {
  report: DefectReport
  answer: DefectAcceptInput
  choices: DefectChoices
  busy: boolean
  onEdit: (patch: DefectEdit) => void
  onAccept: () => void
  onDecline: (reply: string) => Promise<boolean>
}

const samePlace = (choice: string, place: string) => choice === place.trim()

function ClientDefectRow({ report, answer, choices, busy, onEdit, onAccept, onDecline }: Props) {
  const [open, setOpen] = useState<'edit' | 'decline' | null>(null)
  const { form } = useKeepTyping<HTMLLIElement>({ value: [answer.location, answer.description], saved: [report.location, report.description], what: '業主圈的缺失' })
  const mainPhoto = mainPhotoOf(report)
  const place = answer.location || '沒寫位置'

  return (
    <li ref={form} className="group__item client-defect" aria-label={`${place}：${answer.description}`}>
      <div className="client-defect__head">
        {mainPhoto && (
          <a className="client-defect__photo" href={photoUrl(mainPhoto)} target="_blank" rel="noreferrer" aria-label={`看原圖：${report.description}`}>
            <MarkedPhoto src={screenUrl(photoUrl(mainPhoto))} alt="" mark={markOn(report, mainPhoto)} frame={1} />
          </a>
        )}
        <div className="client-defect__words">
          <strong className="group__title">{place}</strong>
          <span className="pre-wrap">{answer.description}</span>
          <span className="muted">
            {report.reporter}・{formatNearDateTime(report.createdAt)}
          </span>
          <button type="button" className="button button--quiet button--small" aria-expanded={open === 'edit'} aria-label={`改工種和說明：${report.description}`} onClick={() => setOpen(open === 'edit' ? null : 'edit')}>
            {answer.trade ? `${answer.trade}・改` : '選工種'}
          </button>
        </div>
      </div>
      <PhotoLinks ids={report.photoIds.filter((id) => id !== mainPhoto)} srcFor={photoUrl} alt="業主附的照片" />
      {open === 'edit' && (
        <>
          <ChipField label="工種" value={answer.trade} choices={choices.trades} ready={choices.ready} placeholder="例：油漆" matches={sameTrade} onChange={(trade) => onEdit({ trade })} />
          <ChipField label="位置" value={answer.location} choices={choices.places} ready={choices.ready} placeholder="例：主臥衣櫃旁" matches={samePlace} onChange={(location) => onEdit({ location })} />
          <label className="field">
            <span>缺失說明</span>
            <textarea className="input" rows={2} value={answer.description} onChange={(event) => onEdit({ description: event.target.value })} />
          </label>
        </>
      )}
      {open === 'decline' ? (
        <DeclineDefectForm what={report.description} onCancel={() => setOpen(null)} onDecline={onDecline} />
      ) : (
        <div className="button-row button-row--split">
          <button type="button" className="button button--quiet button--small" aria-label={`不收：${report.description}`} onClick={() => setOpen('decline')}>
            不收
          </button>
          <button type="button" className="button button--secondary button--small" aria-label={`收進缺失：${report.description}`} disabled={busy || !choices.ready || answer.description.trim() === ''} onClick={onAccept}>
            收進缺失
          </button>
        </div>
      )}
    </li>
  )
}

export default ClientDefectRow
