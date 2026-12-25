import { useEffect, useState } from 'react'
import { clearOpenedRooms, loadOpenedRooms, saveOpenedRooms } from './localDrafts.ts'

type Memory = { kind: string; token: string; remember: boolean; finished: boolean }

function together(...lists: string[][]): string[] {
  return [...new Set(lists.flat())]
}

export function useOpenRooms(version: string, openAtFirst: (opened: string[]) => string[], { kind, token, remember, finished }: Memory) {
  const [state, setState] = useState(() => startingWith(remember ? loadOpenedRooms(kind, token) : []))

  function startingWith(opened: string[]) {
    const open = openAtFirst(opened)
    return { version, open, opened: together(opened, open) }
  }

  if (state.version !== version) {
    setState(startingWith(state.opened))
  }

  const { open, opened } = state

  useEffect(() => {
    if (finished) {
      clearOpenedRooms(kind, token)
    } else if (remember) {
      saveOpenedRooms(kind, token, opened)
    }
  }, [kind, token, remember, finished, opened])

  function show(spaces: string[]) {
    setState({ version, open: spaces, opened: together(opened, spaces) })
  }

  return {
    open,
    opened,
    show,
    toggle: (space: string) => show(open.includes(space) ? open.filter((other) => other !== space) : [...open, space]),
  }
}

export type OpenRooms = ReturnType<typeof useOpenRooms>
