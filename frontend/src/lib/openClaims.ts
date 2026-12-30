import type { CrewClaim, CrewContact } from '../api/types.ts'
import { claimPayee } from './crewClaims.ts'
import { contactForPayee } from './crews.ts'

export type OpenClaim = Pick<CrewClaim, 'id' | 'trade' | 'crewName' | 'claimant' | 'amount' | 'status'>

export function sameClaim<T extends OpenClaim>(claims: T[], contacts: CrewContact[], payee: string, amount: number | null): T | undefined {
  const person = (name: string) => contactForPayee(contacts, name)?.name ?? name.trim()
  const paid = person(payee)
  const sameClaims = claims.filter((claim) => claim.amount === amount && [claimPayee(claim), claim.claimant].some((name) => person(name) === paid))
  return paid === '' || amount === null ? undefined : sameClaims.find((claim) => claim.status === 'pending') ?? sameClaims.find((claim) => claim.status === 'recorded')
}
