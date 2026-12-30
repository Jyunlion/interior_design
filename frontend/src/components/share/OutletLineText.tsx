import type { OutletInput } from '../../api/types.ts'
import { heightText, heightUndecided, requestedKind } from '../../lib/outlets.ts'
import { OutletSymbol, SymbolLine } from './EquipmentSymbols.tsx'
import '../../styles/outlets.css'

function OutletLineText({ line, settled = false }: { line: OutletInput; settled?: boolean }) {
  const requested = line.kind === requestedKind
  return (
    <SymbolLine symbol={<OutletSymbol kind={line.kind} />}>
      <p className="outlet-line">
        <span className="group__title">
          {requested ? line.purpose : line.kind}
          {!requested && ` ×${line.quantity}`}
        </span>
        <span className="outlet-line__height">{requested ? '設計師整理中' : settled && line.heightCm === null && !heightUndecided(line) ? '' : heightText(line.heightCm)}</span>
      </p>
      {!requested && line.purpose && <p className="outlet-line__purpose">{line.purpose}</p>}
      {line.note && <p className="muted pre-wrap">備註：{line.note}</p>}
    </SymbolLine>
  )
}

export default OutletLineText
