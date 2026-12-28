import type { AirconInput } from '../api/types.ts'

export const requestedAircon = '業主想加'

export function isRequestedAircon({ kind }: Pick<AirconInput, 'kind'>): boolean {
  return kind === requestedAircon
}

export function kilowatts(watts: number): string {
  return `${watts / 1000} kW`
}
