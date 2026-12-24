import { halfWidth } from './format.ts'

type Fraction = { over: bigint; under: bigint }

const longestSum = 100

const token = /(\d+(?:\.\d+)?|\.\d+)|([-+*/()])/y

function greatestCommon(a: bigint, b: bigint): bigint {
  let [large, small] = [a < 0n ? -a : a, b]
  while (small > 0n) {
    ;[large, small] = [small, large % small]
  }
  return large || 1n
}

function fraction(over: bigint, under: bigint): Fraction {
  const sign = under < 0n ? -1n : 1n
  const common = greatestCommon(over, under * sign)
  return { over: (over * sign) / common, under: (under * sign) / common }
}

function readNumber(text: string): Fraction {
  const [whole, decimals = ''] = text.split('.')
  return fraction(BigInt(whole + decimals), 10n ** BigInt(decimals.length))
}

function tokensOf(text: string): string[] | null {
  const tokens: string[] = []
  let at = 0
  while (at < text.length) {
    token.lastIndex = at
    const found = token.exec(text)
    if (!found) {
      return null
    }
    tokens.push(found[0])
    at = token.lastIndex
  }
  return tokens
}

function calculate(tokens: string[]): Fraction | null {
  let at = 0

  function part(): Fraction | null {
    const next = tokens[at]
    at += 1
    if (next === '-' || next === '+') {
      const value = part()
      return value && next === '-' ? { ...value, over: -value.over } : value
    }
    if (next === '(') {
      const value = sum()
      at += 1
      return tokens[at - 1] === ')' ? value : null
    }
    return next !== undefined && /\d/.test(next) ? readNumber(next) : null
  }

  function product(): Fraction | null {
    let left = part()
    while (left && (tokens[at] === '*' || tokens[at] === '/')) {
      const times = tokens[at] === '*'
      at += 1
      const right = part()
      if (!right || (!times && right.over === 0n)) {
        return null
      }
      left = times ? fraction(left.over * right.over, left.under * right.under) : fraction(left.over * right.under, left.under * right.over)
    }
    return left
  }

  function sum(): Fraction | null {
    let left = product()
    while (left && (tokens[at] === '+' || tokens[at] === '-')) {
      const sign = tokens[at] === '+' ? 1n : -1n
      at += 1
      const right = product()
      left = right && fraction(left.over * right.under + sign * right.over * left.under, left.under * right.under)
    }
    return left
  }

  const value = sum()
  return at === tokens.length ? value : null
}

export function isSum(text: string): boolean {
  return /^\s*[=＝]/.test(text)
}

export function computeSum(text: string, decimals: number): string | null {
  const cleaned = halfWidth(text).replace(/[,\s]/g, '').replaceAll('×', '*').replaceAll('÷', '/')
  if (!cleaned.startsWith('=') || cleaned.length > longestSum) {
    return null
  }
  const tokens = tokensOf(cleaned.slice(1))
  const value = tokens && calculate(tokens)
  if (!value) {
    return null
  }
  const scale = 10n ** BigInt(decimals)
  const size = value.over < 0n ? -value.over : value.over
  const scaled = (size * scale * 2n + value.under) / (value.under * 2n)
  if (scaled > BigInt(Number.MAX_SAFE_INTEGER)) {
    return null
  }
  return String(Number((value.over < 0n ? -scaled : scaled)) / Number(scale))
}
