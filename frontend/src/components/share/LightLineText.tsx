import type { LightInput } from '../../api/types.ts'
import { amountText, isRequestedLight, lightDetails, wattsText } from '../../lib/lights.ts'
import { specsText } from '../../lib/sharedSpecs.ts'
import { KelvinSwatch, LightSymbol, SymbolLine } from './EquipmentSymbols.tsx'
import '../../styles/outlets.css'

function LightLineText({ line }: { line: LightInput }) {
  if (isRequestedLight(line)) {
    return (
      <SymbolLine symbol={<LightSymbol kind={line.kind} />}>
        <p className="outlet-line">
          <span className="group__title">{line.purpose}</span>
          <span className="outlet-line__height">設計師整理中</span>
        </p>
      </SymbolLine>
    )
  }
  const { note, ...spec } = line
  const details = [wattsText(line) || '瓦數未定', specsText(lightDetails({ ...spec, note: '' }))].filter(Boolean).join('・')
  return (
    <SymbolLine symbol={<LightSymbol kind={line.kind} />}>
      <p className="outlet-line">
        <span className="group__title">
          {line.kind} {amountText(line)}
        </span>
        <span className="outlet-line__height">{line.kelvin === null ? '色溫未定' : <KelvinSwatch kelvin={line.kelvin} named />}</span>
      </p>
      {line.purpose && <p className="outlet-line__purpose">{line.purpose}</p>}
      {details && <p className="outlet-line__purpose muted">{details}</p>}
      {note && <p className="muted pre-wrap">備註：{note}</p>}
    </SymbolLine>
  )
}

export default LightLineText
