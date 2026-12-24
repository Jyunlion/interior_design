import type { ProposalSection } from '../../api/types.ts'

function Swatches({ section, small }: { section: ProposalSection; small?: boolean }) {
  if (section.colors.length === 0) {
    return null
  }
  return (
    <ul className={`present-swatches${small ? ' present-swatches--small' : ''}`} aria-label={`${section.name}配色`}>
      {section.colors.map((color, index) => (
        <li key={index}>
          <span className="present-swatches__sample" style={{ backgroundColor: color.hex }} />
          <span>{color.name || color.hex}</span>
        </li>
      ))}
    </ul>
  )
}

export default Swatches
