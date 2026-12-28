import type { LightInput } from '../api/types.ts'
import { lightDetails, lightSpecText } from '../lib/lights.ts'
import { specsText } from '../lib/sharedSpecs.ts'

function LightSpec({ light }: { light: LightInput }) {
  const details = specsText(lightDetails(light))
  return (
    <>
      {lightSpecText(light)}
      {details && <span className="muted">（{details}）</span>}
    </>
  )
}

export default LightSpec
