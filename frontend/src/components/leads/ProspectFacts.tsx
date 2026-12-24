import type { IntakeFact } from '../../lib/intakeLifestyle.ts'

function ProspectFacts({ facts, stacked = false }: { facts: IntakeFact[]; stacked?: boolean }) {
  return (
    <dl className={`prospect-facts${stacked ? ' prospect-facts--stacked' : ''}`}>
      {facts.map(({ title, text }) => (
        <div key={title}>
          <dt>{title}</dt>
          <dd>{text}</dd>
        </div>
      ))}
    </dl>
  )
}

export default ProspectFacts
