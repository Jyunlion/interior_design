import type { ReactNode } from 'react'
import type { CrewStatementShare } from '../../api/types.ts'
import { statementGroups } from '../../lib/crewStatement.ts'
import { crewGreeting } from '../../lib/greeting.ts'
import { usePrinting } from '../../lib/usePrinting.ts'
import Money from '../Money.tsx'
import ShareFold from './ShareFold.tsx'
import StatementGroups from './StatementGroups.tsx'
import StatementTape from './StatementTape.tsx'
import '../../styles/crew-statement.css'

function CrewStatementView({ statement, children }: { statement: CrewStatementShare['statement']; children?: ReactNode }) {
  const printing = usePrinting()
  const groups = statementGroups(statement)
  return (
    <section className="stack">
      <p className="muted">{crewGreeting(statement.crewName, '師傅您好')}</p>
      <StatementTape statement={statement} />
      {children}
      {groups.length === 0 && <p className="empty">目前還沒有款項紀錄。</p>}
      <StatementGroups groups={groups} printing={printing} />
      {statement.cases.length > 1 && (
        <ShareFold id="statement-cases" title="各案合計" meta={`${statement.cases.length} 案`} open={printing}>
          <ul className="group">
            {statement.cases.map((item, index) => (
              <li key={index} className="group__item">
                <span className="group__title">{item.caseName}</span>
                <span className="statement-case">
                  <span>
                    已付 <Money amount={item.paid} />
                  </span>
                  {item.unpaid > 0 && (
                    <span>
                      未付 <Money amount={item.unpaid} />
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </ShareFold>
      )}
    </section>
  )
}

export default CrewStatementView
