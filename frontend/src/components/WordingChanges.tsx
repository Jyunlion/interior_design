import type { TextLinesDiff } from '../api/types.ts'
import { wordingPieces, type WordingPiece } from '../lib/quoteDiff.ts'

function Pieces({ pieces }: { pieces: WordingPiece[] }) {
  return pieces.map(({ text, changed }, index) => (changed ? <mark key={index}>{text}</mark> : text))
}

function Rewritten({ before, after }: { before: string; after: string }) {
  const pieces = wordingPieces(before, after)
  return (
    <>
      <span className="muted">
        原本：
        <Pieces pieces={pieces.before} />
      </span>
      <span>
        改成：
        <Pieces pieces={pieces.after} />
      </span>
    </>
  )
}

type Props = { title: string; changes: TextLinesDiff; addedLabel?: string; removedLabel?: string }

function WordingChanges({ title, changes, addedLabel = '新增', removedLabel = '拿掉' }: Props) {
  const { added, removed, changed, moved = [] } = changes
  return (
    <div className="quote-diff__group">
      <h3 className="quote-diff__heading">{title}</h3>
      <ul className="quote-diff__list quote-diff__wording">
        {added.map((line, index) => (
          <li key={`added-${index}`}>
            <strong>{addedLabel}</strong>
            <span>{line}</span>
          </li>
        ))}
        {removed.map((line, index) => (
          <li key={`removed-${index}`}>
            <strong>{removedLabel}</strong>
            <span>{line}</span>
          </li>
        ))}
        {changed.map(({ before, after }, index) => (
          <li key={`changed-${index}`}>
            <strong>改寫</strong>
            <Rewritten before={before} after={after} />
          </li>
        ))}
        {moved.length > 0 && (
          <li className="muted">
            <span>原本就寫在條款裡：{moved.join('、')}</span>
          </li>
        )}
      </ul>
    </div>
  )
}

export default WordingChanges
