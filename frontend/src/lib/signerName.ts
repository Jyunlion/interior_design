import { createContext, useContext, useState } from 'react'

export type SignerMemory = { initial: string; remember: (name: string) => void }

const keyPrefix = 'shareSignerName:'
const maxNameLength = 50

export const noSignerMemory: SignerMemory = { initial: '', remember: () => undefined }

export const SignerNameContext = createContext<SignerMemory>(noSignerMemory)

export function signerScope(caseInfo: { name: string; address: string }): string {
  return `${caseInfo.name}|${caseInfo.address}`
}

export function loadSignerName(scope: string): string {
  try {
    return localStorage.getItem(keyPrefix + scope) ?? ''
  } catch {
    return ''
  }
}

export function saveSignerName(scope: string, name: string): void {
  const trimmed = name.trim().slice(0, maxNameLength)
  if (!trimmed) {
    return
  }
  try {
    localStorage.setItem(keyPrefix + scope, trimmed)
  } catch {
    return
  }
}

export function signerMemory(scope: string): SignerMemory {
  return { initial: loadSignerName(scope), remember: (name) => saveSignerName(scope, name) }
}

export function useSignerName(prefill?: string): [string, (name: string) => void, (name: string) => void] {
  const memory = useContext(SignerNameContext)
  const [name, setName] = useState(prefill ?? memory.initial)
  return [name, setName, memory.remember]
}
