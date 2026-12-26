import { parseMoney, parseQuantity } from './format.ts'
import { tidyMoney } from './itemGrid.ts'
import { knownUnits, parseTable, readLines, readSetup } from './pasteItems.ts'
import { amountPattern, countPattern, spokenNumber } from './spokenAmount.ts'
import { sameTrade } from './tradeKey.ts'

export type PriceKind = 'unit' | 'total' | 'unsure'

export type CrewQuoteRow = {
  id: number
  source: string
  name: string
  section: string
  quantityMilli: number | null
  unit: string
  price: number | null
  kind: PriceKind
  statedTotal: number | null
  later: string
  declined: boolean
  problem: string
}

export type OtherLine = { id: number; text: string; kind: 'heading' | 'total' | 'discount' | 'tax' | 'note' | 'chat' }

export type CrewQuoteText = {
  rows: CrewQuoteRow[]
  others: OtherLine[]
  total: number | null
  discount: number
  tax: number
  withMaterials: boolean | null
  remark: string
}

const count = countPattern
const amount = amountPattern
const unitWords = [...knownUnits, '車次', '台車', '公斤', '噸', '包', '捲', '卷', '根', '隻', '對', '付', '副', '坎', '迴路', '房', '工天']
  .map((unit) => unit.normalize('NFKC'))
  .filter((unit) => unit !== '全' && unit !== '樓' && unit !== '才數')
  .sort((a, b) => b.length - a.length)
const unit = `(?:${[...new Set(unitWords)].map((word) => word.replace('/', '\\/')).join('|')})`
const cjk = '\\u4e00-\\u9fff'
const afterCount = `(?![A-Za-z]|[${cjk}](?<!共|單|每|總|合|小|連|含|不|未|另|計|工|要|算|抓|約))`
const looseMark = '[\\s,:=\\-~]*'
const currency = '(?:NT\\$?|TWD|\\$)?\\s*'
const yuan = '\\s*(?:元|塊錢|塊|圓)?'

const laterWords = /另計|另外計|另外算|另算|另報|另外報|另估|議價|再議|面議|再談|再算|再報|再看|現場看|看現場|未定|待定/
const freeWords = /免費|贈送|附送|不用錢|不收錢|不另計價/
const declinedWords = /不做|沒做|沒有做|不包|不接/
const withoutMaterials = /不含材料|不含料|不包料|未含料|材料另計|料另計|料錢另計|料另外算|料你們出|料業主出|業主備料|業主自備|純工資|純工錢|純工|工錢而已|只算工/
const includingMaterials = /連工帶料|帶工帶料|包工包料|包工帶料|工帶料|含工帶料|含工含料|含工料|工料都含|含料|包料/
const taxWords = /稅|發票/
const discountWords = /折讓|折扣|折價|優惠|去尾|尾數|扣掉|扣除|減掉|少算|便宜|折抵/
const totalWords = '以上|全部|總共|總計|合計|共計|總價|總金額|總額|總工程款|加總|一共|共|計|統包|全包|整個|全室|整間|做到好|加起來|大約|大概|約|抓|算您|算你|算|收您|收你|收|就好|就可以|即可|左右|而已|工程款|工程|報價|報|未稅|含稅|不含稅|稅前|稅後|小計|金額|總|的|喔|哦|唷|啦|好了'
const onlyTotalWords = new RegExp(`^(?:${totalWords}|[\\s,:=.。!~()])+$`)
const aboutTheJob = /工期|施工期|工作天|保固|有效|幾天|進場|完工|付款|訂金|匯款/
const chatWords = /^(?:[您你]好|哈囉|早安|早|午安|晚安|好的?|ok|收到|了解|謝謝您?|感謝|感恩|麻煩了?|辛苦了|老闆娘?好?|設計師您?好?|再麻煩.*|請參考|這是|以下(?:是)?|報價單?|價錢|如下|給您|給你|喔|哦|[\s,.!。~～:：])+$/i

