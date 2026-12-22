import { type CrewHold, crewHoldsTitle } from '../../lib/crewHolds.ts'

function CrewHolds({ holds }: { holds: CrewHold[] }) {
  if (holds.length === 0) {
    return null
  }
  return (
    <section className="notice notice--warning crew-holds" aria-label={crewHoldsTitle}>
      <h2>{crewHoldsTitle}</h2>
      <ul>
        {holds.map((hold) => (
          <li key={hold.key}>
            <strong>{hold.what}</strong>：{hold.why}
          </li>
        ))}
      </ul>
    </section>
  )
}

export default CrewHolds
