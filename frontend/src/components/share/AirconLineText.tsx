import type { AirconInput } from '../../api/types.ts'
import { airconHeatText, airconLinesText, airconNameText, coolingText } from '../../lib/aircons.ts'
import { isRequestedAircon } from '../../lib/airconUnits.ts'
import '../../styles/outlets.css'

function AirconLineText({ line }: { line: AirconInput }) {
  if (isRequestedAircon(line)) {
    return (
      <p className="outlet-line">
        <span className="group__title">{line.place}</span>
        <span className="outlet-line__height">設計師整理中</span>
      </p>
    )
  }
  const heat = airconHeatText(line)
  return (
    <>
      <p className="outlet-line">
        <span className="group__title">{airconNameText(line)}</span>
        <span className="outlet-line__height">{coolingText(line.coolingW)}</span>
      </p>
      <p className="outlet-line__purpose">{line.place || '室內機位置未定'}</p>
      <p className="outlet-line__purpose">{airconLinesText(line)}</p>
      {heat && <p className="outlet-line__purpose muted">{heat}</p>}
      {line.note && <p className="muted pre-wrap">備註：{line.note}</p>}
    </>
  )
}

export default AirconLineText
