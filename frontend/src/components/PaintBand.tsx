import type { ProposalColor } from '../api/types.ts'
import { textOn } from '../lib/colorMath.ts'

function PaintBand({ colors, label }: { colors: ProposalColor[]; label: string }) {
  return (
    <ul className="paint-band" aria-label={label}>
      {colors.map(({ name, hex }, index) => (
        <li key={index} style={{ backgroundColor: hex, color: textOn(hex) }}>
          {name || hex}
        </li>
      ))}
    </ul>
  )
}

export default PaintBand
