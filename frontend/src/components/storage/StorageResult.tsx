import { Link } from 'react-router'
import type { Need, NeedInput } from '../../api/types.ts'
import { needsPath } from '../../lib/casePlaces.ts'
import { cabinetTitle } from '../../lib/cabinets.ts'
import { amountText, isUnknown, needOf, piecesText, shortBy, storageNeed, type StorageRow, unitsOf, verdictOf } from '../../lib/storageCheck.ts'

type Props = { caseId: number; row: StorageRow; listed: boolean; needs: Need[]; busy: boolean; onAdd: (need: NeedInput) => void }

function whereText({ kind, places }: StorageRow): string {
  return places.map(({ space, amount }) => `${space} ${amountText(kind, amount)}`).join('、')
}

function StorageResult({ caseId, row, listed, needs, busy, onAdd }: Props) {
  const { kind, title, owned, need, have, place, missing, asked } = row
  const short = shortBy(row)
  const known = needOf(row, needs)
  const unknown = isUnknown(row)
  const lacking = !listed || short > 0
  return (
    <li className="group__item storage-row" aria-label={title}>
      <p className="storage-row__head">
        <span className="group__title">{title}</span>
        <strong className={!listed ? '' : unknown ? 'text-warning' : short > 0 ? 'text-danger' : 'storage-row__enough'}>
          {listed && short > 0 && `${place}：`}
          {verdictOf(row, listed)}
        </strong>
      </p>
      {listed && !unknown && (
        <span className="storage-tape" aria-hidden="true">
          <span className={short > 0 ? 'storage-tape__have storage-tape__have--short' : 'storage-tape__have'} style={{ inlineSize: `${Math.min(100, (have / need) * 100)}%` }} />
        </span>
      )}
      <p className="hint">
        家裡約 {owned} {unitsOf(kind)}
        {!asked && '（還沒問，先抓常見的）'}
        {kind !== 'shoes' && `，要 ${amountText(kind, need)}`}
        {have > 0 && `；櫃子有：${whereText(row)}`}
        {listed && short > 0 && have > 0 && kind !== 'shoes' && `，約少放 ${piecesText(kind, short)}`}
      </p>
      {missing.length > 0 && <p className="text-warning">還沒算進來：{missing.map(cabinetTitle).join('、')}</p>}
      {known ? (
        <Link className="storage-row__need" to={needsPath(caseId)}>
          已在需求清單：{known.text}
        </Link>
      ) : (
        lacking && (
          <button type="button" className="button button--secondary button--small" aria-label={`加成需求：${title}`} disabled={busy} onClick={() => onAdd(storageNeed(row))}>
            加成需求
          </button>
        )
      )}
    </li>
  )
}

export default StorageResult
