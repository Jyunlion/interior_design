import type { LightInput, LightList, LightSpace } from '../api/types.ts'
import { lightsIn } from './brightness.ts'
import { isPluggedIn, isRequestedLight, isStripLight } from './lights.ts'

type Wired = Pick<LightInput, 'space' | 'kind' | 'quantity' | 'lengthCm'>

const sharedFeed = /軌道/

function pointsOf(light: Wired): number {
  return isStripLight(light) || sharedFeed.test(light.kind) ? 1 : light.quantity
}

export function wiringGap({ outlets, switch: switched, ...space }: LightSpace, listed: Wired[]): string {
  const lights = lightsIn(space, listed).filter((light) => !isRequestedLight(light) && !isPluggedIn(light.kind))
  const points = lights.reduce((sum, light) => sum + pointsOf(light), 0)
  if (points === 0) {
    return outlets > 0 ? `開關插座表有 ${outlets} 處燈具出線，這裡還沒排燈` : ''
  }
  const agrees = outlets === points || outlets === lights.length
  const counted = outlets === 0 ? '開關插座表沒有燈具出線' : agrees ? '' : `要 ${points} 處出線，開關插座表寫 ${outlets} 處`
  if (switched) {
    return counted
  }
  return counted ? `${counted}，也沒有開關` : '開關插座表沒有開關'
}

export type WiringGap = { space: string; text: string }

export function wiringGaps({ spaces, wiringListed, lights }: Pick<LightList, 'spaces' | 'wiringListed' | 'lights'>): WiringGap[] {
  if (!wiringListed || lights.length === 0) {
    return []
  }
  return spaces.map((space) => ({ space: space.name, text: wiringGap(space, lights) })).filter(({ text }) => text !== '')
}
