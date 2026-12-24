import { fireEvent, screen, within } from '@testing-library/react'

type About = { about?: string; within?: HTMLElement }

const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export function openRowMenu({ about = '', within: area }: About = {}): HTMLElement {
  const scope = area ? within(area) : screen
  const trigger = scope.getByRole('button', { name: new RegExp(`^更多：.*${literal(about)}`) })
  fireEvent.click(trigger)
  return document.getElementById(trigger.getAttribute('aria-controls') ?? '') as HTMLElement
}

export function pickFromRowMenu(action: string | RegExp, options?: About): void {
  fireEvent.click(within(openRowMenu(options)).getByRole('menuitem', { name: action }))
}

export async function findRowMenu(about = ''): Promise<HTMLElement> {
  return screen.findByRole('button', { name: new RegExp(`^更多：.*${literal(about)}`) })
}
