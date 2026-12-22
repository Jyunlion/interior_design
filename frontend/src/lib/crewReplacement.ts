import type { CrewContact } from '../api/types.ts'
import { contactNames } from './crews.ts'

function plainName(name: string): string {
  return name.replace(/\s+/g, '')
}

function inSameContact(contacts: CrewContact[], a: string, b: string): boolean {
  return contacts.some((contact) => {
    const names = contactNames(contact).map(plainName)
    return names.includes(plainName(a)) && names.includes(plainName(b))
  })
}

export type CrewRename = 'none' | 'known' | 'unknown'

export function crewRename(contacts: CrewContact[], before: string, after: string): CrewRename {
  if (plainName(before) === '' || plainName(before) === plainName(after)) {
    return 'none'
  }
  return inSameContact(contacts, before, after) ? 'known' : 'unknown'
}
