import type { OutletInput } from '../api/types.ts'
import { heightText } from '../lib/outlets.ts'
import '../styles/outlets.css'

function OutletSpec({ outlet }: { outlet: OutletInput }) {
  return (
    <>
      {outlet.kind} ×{outlet.quantity}・{outlet.purpose && `${outlet.purpose}・`}
      <span className="outlet-spec__height">{heightText(outlet.heightCm)}</span>
    </>
  )
}

export default OutletSpec
