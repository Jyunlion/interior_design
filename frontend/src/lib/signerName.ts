import { createContext, useContext, useState } from 'react'

export type SignerMemory = { initial: string; remember: (name: string) => void }

const keyPrefix = 'shareSignerName:'
const lastClientKey = 'shareSignerLastClient'
const maxNameLength = 50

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
  return name.trim().slice(0, maxNameLength)
}

export function loadLastClientName(): string {
  return readItem(lastClientKey)
}

export function saveLastClientName(name: string): void {
  const trimmed = cleanName(name)
  if (trimmed) {
    writeItem(lastClientKey, trimmed)
  }
}

export function loadSignerName(scope: string): string {
  return readItem(keyPrefix + scope) || loadLastClientName()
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
