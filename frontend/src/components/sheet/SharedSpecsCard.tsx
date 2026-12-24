import type { SharedSpecs } from '../../lib/sharedSpecs.ts'
import '../../styles/sheets.css'

function SharedSpecsCard({ name, shared: { specs, everyone } }: { name: string; shared: SharedSpecs }) {
  if (specs.length === 0) {
    return null
  }
  return (
    <section className="shared-specs" aria-label={name}>
      <p>
        <strong>{name}</strong>
        {!everyone && <span className="muted">不同的寫在各列</span>}
      </p>
      <p>
        {specs.map(({ label, text }) => (
          <span key={label}>
            <span className="muted">{label}</span> {text}
          </span>
        ))}
      </p>
    </section>
  )
}

export default SharedSpecsCard
