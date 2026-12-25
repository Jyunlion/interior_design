import { useState } from 'react'
import type { DocumentCategory } from '../../api/types.ts'
import { documentCategories } from '../../lib/documents.ts'
import { guessDrawingTrades, revisionTradesOf, tradesOf } from '../../lib/drawingTrades.ts'
import type { PickedFile } from '../../lib/fileMatches.ts'
import DrawingTradesField from '../DrawingTradesField.tsx'
import VersionOrNew from './VersionOrNew.tsx'

type Props = { picked: PickedFile; scheduled: string[]; onChange: (changes: Partial<PickedFile>) => void; onRename: (title: string) => void; onChooseVersion: (revises: boolean) => void }

function PickedFileRow({ picked, scheduled, onChange, onRename, onChooseVersion }: Props) {
  const { file, title, category, known, revises, skipped, note, tags } = picked
  const [choosing, setChoosing] = useState(false)
  const revising = known !== undefined && revises
  const trades = tradesOf(tags)
  const what = revising ? '師傅要重看' : '工種'
  const nobody = revising ? '每一組' : '沒標，都看得到'
  return (
    <li className={`picked-file${skipped ? ' picked-file--skipped' : ''}`}>
      <div className="picked-file__name">
        <span>{file.name}</span>
        <button type="button" className="button button--quiet button--small" aria-label={`${skipped ? '還是要傳' : '不傳'}：${file.name}`} onClick={() => onChange({ skipped: !skipped })}>
          {skipped ? '還是要傳' : '不傳'}
        </button>
      </div>
      {!skipped && known && <VersionOrNew known={known} revises={picked.unsure ? undefined : revises} onChange={onChooseVersion} />}
      {!skipped && known && revises && <input className="input" aria-label={`${known.title}這版改了什麼`} placeholder="這版改了什麼（可以不填，師傅看得到）" value={note} onChange={(e) => onChange({ note: e.target.value })} />}
      {!skipped && !revises && (
        <div className="picked-file__fields">
          <input className="input" aria-label={`名稱：${file.name}`} value={title} onChange={(e) => onRename(e.target.value)} />
          <select className="input" aria-label={`類別：${file.name}`} value={category} onChange={(e) => onChange({ category: e.target.value as DocumentCategory })}>
            {documentCategories.map(({ key, label }) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </div>
      )}
      {!skipped && (revising ? known.category : category) === 'drawing' && (
        <>
          <button type="button" className="picked-file__trades" aria-expanded={choosing} aria-label={`${what}：${trades.join('、') || nobody} ${choosing ? '收起' : '改'}：${file.name}`} onClick={() => setChoosing(!choosing)}>
            <span>
              {what}：<strong>{trades.join('、') || nobody}</strong>
            </span>
            <span className="picked-file__change">{choosing ? '收起' : '改'}</span>
          </button>
          {choosing && (
            <DrawingTradesField
              value={tags}
              known={[...scheduled, ...(known && revises ? revisionTradesOf(known) : []), ...guessDrawingTrades(title, scheduled), ...tags.picked]}
              label={revising ? '這次改版影響哪些工種（可複選）' : undefined}
              hint=""
              onChange={(next) => onChange({ tags: next, tagged: true })}
            />
          )}
        </>
      )}
    </li>
  )
}

export default PickedFileRow
