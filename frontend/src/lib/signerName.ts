import { createContext, useContext, useMemo, useState } from 'react'

export type SignerMemory = { initial: string; remember: (name: string) => void }

const keyPrefix = 'shareSignerName:'
const lastClientKey = 'shareSignerLastClient'
const crewKeyPrefix = 'crewSignerName:'
export const maxSignerNameLength = 40

export const noSignerMemory: SignerMemory = { initial: '', remember: () => undefined }

export const SignerNameContext = createContext<SignerMemory>(noSignerMemory)

export function signerScope(caseInfo: { name: string; address: string }): string {
  return `${caseInfo.name}|${caseInfo.address}`
}

function readItem(key: string): string {
  try {
    return localStorage.getItem(key) ?? ''
  } catch {
    return ''
  }
}

function writeItem(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    return
  }
}

function cleanName(name: string): string {
  return name.trim().slice(0, maxSignerNameLength)
}

export function loadLastClientName(): string {
  return cleanName(readItem(lastClientKey))
}

export function saveLastClientName(name: string): void {
  const trimmed = cleanName(name)
  if (trimmed) {
    writeItem(lastClientKey, trimmed)
  }
}

export function loadSignerName(scope: string): string {
  return cleanName(readItem(keyPrefix + scope)) || loadLastClientName()
}

export function saveSignerName(scope: string, name: string): void {
  const trimmed = cleanName(name)
  if (!trimmed) {
    return
  }
  writeItem(keyPrefix + scope, trimmed)
  saveLastClientName(trimmed)
}

export function signerMemory(scope: string): SignerMemory {
  return { initial: loadSignerName(scope), remember: (name) => saveSignerName(scope, name) }
}

export function useSignerName(prefill?: string): [string, (name: string) => void, (name: string) => void] {
  const memory = useContext(SignerNameContext)
  const [name, setName] = useState(prefill ?? memory.initial)
  return [name, setName, memory.remember]
}

function loadCrewSignerName(token: string): string {
  return cleanName(readItem(crewKeyPrefix + token))
}

export function useCrewSignerMemory(token: string, fallback: string): SignerMemory {
  const [initial, setInitial] = useState(() => loadCrewSignerName(token) || cleanName(fallback))
  return useMemo(
    () => ({
      initial,
      remember: (name: string) => {
        const trimmed = cleanName(name)
        if (trimmed) {
          writeItem(crewKeyPrefix + token, trimmed)
          setInitial(trimmed)
        }
      },
    }),
    [initial, token],
  )
}

export type SignerField = {
  name: string
  editing: boolean
  shared: boolean
  edit: () => void
  setName: (name: string) => void
  remember: (name: string) => void
}

export const sharedSignerInputId = 'signer-name'

export const SharedSignerFieldContext = createContext<SignerField | null>(null)

function useLocalSignerField(memory: SignerMemory, shared: boolean): SignerField {
  const [draft, setDraft] = useState<string | null>(memory.initial ? null : '')
  const [remembered, setRemembered] = useState('')
  const known = remembered || memory.initial
  return {
    name: draft ?? known,
    editing: draft !== null,
    shared,
    edit: () => setDraft(known),
    setName: setDraft,
    remember: (name) => {
      memory.remember(name)
      setRemembered(cleanName(name))
      setDraft(null)
    },
  }
}

export function useSharedSignerFieldState(memory: SignerMemory): SignerField {
  return useLocalSignerField(memory, true)
}

export function useClientSignerFieldState(knownName: string): SignerField {
  const memory = useContext(SignerNameContext)
  return useLocalSignerField({ initial: memory.initial || cleanName(knownName), remember: memory.remember }, false)
}

export function useSignerField(): SignerField {
  const memory = useContext(SignerNameContext)
  const shared = useContext(SharedSignerFieldContext)
  const local = useLocalSignerField(memory, false)
  return shared ?? local
}

export function missingNameError(field: SignerField): string {
  if (!field.shared) {
    return '請輸入您的姓名'
  }
  document.getElementById(sharedSignerInputId)?.focus()
  return '請先在最上面填您的姓名'
}
