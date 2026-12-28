const excludedThing = /(?:不包含|不包括|未包含|不含|未含)(?!\s*(?:稅|營業稅|發票|料|材料|工料))/
const wholeScope = /^[\s(（※*]*(?:以上|上述|本報價|本工程|報價|工程)?(?:都|皆|均|並)?$/
const nextWord = /\s|總共|總計|合計|共計|共/

export function saysExcluded(text: string): boolean {
  const at = text.search(excludedThing)
  return at >= 0 && wholeScope.test(text.slice(0, at))
}

export function exclusionStart(text: string): number {
  const at = text.search(excludedThing)
  if (at < 0 || wholeScope.test(text.slice(0, at))) {
    return Math.min(at, 0)
  }
  const spaced = text.lastIndexOf(' ', at)
  const start = spaced >= 0 && wholeScope.test(text.slice(spaced, at)) ? spaced + 1 : at
  return /[(（][^)）]*$/.test(text.slice(0, start).slice(-60)) ? -1 : start
}

export function exclusionEnd(text: string): number {
  const word = excludedThing.exec(text)
  const from = word ? word.index + word[0].length : 0
  const spaces = text.slice(from).length - text.slice(from).trimStart().length
  const end = text.slice(from + spaces).search(nextWord)
  return end < 0 ? text.length : from + spaces + end
}

const mark = '[\\s,，、:：。.!！~～]'
const notMark = '[^\\s\\d,，、:：。.!！~～]'
const hello = new RegExp(`^${notMark}{0,8}?(?:您好|你好|妳好|早安|午安|晚安)${mark}*`)
const calledWithHello = new RegExp(`^${notMark}{0,4}?(?:設計師|老闆娘|老闆|小姐|先生|太太|大哥|大姐|各位|大家)好(?:${mark}+|$)`)
const called = new RegExp(`^${notMark}{0,4}?(?:設計師|老闆娘|老闆|小姐|先生|太太|大哥|大姐)(?:${mark}+|$)`)
const calledShort = new RegExp(`^[\\u4e00-\\u9fff]{1,2}[姐哥董](?:[,，:：!！~～]\\s*|$)`)
const westernHello = new RegExp(`^(?:hi|hello|hey|dear|哈囉|嗨|親愛的)(?:${mark}+|(?=[\\u4e00-\\u9fff])|$)`, 'i')
const westernName = new RegExp(`^(?:hi|hello|hey|dear|哈囉|嗨|親愛的)\\s*${notMark}{1,8}[,，:：!！~～]${mark}*`, 'i')
const whoIAm = new RegExp(`^我是${notMark}{1,6}(?:${mark}+|$)`)
const mostGreetings = 4

export function greetingLength(text: string, opening: boolean): number {
  const patterns = [...(opening ? [westernName] : []), westernHello, hello, calledWithHello, ...(opening ? [called, calledShort] : [])]
  let at = 0
  for (let round = 0; round < mostGreetings; round += 1) {
    const rest = text.slice(at)
    const found = [...patterns, ...(at > 0 ? [whoIAm] : [])].map((pattern) => pattern.exec(rest)?.[0].length ?? 0).find((length) => length > 0)
    if (!found) {
      break
    }
    at += found
  }
  return at
}
