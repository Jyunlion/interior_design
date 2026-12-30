import { casePageApi } from '../api/casePage.ts'
import { quickApi } from '../api/quick.ts'
import type { CrewClaim, CrewContact } from '../api/types.ts'
import { payeeOptions, payeeTrade, type PayeeOption } from './crews.ts'
import { crewsOnDay } from './crewsOnDay.ts'
import { quickPayees } from './quickPayees.ts'
import { useLoaded, type Loaded, type Needed } from './useLoaded.ts'

export type PayeeChoices = {
  options: PayeeOption[]
  tradeOf: (payee: string, trade: string) => string | undefined
  needs?: Needed[]
  contacts: CrewContact[]
  onAliasAdded: (contact: CrewContact) => void
  suggested?: string[]
  claims?: CrewClaim[]
}

type Known = { caseId: number; day: string; contacts: Loaded<CrewContact[]>; inCase: string[] | null }

export function useUsualPayees({ caseId, day, contacts: contactsInfo, inCase }: Known): PayeeChoices {
  const usualInfo = useLoaded('expense-payees', quickApi.listPayees)
  const schedule = useLoaded(`schedule:${caseId}`, () => casePageApi.listCaseSchedule(caseId))
  const claims = useLoaded(`crew-claims:${caseId}`, () => casePageApi.listCrewClaims(caseId))
  const contacts = contactsInfo.value ?? []
  const usual = usualInfo.value ?? []
  const settled = inCase !== null && [contactsInfo, usualInfo, schedule].every(({ phase }) => phase !== 'loading')

  return {
    options: payeeOptions(contacts, [...new Set([...(inCase ?? []), ...usual.map(({ payee }) => payee)])]),
    tradeOf: (payee, trade) => payeeTrade(contacts, payee, trade),
    needs: [contactsInfo],
    contacts,
    claims: claims.value ?? [],
    onAliasAdded: (updated) => contactsInfo.set(contacts.map((contact) => (contact.id === updated.id ? updated : contact))),
    suggested: settled ? quickPayees({ onSite: crewsOnDay(schedule.value ?? [], day).map(({ crewName }) => crewName), inCase, usual, contacts }) : [],
  }
}
