import type { CrewStatementShare } from '../../api/types.ts'
import { statementGroups, statementTapeStates } from '../../lib/crewStatement.ts'
import Money from '../Money.tsx'
import PartsTape from './PartsTape.tsx'

const words = { paid: '已付', unpaid: '未付', pending: '核對中' }
const looks = { paid: 'done', unpaid: 'due', pending: 'tentative' } as const

function StatementTape({ statement }: { statement: CrewStatementShare['statement'] }) {
  const pending = statementGroups(statement).find((group) => group.state === 'pending')
  const amounts = { paid: statement.paidTotal, unpaid: statement.unpaidTotal, pending: pending?.total ?? 0 }
  const parts = statementTapeStates.filter((state) => state !== 'pending' || pending)
  return (
    <section className="card stack statement-tape" aria-label="合計">
      <PartsTape parts={parts.map((state) => ({ key: state, look: looks[state], name: words[state], size: amounts[state], value: <Money amount={amounts[state]} />, strong: state === 'unpaid' }))} />
    </section>
  )
}

export default StatementTape
