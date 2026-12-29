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
        業主一定要的{left.length > 0 && <>，還沒著落 <span className="muted">{left.length} 項</span></>}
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
            <span>{left.length > 0 && '另有 '}{unlinked} 項排進設計了，點開寫做在哪裡</span>
            <span aria-hidden="true">›</span>
          </Link>
        )}
      </div>
    </section>
  )
}

export default NeedsLeftList
