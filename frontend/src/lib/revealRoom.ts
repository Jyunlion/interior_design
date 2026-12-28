import { revealHeading } from './reveal.ts'

export function revealRoom(space: string) {
  revealHeading([...document.querySelectorAll<HTMLElement>('[data-room]')].find(({ dataset }) => dataset.room === space))
}
