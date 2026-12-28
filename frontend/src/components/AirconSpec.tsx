import type { AirconInput } from '../api/types.ts'
import { airconDetails, airconSpecText } from '../lib/aircons.ts'
import { specsText } from '../lib/sharedSpecs.ts'

function AirconSpec({ aircon }: { aircon: AirconInput }) {
  const details = specsText(airconDetails(aircon))
  return (
    <>
      {airconSpecText(aircon)}
      {details && <span className="muted">（{details}）</span>}
    </>
  )
}

export default AirconSpec
