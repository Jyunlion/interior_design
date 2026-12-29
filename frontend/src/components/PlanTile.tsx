import type { Case } from '../api/types.ts'
import { casePlace } from '../lib/casePlace.ts'
import '../styles/plan-tile.css'

const plans = [
  { room: 'M28 19h20v13H28z', walls: 'M8 6h40v26H8zM8 19h8M28 6v26M28 19h20M16 19v8a8 8 0 0 0 8-8h4' },
  { room: 'M8 6h26v12H8z', walls: 'M8 6h26v12h14v14H8zM8 18h12M34 18v4M27 18v7a7 7 0 0 0 7-7' },
  { room: 'M35 11h17v16H35z', walls: 'M4 11h48v16H4zM18 11v7M35 11v7M18 18h7a7 7 0 0 1-7 7M35 24v3' },
  { room: 'M8 6h12v26H8z', walls: 'M8 6h12v11h16V6h12v26H8zM20 17v6M36 17v15M20 30v2M20 23h7a7 7 0 0 1-7 7' },
  { room: 'M20 19h16v13H20z', walls: 'M6 6h44v13H36v13H20V19H6zM20 6v5M36 6v13M27 19v-7a7 7 0 0 0-7 7' },
  { room: 'M24 6h13l11 11v3H24z', walls: 'M8 6h29l11 11v15H8zM24 6v14M31 20h17M24 32v-4M24 20h7a7 7 0 0 1-7 7' },
]

const turns = ['', 'translate(56 0) scale(-1 1)', 'translate(0 38) scale(1 -1)', 'translate(56 38) scale(-1 -1)']

function PlanTile({ of }: { of: Pick<Case, 'id' | 'name' | 'clientName' | 'address'> }) {
  const { room, walls } = plans[of.id % plans.length]
  return (
    <span className="plan-tile" data-place={casePlace(of)} aria-hidden="true">
      <svg className="plan-tile__plan" viewBox="0 0 56 38">
        <g transform={turns[Math.floor(of.id / plans.length) % turns.length]}>
          <path className="plan-tile__room" d={room} />
          <path d={walls} />
        </g>
      </svg>
    </span>
  )
}

export default PlanTile