const dateLine = /^\d{4}\s*[./年-]\s*\d{1,2}\s*[./月-]\s*\d{1,2}日?\s*(?:[(（]?(?:星期|週|周)?[一二三四五六日天][)）]?)?$/
const stickerLine = /^[[(【]?(?:貼圖|照片|圖片|影片|檔案|語音訊息|相簿|sticker|photo)[\])】]?$/i
const clockStart = /^\[?(?:\d{4}[./-]\d{1,2}[./-]\d{1,2}\s*(?:[(（].[)）])?\s*)?(?:(?:上午|下午|凌晨|清晨|早上|中午|晚上|am|pm)\s*)?\d{1,2}:\d{2}(?::\d{2})?(?:\s*(?:am|pm))?\]?(?:\s+|$)/i

type Line = { text: string; section: string }

function withoutSender(text: string, names: string[]): string {
  const known = names.find((name) => name && text.startsWith(name))
  if (known) {
    return text.slice(known.length).replace(/^\s*[:：]?\s*/, '')
  }
  return ''
}

function messageLines(text: string, crewNames: string[]): string[] {
  const names = crewNames.map((name) => name.normalize('NFKC').trim()).filter(Boolean).sort((a, b) => b.length - a.length)
  const lines: string[] = []
  for (const raw of text.replace(/[\u200b\u200e\u200f\ufeff]/g, '').split(/\r?\n|\r/)) {
    const line = raw.trim()
    const time = clockStart.exec(line.normalize('NFKC'))
    if (time) {
      const said = line.normalize('NFKC').slice(time[0].length)
      const tabbed = /^[^\t]*\t(.*)$/.exec(raw.normalize('NFKC').trim().slice(time[0].length))
      lines.push(tabbed ? tabbed[1] : withoutSender(said, names) || said.replace(/^\S+\s*[:：]?\s*/, ''))
      continue
    }
    const known = names.find((name) => line === name || new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[:：]`).test(line))
    lines.push(known ? withoutSender(line, [known]) : line)
  }
  return lines.map((line) => line.replace(/^["“「]|["”」]$/g, '').trim())
}

const priced = new RegExp(`[^\\d\\s].*?${amount}`)

function splitLine(text: string): string[] {
  const pieces = text.split(/(?<!\d)，|，(?!\d)|[、；;]|。(?=.)/).map((piece) => piece.trim()).filter(Boolean)
  return pieces.length > 1 && pieces.every((piece) => priced.test(piece.normalize('NFKC'))) ? pieces : [text]
}

function tidy(text: string): string {
  return text
    .replace(/^[\s•·・･●○◎■□▪＊*✓✔☑→▶\-–—]+(?=\D)/u, '')
    .replace(/^[\u2460-\u2473]\s*/u, '')
    .normalize('NFKC')
    .replace(/^\(?\d{1,2}(?:\)|[.、](?!\d)|:(?!\d))\s*(?=\S)/, '')
    .replace(/[×✕✖＊]/g, 'x')
    .replace(/(?<=\d)\s*\*\s*(?=\d)/g, 'x')
    .replace(/\s+/g, ' ')
    .trim()
}

function cleanName(text: string): string {
  return text
    .replace(/\(\s*\)/g, '')
    .replace(/^[\s,:;=.\-~$/x@+]+(?=.)/i, '')
    .replace(/[\s,:;=.\-~$/@+]+$/, '')
    .replace(/(?<=\s)[x共]$/i, '')
    .replace(/\s+/g, ' ')
    .trim()
}

type Taken = { rest: string; match: RegExpExecArray | null }

function take(text: string, pattern: RegExp): Taken {
  const match = pattern.exec(text)
  return match ? { match, rest: `${text.slice(0, match.index)} ${text.slice(match.index + match[0].length)}` } : { match, rest: text }
}

const eachPrice = new RegExp(`(?:@|單價|每\\s*一?(${unit}))${looseMark}${currency}(${amount})${yuan}(?:\\s*[/每]\\s*一?(${unit})(?![${cjk}]))?`)
const onePieceFor = new RegExp(`一(${unit})${looseMark}${currency}(${amount})${yuan}`)
const priceEach = new RegExp(`${currency}(${amount})${yuan}\\s*(?:[/每]\\s*[一1]?|一)\\s*(${unit})(?![${cjk}])`)
const allPrice = new RegExp(`(?:總共|合計|共計|小計|總價|一共|共|計|=)${looseMark}${currency}(${amount})(?![\\d.,]|\\s*${unit}${afterCount})${yuan}`)
const times = new RegExp(`(${amount})\\s*(${unit})?${yuan}\\s*x\\s*${currency}(${amount})\\s*(${unit})?${yuan}`)
const timesCount = new RegExp(`(?<=[${cjk})]\\s?)x\\s*(\\d+)\\s*(${unit})?(?![\\dA-Za-z.,])`)
const moneyMarked = new RegExp(`(?:NT\\$?|TWD|\\$)\\s*(${amount})${yuan}|(${amount})\\s*(?:元|塊錢|塊(?![${cjk}])|圓)`)
const counted = new RegExp(`(?<![\\d./]|\\d,)(${count})\\s*(${unit})${afterCount}`, 'g')
const countedFirst = new RegExp(`^(${count})\\s*(個|組|處|支|只|盞|樘|台|間|片|座|扇|套|車|口|迴|式|趟)\\s*(?=[${cjk}])`)
const technical = new RegExp(
  [
    '\\d+(?:\\.\\d+)?\\s*x\\s*\\d+(?:\\.\\d+)?(?:\\s*x\\s*\\d+(?:\\.\\d+)?)?\\s*(?:mm|cm|m|公分|公釐|尺|吋)?',
    '\\d+\\/\\d+\\s*(?:"|吋|英吋)?',
    '\\d+(?:\\.\\d+)?\\s*(?:mm2|mm|cm|公分|公釐|英吋|吋|寸|分|v|w|a|p|hp|kw|cc|l|"|\'|平方|線|樓|f|路|號|切|段|房|廳|衛|孔|噸|道|度|期|天內|個月|年|年份|%)(?![a-z])',
    '\\d+\\s*-\\s*\\d+(?=\\s*(?:樓|f|天|號))',
    '[a-z]+-?\\d+[a-z]*',
  ].join('|'),
  'gi',
)
const bareAmount = new RegExp(`(?<![\\d.,A-Za-z])(${amount})(?![\\d.]|\\s*[A-Za-z%])`, 'g')

const holding = '\u0001'

function hideTechnical(text: string): { text: string; back: (shown: string) => string } {
  const hidden: string[] = []
  const shown = text.replace(technical, (match) => {
    hidden.push(match)
    return `${holding}${String.fromCharCode(0xe000 + hidden.length - 1)}`
  })
  return { text: shown, back: (after) => after.replace(new RegExp(`${holding}([\\ue000-\\uf8ff])`, 'g'), (_, mark: string) => hidden[mark.charCodeAt(0) - 0xe000]) }
}

function milli(text: string): number | null {
  const value = spokenNumber(text)
  return value === null || value <= 0 ? null : Math.round(value * 1000)
}

function money(text: string): number | null {
  const value = spokenNumber(text)
  return value !== null && Number.isInteger(value) ? value : null
}

type Numbers = Pick<CrewQuoteRow, 'quantityMilli' | 'unit' | 'price' | 'kind' | 'statedTotal' | 'problem'> & { name: string }

const smallestSurePrice = 50

function readNumbers(source: string): Numbers {
  const read: Numbers = { quantityMilli: null, unit: '', price: null, kind: 'unsure', statedTotal: null, problem: '', name: '' }
  let text = source
  const each = take(text, eachPrice)
  if (each.match) {
    text = each.rest
    read.price = money(each.match[2])
    read.kind = 'unit'
    read.unit = each.match[1] ?? each.match[3] ?? ''
  } else {
    const one = take(text, onePieceFor)
    const after = take(text, priceEach)
    if (one.match && one.rest.search(counted) >= 0) {
      text = one.rest
      read.price = money(one.match[2])
      read.kind = 'unit'
      read.unit = one.match[1]
    } else if (after.match) {
      text = after.rest
      read.price = money(after.match[1])
      read.kind = 'unit'
      read.unit = after.match[2]
    }
  }
  const all = take(text, allPrice)
  if (all.match) {
    text = all.rest
    read.statedTotal = money(all.match[1])
  }
  if (read.price === null) {
    text = readProduct(text, read)
  }
  if (read.quantityMilli === null && text.search(counted) < 0) {
    text = readMultiplied(text, read)
  }
  const { text: hidden, back } = hideTechnical(text)
  text = hidden
  if (read.quantityMilli === null) {
    text = readCount(text, read)
  }
  text = readPlainPrices(text, read)
  if (read.price === null && read.statedTotal !== null) {
    read.price = read.statedTotal
    read.kind = 'total'
    read.statedTotal = null
  }
  read.name = cleanName(back(text))
  return read
}

function readProduct(text: string, read: Numbers): string {
  const { match, rest } = take(text, times)
  if (!match) {
    return text
  }
  const [left, right] = [spokenNumber(match[1]), spokenNumber(match[3])]
  const others = [...rest.matchAll(bareAmount)].map((other) => money(other[1])).filter((value) => value !== null)
  const product = left !== null && right !== null ? left * right : null
  const stated = read.statedTotal ?? others.find((value) => value === product) ?? null
  const agrees = product !== null && stated === product
  const marked = Boolean(match[2]) || Boolean(match[4])
  const looksLikeSize = !marked && !agrees && (others.length > 0 || /\d\s*(?:元|塊)/.test(rest) || Math.max(left ?? 0, right ?? 0) < 100)
  if (left === null || right === null || looksLikeSize) {
    return text
  }
  const countIsRight = match[4] ? true : match[2] ? false : left > right
  const [counts, price] = countIsRight ? [match[3], match[1]] : [match[1], match[3]]
  read.quantityMilli = milli(counts)
  read.unit = match[4] ?? match[2] ?? ''
  read.price = money(price)
  read.kind = 'unit'
  if (read.statedTotal === null && agrees) {
    read.statedTotal = stated
    return rest.replace(new RegExp(`(?<![\\d.,])${stated === null ? '' : `(?:${stated}|${stated.toLocaleString('en-US')})`}(?!\\d)`), ' ')
  }
  return rest
}

function readCount(text: string, read: Numbers): string {
  const found = [...text.matchAll(counted)]
  const last = found.at(-1)
  if (last && last.index !== undefined) {
    read.quantityMilli = milli(last[1])
    read.unit = last[2]
    if (found.length > 1 && found.some((other) => other !== last && /(?:^|\s)$/.test(text.slice(0, other.index)))) {
      read.problem = `有兩個數量（${found.map((each) => each[0].trim()).join('、')}），請看一下是哪個`
    }
    return `${text.slice(0, last.index)} ${text.slice(last.index + last[0].length)}`
  }
  const first = take(text, countedFirst)
  if (first.match) {
    read.quantityMilli = milli(first.match[1])
    read.unit = first.match[2]
    return first.rest
  }
  return text
}

function readMultiplied(text: string, read: Numbers): string {
  const { match, rest } = take(text, timesCount)
  if (!match) {
    return text
  }
  read.quantityMilli = milli(match[1])
  read.unit = match[2] ?? read.unit
  return rest
}

function readPlainPrices(text: string, read: Numbers): string {
  if (read.price !== null && read.statedTotal !== null) {
    return text
  }
  const marked = take(text, moneyMarked)
  const candidates = [...text.matchAll(bareAmount)].map((match) => ({ match, value: money(match[1]) })).filter((entry) => entry.value !== null)
  const without = (used: RegExpExecArray[]) => used.sort((a, b) => b.index - a.index).reduce((rest, match) => `${rest.slice(0, match.index)} ${rest.slice(match.index + match[0].length)}`, text)
  const values = candidates.map(({ value }) => value as number)
  const matches = candidates.map(({ match }) => match)
  if (read.price !== null) {
    const known = read.quantityMilli === null ? null : Math.round((read.quantityMilli * read.price) / 1000)
    const total = values.indexOf(known ?? -1)
    if (total >= 0) {
      read.statedTotal = values[total]
      return without([matches[total]])
    }
    if (read.quantityMilli === null && read.kind === 'unit' && values.length === 1 && values[0] < 1000) {
      read.quantityMilli = values[0] * 1000
      return without([matches[0]])
    }
    if (values.length > 0) {
      read.problem ||= `還有「${matches[0][0]}」不知道是什麼，請看一下`
    }
    return text
  }
  if (values.length >= 2 && read.quantityMilli !== null) {
    const [price, total] = [values.at(-2) as number, values.at(-1) as number]
    if (Math.round((read.quantityMilli * price) / 1000) === total) {
      Object.assign(read, { price, kind: 'unit', statedTotal: total })
      return without(matches.slice(-2))
    }
  }
  if (values.length >= 3 && read.quantityMilli === null) {
    const [quantity, price, total] = values.slice(-3)
    if (quantity * price === total) {
      Object.assign(read, { quantityMilli: quantity * 1000, price, kind: 'unit', statedTotal: total })
      return without(matches.slice(-3))
    }
  }
  if (marked.match) {
    read.price = money(marked.match[1] ?? marked.match[2])
    return marked.rest
  }
  const last = values.at(-1)
  const lastMatch = matches.at(-1)
  if (last === undefined || !lastMatch) {
    return text
  }
  if (values.length >= 2 && read.quantityMilli === null && values.length === 2 && values[0] < smallestSurePrice && last >= smallestSurePrice) {
    Object.assign(read, { quantityMilli: values[0] * 1000, price: last })
    return without(matches)
  }
  if (values.length >= 2) {
    read.problem ||= `有好幾個數字（${matches.map((match) => match[0].trim()).join('、')}），請看一下哪個是價錢`
    read.price = last
    return without([lastMatch])
  }
  if (last < smallestSurePrice) {
    read.problem ||= `「${lastMatch[0].trim()}」不確定是數量還是價錢`
    return text
  }
  read.price = last
  return without([lastMatch])
}

function hasNumbers({ price, quantityMilli, statedTotal }: Pick<CrewQuoteRow, 'price' | 'quantityMilli' | 'statedTotal'>): boolean {
  return price !== null || quantityMilli !== null || statedTotal !== null
}

const readAmountAlone = new RegExp(`(-)?\\s*${currency}(${amount})${yuan}`, 'g')

function lastAmount(text: string): number | null {
  const found = [...text.replace(/\d+(?:\.\d+)?\s*[%折]/g, ' ').matchAll(readAmountAlone)].at(-1)
  return found ? money(found[2]) : null
}

function isTotalLine(text: string): boolean {
  const left = text.replace(readAmountAlone, ' ')
  return left !== text && onlyTotalWords.test(left) && left.trim() !== ''
}

function materialsOf(text: string): boolean | null {
  return withoutMaterials.test(text) ? false : includingMaterials.test(text) ? true : null
}

function plainText(text: string): string {
  return text.replace(withoutMaterials, ' ').replace(includingMaterials, ' ')
}

type Reading = Omit<CrewQuoteText, 'remark' | 'withMaterials'> & { saysMaterials: Set<boolean>; remarks: string[] }

function pushTableRows(text: string, trade: string, reading: Reading): boolean {
  if (!text.includes('\t')) {
    return false
  }
  const table = parseTable(text)
  if ((table[0]?.length ?? 0) < 3 || table.length < 2) {
    return false
  }
  const setup = readSetup(table)
  if (!setup.columns.includes('name') || !(setup.columns.includes('unitPrice') || setup.columns.includes('amount'))) {
    return false
  }
  let section = ''
  for (const line of readLines(table, setup, { trade, trades: [trade], allowDeduction: false })) {
    const cell = (field: 'unitPrice' | 'amount') => table[line.id][setup.columns.indexOf(field)] ?? ''
    const price = parseMoney(tidyMoney(cell('unitPrice')))
    const total = parseMoney(tidyMoney(cell('amount')))
    if (line.kind === 'total') {
      const stated = lastAmount(line.text.normalize('NFKC'))
      if (taxWords.test(line.text) && !/總|合計/.test(line.text)) {
        reading.tax += stated ?? 0
        reading.others.push({ id: line.id, text: line.text, kind: 'tax' })
      } else {
        reading.total = stated ?? reading.total
        reading.others.push({ id: line.id, text: line.text, kind: 'total' })
      }
    } else if (line.kind === 'trade' || line.kind === 'above') {
      section = line.kind === 'trade' ? line.text : section
      reading.others.push({ id: line.id, text: line.text, kind: 'heading' })
    } else {
      const quantityMilli = parseQuantity(line.item.quantity)
      const sure = setup.header >= 0 || total !== null || quantityMilli === 1000
      const later = price === null && total === null ? (laterWords.exec(line.text)?.[0] ?? '') : ''
      reading.rows.push({
        id: line.id, source: line.text, name: line.item.name, section, quantityMilli, unit: line.item.unit,
        price: price ?? total, kind: price === null ? 'total' : sure ? 'unit' : 'unsure', statedTotal: price === null ? null : total,
        later, declined: false, problem: line.badFields.includes('name') || line.badFields.includes('quantity') ? line.problems[0] : '',
      })
    }
  }
  return true
}

function readOne(id: number, line: Line, reading: Reading): 'heading' | null {
  const { text } = line
  const other = (kind: OtherLine['kind']) => void reading.others.push({ id, text, kind })
  if (dateLine.test(text) || stickerLine.test(text) || chatWords.test(text)) {
    other('chat')
    return null
  }
  const says = materialsOf(text)
  if (says !== null) {
    reading.saysMaterials.add(says)
  }
  const bare = plainText(text)
  const stated = lastAmount(bare)
  if (taxWords.test(bare) && !isTotalLine(bare)) {
    if (stated !== null && !/不含|未稅|另加|外加/.test(bare)) {
      reading.tax += stated
      other('tax')
    } else {
      reading.remarks.push(text)
      other('note')
    }
    return null
  }
  if (isTotalLine(bare)) {
    if (/小計/.test(bare) && reading.total !== null) {
      other('note')
    } else {
      reading.total = stated ?? reading.total
      other('total')
    }
    return null
  }
  if (discountWords.test(bare) || /^[^\d]*-\s*(?:NT\$?|\$)?\s*\d[\d,.]*\s*(?:萬|千|元)?$/.test(bare) && /-\s*\$?\d/.test(bare) && /扣|減|折|退/.test(bare)) {
    const willTotal = /算|收/.exec(bare)
    if (willTotal && stated !== null && !/少算/.test(bare)) {
      reading.total = stated
      other('total')
    } else if (stated !== null) {
      reading.discount += stated
      other('discount')
    } else {
      reading.remarks.push(text)
      other('note')
    }
    return null
  }
  const later = laterWords.exec(bare)?.[0] ?? freeWords.exec(bare)?.[0] ?? ''
  const declined = declinedWords.test(bare)
  if (/^[^\d]{1,12}[:：]$/.test(text)) {
    other('heading')
    return 'heading'
  }
  const read = readNumbers(later || declined ? bare.replace(laterWords, ' ').replace(freeWords, ' ').replace(declinedWords, ' ') : bare)
  if ((later || declined) && read.name && !(later && read.price !== null)) {
    reading.rows.push({ id, source: text, section: line.section, ...read, price: null, statedTotal: null, kind: 'unsure', later, declined, problem: '' })
    if (later) {
      reading.remarks.push(text)
    }
    return null
  }
  if ((!hasNumbers(read) && !read.problem) || (aboutTheJob.test(text) && read.price === null)) {
    if (/工程$/.test(text) || (text.length <= 6 && /[區室廳房浴廁台衛]$/.test(text)) || /^[一二三四五六七八九十]+[、.]/.test(text)) {
      other('heading')
      return 'heading'
    }
    if (says !== null && read.name.length <= 1) {
      other('note')
      return null
    }
    reading.remarks.push(text)
    other('note')
    return null
  }
  if (later) {
    reading.remarks.push(text)
  }
  const nameless = read.name === ''
  reading.rows.push({ id, source: text, section: line.section, ...read, later: '', declined: false, problem: nameless ? '看不出是哪一項' : read.problem })
  return null
}

function joinNamesAbove(reading: Reading) {
  for (const row of reading.rows.filter(({ name, problem }) => name === '' && problem !== '')) {
    const at = reading.others.findIndex((line) => line.id === row.id - 1 && line.kind === 'note')
    if (at >= 0) {
      const [above] = reading.others.splice(at, 1)
      reading.remarks = reading.remarks.filter((remark) => remark !== above.text)
      Object.assign(row, { name: cleanName(above.text), source: `${above.text} ${row.source}`, problem: '' })
    }
  }
}

export function rowAmount({ quantityMilli, price, kind }: Pick<CrewQuoteRow, 'quantityMilli' | 'price' | 'kind'>): number {
  return price === null ? 0 : kind === 'total' ? price : Math.round(((quantityMilli ?? 1000) * price) / 1000)
}

export function rowsTotal(rows: CrewQuoteRow[]): number {
  return rows.reduce((sum, row) => sum + rowAmount(row), 0)
}

export function possibleTotals(sum: number, { discount, tax }: Pick<CrewQuoteText, 'discount' | 'tax'>): number[] {
  return [sum, sum - discount, sum - discount + tax, sum + tax]
}

const onlyOnePiece = 1000

function settleKinds(read: CrewQuoteText): CrewQuoteText {
  const rows = read.rows.map((row) => (row.kind === 'unsure' && row.quantityMilli === onlyOnePiece ? { ...row, kind: 'unit' as const } : row))
  const unsure = rows.filter((row) => row.kind === 'unsure' && row.price !== null)
  if (read.total === null || unsure.length === 0) {
    return { ...read, rows }
  }
  const { total } = read
  const as = (kind: 'unit' | 'total') => rows.map((row) => (row.kind === 'unsure' && row.price !== null ? { ...row, kind: row.quantityMilli === null ? ('total' as const) : kind } : row))
  const fits = (kind: 'unit' | 'total') => possibleTotals(rowsTotal(as(kind)), read).includes(total)
  const [asUnit, asTotal] = [fits('unit'), fits('total')]
  const counted = unsure.some((row) => row.quantityMilli !== null)
  return { ...read, rows: (asUnit && !asTotal) || (asUnit && !counted) ? as('unit') : asTotal && !asUnit ? as('total') : rows }
}

const longestRemark = 300

export type CrewQuoteHints = { crewNames?: string[]; trade?: string }

export function readCrewQuote(text: string, { crewNames = [], trade = '' }: CrewQuoteHints = {}): CrewQuoteText {
  const reading: Reading = { rows: [], others: [], total: null, discount: 0, tax: 0, saysMaterials: new Set(), remarks: [] }
  if (!pushTableRows(text, trade, reading)) {
    let section = ''
    let id = 0
    for (const message of messageLines(text, crewNames)) {
      for (const piece of splitLine(message)) {
        const line = tidy(piece)
        if (!line) {
          continue
        }
        id += 1
        const isTrade = trade !== '' && sameTrade(line.replace(/[:：]$/, ''), trade)
        if (isTrade) {
          reading.others.push({ id, text: line, kind: 'heading' })
          section = ''
        } else if (readOne(id, { text: line, section }, reading) === 'heading') {
          section = line.replace(/[:：]$/, '').trim()
        }
      }
    }
    joinNamesAbove(reading)
  }
  const { rows, others, total, discount, tax, saysMaterials, remarks } = reading
  const [materials] = saysMaterials
  return settleKinds({
    rows, others, total, discount, tax,
    withMaterials: saysMaterials.size === 1 ? materials : null,
    remark: [...remarks].join('\n').slice(0, longestRemark),
  })
}
