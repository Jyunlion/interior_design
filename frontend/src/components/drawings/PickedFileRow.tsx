import type { DocumentCategory } from '../../api/types.ts'
import { documentCategories } from '../../lib/documents.ts'
import type { PickedFile } from '../../lib/fileMatches.ts'
import VersionOrNew from './VersionOrNew.tsx'

type Props = { picked: PickedFile; onChange: (changes: Partial<PickedFile>) => void; onRename: (title: string) => void; onChooseVersion: (revises: boolean) => void }

function PickedFileRow({ picked, onChange, onRename, onChooseVersion }: Props) {
  const { file, title, category, known, revises, skipped, note } = picked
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
    </li>
  )
}

export default PickedFileRow
