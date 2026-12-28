import { load, store } from './deviceStore.ts'

const skipsKey = 'wrapUpSkips'

type Kept = { day: string; keys: string[] }

export function loadSkips(day: string): string[] {
  const kept = load<Kept>(skipsKey, (value) => typeof value.day === 'string' && Array.isArray(value.keys) && value.keys.every((key) => typeof key === 'string'))
  return kept?.day === day ? kept.keys : []
}

export function skip(day: string, key: string): void {
  store(skipsKey, { day, keys: [...loadSkips(day).filter((other) => other !== key), key] } satisfies Kept)
}

export function unskip(day: string, key: string): void {
  store(skipsKey, { day, keys: loadSkips(day).filter((other) => other !== key) } satisfies Kept)
}
