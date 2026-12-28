import type { LightInput } from '../../api/types.ts'
import { amountText, isRequestedLight, kelvinText, kelvinTone, lengthMissing, lightDetails, wattsText } from '../../lib/lights.ts'
import { specsText } from '../../lib/sharedSpecs.ts'
import '../../styles/outlets.css'

function LightLineText({ line }: { line: LightInput }) {
  if (isRequestedLight(line)) {
    return (
      <p className="outlet-line">
        <span className="group__title">{line.purpose}</span>
        <span className="outlet-line__height">設計師整理中</span>
      </p>
    )
  }
  const { note, ...spec } = line
  const color = [kelvinText(line.kelvin), kelvinTone(line.kelvin)].filter(Boolean).join(' ')
  const details = [wattsText(line), specsText(lightDetails({ ...spec, note: '' }))].filter(Boolean).join('・')
  return (
    <>
      <p className="outlet-line">
        <span className="group__title">
          {line.kind} {amountText(line)}
        </span>
        <span className="outlet-line__height">{color || (lengthMissing(line) ? '' : '色溫未定')}</span>
      </p>
      {line.purpose && <p className="outlet-line__purpose">{line.purpose}</p>}
      {details && <p className="outlet-line__purpose muted">{details}</p>}
      {note && <p className="muted pre-wrap">備註：{note}</p>}
    </>
  )
}

export default LightLineText
