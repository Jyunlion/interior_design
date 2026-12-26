const digitValues: Record<string, number> = {
  零: 0, 〇: 0, 一: 1, 壹: 1, 二: 2, 貳: 2, 兩: 2, 三: 3, 參: 3, 叁: 3, 四: 4, 肆: 4, 五: 5, 伍: 5, 六: 6, 陸: 6, 七: 7, 柒: 7, 八: 8, 捌: 8, 九: 9, 玖: 9,
}

const placeValues: Record<string, number> = { 十: 10, 拾: 10, 百: 100, 佰: 100, 千: 1000, 仟: 1000, k: 1000, 萬: 10_000, 万: 10_000, w: 10_000 }

const numeral = Object.keys(digitValues).join('')
const plainNumber = String.raw`(?:\d{1,3}(?:,\d{3})+(?!\d)|\d+)(?:\.\d+)?`

export const amountPattern = String.raw`(?:(?:${plainNumber}|[${numeral}十拾]+)\s?(?:[萬万千仟百佰]|[kKwW](?![A-Za-z]))(?:[${numeral}]|[十拾百佰千仟]|\d)*|${plainNumber})`

export const countPattern = String.raw`(?:${plainNumber}|[${numeral}十拾]+)`

const parts = new RegExp(`${plainNumber}|[${numeral}]|[十拾百佰千仟萬万kw]`, 'g')

export function spokenNumber(text: string): number | null {
  const compact = text.normalize('NFKC').replace(/\s/g, '').toLowerCase()
  const found = compact.match(parts) ?? []
  if (found.length === 0 || found.join('') !== compact) {
    return null
  }
  let total = 0
  let section = 0
  let waiting: number | null = null
  let lastPlace = 0
  let afterZero = false
  for (const part of found) {
    const place = placeValues[part]
    if (place === undefined) {
      const value = digitValues[part] ?? Number(part.replaceAll(',', ''))
      if (value === 0 && part.length === 1 && found.length > 1) {
        afterZero = true
        continue
      }
      if (waiting !== null) {
        return null
      }
      waiting = value
      continue
    }
    if (place === 10_000) {
      if (section === 0 && waiting === null) {
        return null
      }
      total += (section + (waiting ?? 0)) * place
      section = 0
    } else {
      if (waiting === null && place !== 10) {
        return null
      }
      section += (waiting ?? 1) * place
    }
    waiting = null
    afterZero = false
    lastPlace = place
  }
  const shortened = waiting !== null && lastPlace > 10 && waiting < 10 && !afterZero
  return Math.round((total + section + (waiting ?? 0) * (shortened ? lastPlace / 10 : 1)) * 1000) / 1000
}
