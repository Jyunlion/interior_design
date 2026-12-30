import type { CabinetInput } from '../api/types.ts'
import { cabinetDetails, isRequested, makingText, sizeText } from '../lib/cabinets.ts'
import { unbrokenSize } from '../lib/unbrokenSize.ts'
import '../styles/cabinets.css'

function CabinetSpec({ cabinet }: { cabinet: CabinetInput }) {
  const requested = isRequested(cabinet)
  return (
    <span className="cabinet-line">
      <span className="cabinet-line__head">
        <span className="group__title">{cabinet.name}</span>
        <span className="muted">{requested ? '設計師整理中' : makingText(cabinet)}</span>
      </span>
      {!requested && <span className="cabinet-line__size">{unbrokenSize(sizeText(cabinet))}</span>}
      {cabinetDetails(cabinet).map(({ label, text }) => (
        <span key={label}>
          {label}：{text}
        </span>
      ))}
    </span>
  )
}

export default CabinetSpec
