import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type RefObject, type SyntheticEvent } from 'react'
import { useLatestCallback } from './useLatestCallback.ts'

export type Save = () => Promise<boolean>

export type UnsavedEdit = {
  dirty: boolean
  what: string
  save?: Save
  undo?: Save
  element: RefObject<HTMLElement | null>
  notSent?: boolean
}

export type UnsavedEditsRegistry = {
  add: (edit: RefObject<UnsavedEdit>) => () => void
  pending: () => UnsavedEdit[]
  ask: (send?: () => void) => void
  askToLeave: (edits: UnsavedEdit[], leave: () => void) => void
}

export const UnsavedEditsContext = createContext<UnsavedEditsRegistry | null>(null)

export function differs(current: unknown, saved: unknown): boolean {
  return JSON.stringify(current) !== JSON.stringify(saved)
}

export function isUnsaved({ dirty, element }: UnsavedEdit): boolean {
  return dirty || [...(element.current?.querySelectorAll('input') ?? [])].some(({ validity }) => validity.customError)
}

function complete(element: HTMLElement | null): boolean {
  return !(element instanceof HTMLFormElement) || element.noValidate || element.checkValidity()
}

function useOneAtATime(save: Save | undefined): Save | undefined {
  const running = useRef<Promise<boolean> | null>(null)
  const latest = useLatestCallback(async () => (save ? save() : false))
  const once = useCallback(() => {
    running.current ??= latest().finally(() => {
      running.current = null
    })
    return running.current
  }, [latest])
  return save && once
}

export function useUnsavedEdit(edit: UnsavedEdit): Save {
  const registry = useContext(UnsavedEditsContext)
  const save = useOneAtATime(edit.save && (async () => complete(edit.element.current) && (await edit.save?.()) === true))
  const current = { ...edit, save }
  const latest = useRef(current)
  useLayoutEffect(() => {
    latest.current = current
  })
  useEffect(() => registry?.add(latest), [registry])
  return save ?? nothingToSave
}

const nothingToSave: Save = async () => false

type Typing = {
  value: unknown
  saved?: unknown
  what: string
  save?: Save
  undo?: Save
}

export function useKeepTyping<E extends HTMLElement = HTMLFormElement>({ value, saved, ...edit }: Typing) {
  const element = useRef<E>(null)
  const [opened] = useState(value)
  const save = useUnsavedEdit({ ...edit, dirty: differs(value, saved === undefined ? opened : saved), element, notSent: true })
  const submit = (event?: SyntheticEvent) => {
    event?.preventDefault()
    return save()
  }
  return { form: element, submit }
}

function toSend(registry: UnsavedEditsRegistry): UnsavedEdit[] {
  return registry.pending().filter(({ notSent }) => !notSent)
}

export function useGuardedSend<Args extends unknown[]>(send: (...args: Args) => unknown): (...args: Args) => void {
  const registry = useContext(UnsavedEditsContext)
  const latest = useLatestCallback(send)
  return useCallback(
    (...args: Args) => {
      if (registry && toSend(registry).length > 0) {
        registry.ask(() => void latest(...args))
      } else {
        void latest(...args)
      }
    },
    [registry, latest],
  )
}

export function useNothingUnsaved(): (event?: SyntheticEvent) => boolean {
  const registry = useContext(UnsavedEditsContext)
  return useCallback(
    (event) => {
      if (!registry || toSend(registry).length === 0) {
        return true
      }
      event?.preventDefault()
      registry.ask()
      return false
    },
    [registry],
  )
}

export function useGuardedClose<Args extends unknown[]>(area: RefObject<HTMLElement | null>, close: (...args: Args) => void): (...args: Args) => void {
  const registry = useContext(UnsavedEditsContext)
  return useLatestCallback((...args: Args) => {
    const inside = registry?.pending().filter(({ element }) => element.current && area.current?.contains(element.current)) ?? []
    if (registry && inside.length > 0) {
      registry.askToLeave(inside, () => close(...args))
    } else {
      close(...args)
    }
  })
}
