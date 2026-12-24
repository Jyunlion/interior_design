import { roomsNamedIn } from './roomNames.ts'

export function spaceInText(text: string, spaces: string[]): string | null {
  const [named] = spaces
    .map((space) => ({ space, at: text.indexOf(space) }))
    .filter(({ space, at }) => space !== '' && at >= 0)
    .sort((a, b) => a.at - b.at || b.space.length - a.space.length)
  if (named) {
    return named.space
  }
  const alike = roomsNamedIn(text, spaces.map((name) => ({ name }))) ?? []
  return alike.length === 1 ? spaces[alike[0]] : null
}
