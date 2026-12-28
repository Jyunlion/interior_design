import { halfWidth } from './format.ts'

const plain = (text: string) => halfWidth(text).trim().replace(/\s+/g, ' ').toLowerCase()

export function sameNameFirst<T extends { name: string }>(found: T[], query: string): T[] {
  const wanted = plain(query)
  return wanted ? [...found.filter(({ name }) => plain(name) === wanted), ...found.filter(({ name }) => plain(name) !== wanted)] : found
}
