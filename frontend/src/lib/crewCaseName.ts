import type { CaseInput } from '../api/types.ts'

const titles = '(?:先生|小姐|太太|女士|夫婦|夫妻)'
const titledWord = new RegExp(`(^|[\\s・、，,/_（(-])\\p{Script=Han}{1,3}${titles}`, 'gu')
const titledSurname = new RegExp(`\\p{Script=Han}${titles}`, 'gu')
const shortestPlace = 3

function withoutClient(name: string, clientName: string): string {
  const client = clientName.trim()
  const named = client.length >= 2 ? name.replaceAll(client, ' ') : name
  const untitled = named.replace(titledWord, '$1').replace(titledSurname, '')
  const [surname = ''] = client
  return surname ? untitled.replaceAll(`${surname}宅`, ' ') : untitled
}

export function districtOf(address: string): string {
  return /[市縣](\p{Script=Han}{1,3}[區鄉鎮市])/u.exec(address)?.[1] ?? ''
}

export function districtHome(address: string): string {
  const district = districtOf(address)
  return district ? `${district}住宅` : ''
}

const shortestAddress = 7

function areaOf(address: string): string {
  const text = address.trim()
  return /^\p{Script=Han}{2}[市縣]/u.exec(text)?.[0] ?? (text.length <= shortestAddress ? text : '')
}

export function autoCaseName({ clientName = '', address = '' }: Partial<Pick<CaseInput, 'clientName' | 'address'>>): string {
  return districtHome(address) || [areaOf(address), clientName.trim()].filter(Boolean).join(' ')
}

export type CrewCaseName = { suggestion: string }

export function clientInCaseName({ name = '', clientName = '', address = '' }: Partial<Pick<CaseInput, 'name' | 'clientName' | 'address'>>): CrewCaseName | null {
  const stripped = withoutClient(name, clientName)
  if (stripped === name) {
    return null
  }
  const place = stripped.replace(/[（(]\s*[）)]/g, '').replace(/\s+/g, ' ').replace(/^[\s的家・、，,/_-]+|[\s・、，,/_-]+$/gu, '')
  return { suggestion: place.length >= shortestPlace ? place : districtHome(address) }
}
