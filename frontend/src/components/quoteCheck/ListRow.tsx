import { Link } from 'react-router'
import { listPath } from '../../lib/casePlaces.ts'
import type { QuoteList } from '../../lib/listQuote.ts'
import { backToQuote } from '../../lib/quoteLinks.ts'
import { type Finding, someOf } from '../../lib/quoteSendCheck.ts'
import { surfacesPath } from '../../lib/surfaces.ts'
import CheckRow from './CheckRow.tsx'

type Props = { finding: Extract<Finding, { kind: 'list' }>; caseId: number; quoteId: number; busy: boolean; onAdd: () => void; onForget: () => void }

const withUnits = (text: string) => text.replace(/(\d) (?=\p{Script=Han})/gu, '$1\u00a0')

function pathOf({ field }: QuoteList, caseId: number): string {
  return field === 'surface' ? surfacesPath(caseId) : listPath(`${field}s`, caseId)
}

function ListRow({ finding: { list, missing, undecided, open: all, none }, caseId, quoteId, busy, onAdd, onForget }: Props) {
  const open = undecided.length > 0 && someOf(undecided)
  const title = missing.length > 0 ? `${list.name}${none ? '還沒加進報價' : '有的沒加進報價'}：${missing.map((count) => withUnits(list.countText(count))).join('、')}` : `${list.name}${all > undecided.length ? `還有 ${all} 項沒定，${undecided.length} 項會影響價錢` : `有 ${undecided.length} 項沒定，會影響價錢`}：${open}`
  return (
    <CheckRow
      title={title}
      about={list.name}
      busy={busy}
      onForget={onForget}
      actions={
        <>
          {missing.length > 0 && (
            <button type="button" className="button button--secondary button--small" aria-label={`從${list.name}加進報價`} disabled={busy} onClick={onAdd}>
              加進報價
            </button>
          )}
          {open && (
            <Link className="button button--secondary button--small" aria-label={`去定下來：${list.name}`} to={backToQuote(pathOf(list, caseId), quoteId)}>
              去定下來
            </Link>
          )}
        </>
      }
    >
      {missing.length > 0 && open && <p className="hint">還沒定，會影響價錢：{open}</p>}
    </CheckRow>
  )
}

export default ListRow
