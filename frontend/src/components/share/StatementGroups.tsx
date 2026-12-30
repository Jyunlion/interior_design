import type { StatementGroup, StatementLine } from '../../lib/crewStatement.ts'
import { formatMoney } from '../../lib/format.ts'
import Money from '../Money.tsx'
import ShareFold from './ShareFold.tsx'

function Line({ line, returned, printing }: { line: StatementLine; returned: boolean; printing: boolean }) {
  return (
    <li className="group__item statement-line">
      <details open={printing || undefined}>
        <summary>
          <span className={`statement-line__about${line.when ? ' statement-line__about--dated' : ''}`}>
            {line.caseName}・{line.about}
          </span>
          {line.when && <span className="statement-line__when">{line.when}</span>}
          <Money amount={line.amount} />
        </summary>
        <div className="statement-line__more">
          <p className="muted">{line.facts.join('・')}</p>
          {!returned && line.returnReason && <p className="muted pre-wrap">原本退回：{line.returnReason}</p>}
        </div>
      </details>
      {returned && line.returnReason && <p className="notice notice--warning pre-wrap">{line.returnReason}</p>}
    </li>
  )
}

function StatementGroups({ groups, printing }: { groups: StatementGroup[]; printing: boolean }) {
  return groups.map(({ state, title, lines, total }) => {
    const id = `statement-${state}`
    const heading = `${title} ${lines.length} 筆`
    const list = (
      <ul className="group statement-lines">
        {lines.map((line, index) => (
          <Line key={index} line={line} returned={state === 'returned'} printing={printing} />
        ))}
      </ul>
    )
    if (state === 'paid' || state === 'resent') {
      return (
        <ShareFold key={state} id={id} title={heading} meta={state === 'paid' ? formatMoney(total) : undefined} open={printing}>
          {list}
        </ShareFold>
      )
    }
    return (
      <section key={state} className="stack" aria-labelledby={id}>
        <h2 id={id} className="section-title">
          {heading} <Money amount={total} />
        </h2>
        {state === 'returned' && <p className="hint">在進場連結按「修改後重送」。</p>}
        {list}
      </section>
    )
  })
}

export default StatementGroups
