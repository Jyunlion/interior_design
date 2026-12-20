const tradeSuffixes = ['工程', '工班', '師傅', '師', '工', '類']

const tradeAliases: Record<string, string> = {
  水電配管: '水電',
  漆: '油漆',
  木: '木作',
  泥: '泥作',
  泥水: '泥作',
  土水: '泥作',
  系統家具: '系統櫃',
  系統傢俱: '系統櫃',
  窗: '鋁窗',
  鋁門窗: '鋁窗',
  打除: '拆除',
}

function halfWidth(text: string): string {
  return text.replace(/[\uFF01-\uFF5E\u3000]/g, (char) =>
    char === '\u3000' ? ' ' : String.fromCharCode(char.charCodeAt(0) - 0xfee0),
  )
}

function stripSuffix(key: string): string {
  for (const suffix of tradeSuffixes) {
    if (key.endsWith(suffix)) {
      const rest = key.slice(0, -suffix.length).trim()
      if (rest !== '') {
        return rest
      }
    }
  }
  return key
}

export function tradeKey(trade: string): string {
  let key = halfWidth(trade).trim().split(/\s+/).join(' ').toLowerCase()
  for (let stripped = stripSuffix(key); stripped !== key; stripped = stripSuffix(key)) {
    key = stripped
  }
  return Object.hasOwn(tradeAliases, key) ? tradeAliases[key] : key
}

export function sameTrade(a: string, b: string): boolean {
  const key = tradeKey(a)
  return key !== '' && key === tradeKey(b)
}
