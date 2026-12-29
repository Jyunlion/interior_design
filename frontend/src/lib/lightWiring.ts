import type { LightInput, LightList, LightSpace, Outlet } from '../api/types.ts'
import { lightsIn } from './brightness.ts'
import { foldText } from './clientList.ts'
import { isPluggedIn, isRequestedLight, isStripLight } from './lights.ts'

type Wired = Pick<LightInput, 'space' | 'kind' | 'quantity' | 'lengthCm'>

export const feedKind = '燈具出線'

const sharedFeed = /軌道/

function pointsOf(light: Wired): number {
  return isStripLight(light) || sharedFeed.test(light.kind) ? 1 : light.quantity
}

export type WiringFix = { outlets: number | null; switch: boolean; label: string }

type Wiring = { text: string; fix: WiringFix | null }

function wiringOf({ outlets, switch: switched, ...space }: LightSpace, listed: Wired[]): Wiring | null {
  const lights = lightsIn(space, listed).filter((light) => !isRequestedLight(light) && !isPluggedIn(light.kind))
  const points = lights.reduce((sum, light) => sum + pointsOf(light), 0)
  if (points === 0) {
    return outlets > 0 ? { text: `開關插座表留了 ${outlets} 處出線，這張表還沒排燈`, fix: null } : null
  }
  const agrees = outlets === points || outlets === lights.length
  if (agrees && switched) {
    return null
  }
  const wanted = agrees ? null : outlets < lights.length ? lights.length : points
  const texts = [
    !agrees && `這張表有 ${lights.length} 組燈${points > lights.length ? `共 ${points} 盞` : ''}，開關插座表${outlets === 0 ? '沒有燈具出線' : `寫 ${outlets} 處出線`}`,
    !switched && (agrees ? '開關插座表沒有開關' : '也沒有開關'),
  ]
  const label = agrees ? '開關插座表加上開關' : `開關插座表改成 ${wanted} 處出線${switched ? '' : '，加上開關'}`
  return { text: texts.filter(Boolean).join('，'), fix: { outlets: wanted, switch: !switched, label } }
}

export function wiringGap(space: LightSpace, listed: Wired[]): string {
  return wiringOf(space, listed)?.text ?? ''
}

export type WiringGap = { space: LightSpace; text: string; fix: WiringFix | null }

export function wiringGaps({ spaces, wiringListed, lights }: Pick<LightList, 'spaces' | 'wiringListed' | 'lights'>): WiringGap[] {
  if (!wiringListed || lights.length === 0) {
    return []
  }
  return spaces.flatMap((space) => {
    const found = wiringOf(space, lights)
    return found ? [{ space, ...found }] : []
  })
}

export function feedChanges<O extends Pick<Outlet, 'space' | 'kind' | 'quantity'>>(outlets: O[], space: LightSpace, wanted: number): O[] {
  const rows = lightsIn(space, outlets).filter(({ kind }) => foldText(kind) === feedKind)
  const [first, ...rest] = rows
  if (!first) {
    return []
  }
  const others = rest.reduce((sum, { quantity }) => sum + quantity, 0)
  if (wanted > others) {
    return [{ ...first, quantity: wanted - others }]
  }
  return [{ ...first, quantity: wanted }, ...rest.map((row) => ({ ...row, quantity: 0 }))]
}
