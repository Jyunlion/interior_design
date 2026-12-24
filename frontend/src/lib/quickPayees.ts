import type { CrewContact, ExpensePayee } from '../api/types.ts'
import { contactForPayee } from './crews.ts'

const commonSuppliers = ['五金行', '建材行', '水電材料行', '燈具行']
const shown = 9
const likelyCrews = 3
const knownSuppliers = 4

type Known = { onSite: string[]; inCase: string[]; usual: ExpensePayee[]; contacts: CrewContact[] }

export function quickPayees({ onSite, inCase, usual, contacts }: Known): string[] {
  const isCrew = (payee: string) => contactForPayee(contacts, payee) !== undefined
  const known = [...inCase, ...usual.map(({ payee }) => payee)].map((payee) => payee.trim())
  const crews = [...new Set([...onSite.map((name) => name.trim()), ...known.filter(isCrew)])].filter(Boolean).slice(0, likelyCrews)
  const suppliers = [...new Set(known.filter((payee) => payee && !isCrew(payee) && !crews.includes(payee)))].slice(0, knownSuppliers)
  const common = commonSuppliers.filter((name) => !suppliers.some((supplier) => supplier.includes(name)))
  const groups = onSite.length > 0 || suppliers.length === 0 ? [crews, suppliers] : [suppliers, crews]
  return [...groups.flat(), ...common].slice(0, shown)
}
