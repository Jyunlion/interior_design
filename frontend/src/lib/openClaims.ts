import type { CrewClaim, CrewContact } from '../api/types.ts'
import { claimPayee } from './crewClaims.ts'
import { contactForPayee } from './crews.ts'

export type OpenClaim = Pick<CrewClaim, 'id' | 'trade' | 'crewName' | 'claimant' | 'amount' | 'status'>

export function sameOpenClaim<T extends OpenClaim>(claims: T[], contacts: CrewContact[], payee: string, amount: number | null): T | undefined {
  const person = (name: string) => contactForPayee(contacts, name)?.name ?? name.trim()
  const paid = person(payee)
  return paid === '' || amount === null ? undefined : claims.find((claim) => claim.status === 'pending' && claim.amount === amount && [claimPayee(claim), claim.claimant].some((name) => person(name) === paid))
}
