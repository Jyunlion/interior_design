import { Link } from 'react-router'
import type { NeedLeft } from '../../api/types.ts'
import { type ListEntry, listFromFinal } from '../../lib/listEntry.ts'

type Props = { caseId: number; from: ListEntry; left: NeedLeft[]; unlinked: number }

function NeedsLeftList({ caseId, from, left, unlinked }: Props) {
  if (left.length + unlinked === 0) {
    return null
  }
  const needs = listFromFinal('needs', caseId, from)
  return (
    <section className="final-owner" aria-labelledby="final-needs">
      <h3 id="final-needs">
        業主一定要的，還沒著落 {left.length > 0 && <span className="muted">{left.length} 項</span>}
      </h3>
      <div className="final-owner__card final-owner__card--designer">
        {left.map(({ id, space, text, lost }) => (
          <Link key={id} className="final-need" to={`${needs}&item=${id}`}>
            <span>
              <span className="final-row__title">{text}</span>
              <span className="final-row__note">
                {space}
                {lost && '・接的東西刪掉了'}
              </span>
            </span>
            <span aria-hidden="true">›</span>
          </Link>
        ))}
        {unlinked > 0 && (
          <Link className="final-need final-need--quiet" to={needs}>
            <span>{left.length > 0 ? '另有' : '都處理了，其中'} {unlinked} 項只勾了排進設計，還沒接到定案的哪一項</span>
            <span aria-hidden="true">›</span>
          </Link>
        )}
      </div>
    </section>
  )
}

export default NeedsLeftList
