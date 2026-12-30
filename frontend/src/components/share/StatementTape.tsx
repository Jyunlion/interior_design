import type { CrewStatementShare } from '../../api/types.ts'
import { statementGroups, statementTapeStates } from '../../lib/crewStatement.ts'
import Money from '../Money.tsx'
import '../../styles/installment-tape.css'

const words = { paid: '已付', unpaid: '未付', pending: '核對中' }
const looks = { paid: 'paid', unpaid: 'billed', pending: 'ready' }

function StatementTape({ statement }: { statement: CrewStatementShare['statement'] }) {
  const pending = statementGroups(statement).find((group) => group.state === 'pending')
  const amounts = { paid: statement.paidTotal, unpaid: statement.unpaidTotal, pending: pending?.total ?? 0 }
  const parts = statementTapeStates.filter((state) => state !== 'pending' || pending)
  return (
    <section className="card stack statement-tape" aria-label="合計">
      <div className="statement-tape__bar" aria-hidden="true">
        {parts.map((state) => amounts[state] > 0 && <span key={state} className={`statement-tape__part statement-tape__part--${looks[state]}`} style={{ flexGrow: amounts[state] }} />)}
      </div>
      <dl className="tape-legend">
        {parts.map((state) => (
          <div key={state} className={state === 'unpaid' ? 'statement-tape__unpaid' : undefined}>
            <dt>
              <span className={`stage-swatch stage-swatch--${looks[state]}`} aria-hidden="true" />
              {words[state]}
            </dt>
            <dd>
              <Money amount={amounts[state]} />
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

export default StatementTape
