import type { Case } from '../api/types.ts'

const afterCity = /[縣市]([\u4e00-\u9fff]{1,3}?[區鄉鎮市])/
const district = /([\u4e00-\u9fff](?!社)[\u4e00-\u9fff][區鄉鎮])/
const words = /[\u4e00-\u9fffA-Za-z]+/

function withoutSuffix(place: string): string {
  return place.length > 2 ? place.slice(0, -1) : place
}

export function casePlace({ name, clientName, address }: Pick<Case, 'name' | 'clientName' | 'address'>): string {
  const place = afterCity.exec(address)?.[1] ?? district.exec(address)?.[1] ?? district.exec(name)?.[1]
  if (place) {
    return withoutSuffix(place)
  }
  const word = words.exec(name)?.[0] ?? words.exec(clientName)?.[0] ?? ''
  return word.length > 3 ? word.slice(0, 2) : word
}
