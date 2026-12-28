import type { AirconCircuit, AirconInput, OutletInput } from '../api/types.ts'
import { foldText } from './clientList.ts'
import { outletKinds } from './outlets.ts'

const circuitWord = '迴路'
const circuitKind = outletKinds.find(({ kind }) => kind.includes(circuitWord))?.kind ?? ''
const circuitHeightCm = 220

export type CircuitGap = { space: string; needed: number; listed: number }

export function circuitsNeeded(aircons: Pick<AirconInput, 'space' | 'quantity' | 'power'>[]): AirconCircuit[] {
  return aircons.filter(({ power }) => power.includes(circuitWord)).map(({ space, quantity }) => ({ space, quantity }))
}

export function circuitsListed(outlets: Pick<OutletInput, 'space' | 'kind' | 'quantity' | 'purpose' | 'note'>[]): AirconCircuit[] {
  return outlets.filter(({ kind, purpose, note }) => kind.includes(circuitWord) && /冷氣|空調/.test(`${kind}${purpose}${note}`)).map(({ space, quantity }) => ({ space, quantity }))
}

function totalIn(circuits: AirconCircuit[], space: string): number {
  return circuits.filter((circuit) => foldText(circuit.space) === foldText(space)).reduce((sum, { quantity }) => sum + quantity, 0)
}

export function circuitGaps(needed: AirconCircuit[], listed: AirconCircuit[]): CircuitGap[] {
  const spaces = new Map([...needed, ...listed].map(({ space }) => [foldText(space), space]))
  return [...spaces.values()].map((space) => ({ space, needed: totalIn(needed, space), listed: totalIn(listed, space) })).filter((gap) => gap.needed !== gap.listed)
}

export function circuitGapText({ space, needed, listed }: CircuitGap): string {
  return `${space}：冷氣要 ${needed} 迴，開關插座表${listed === 0 ? '沒有' : `寫 ${listed} 迴`}`
}

export function missingCircuits(gaps: CircuitGap[]): OutletInput[] {
  return gaps.filter(({ needed, listed }) => needed > listed).map(({ space, needed, listed }) => ({ space, kind: circuitKind, quantity: needed - listed, heightCm: circuitHeightCm, purpose: '冷氣', note: '' }))
}
