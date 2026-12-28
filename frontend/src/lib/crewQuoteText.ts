import { groupPieces, splitPieces, type Piece } from './crewQuotePieces.ts'
import { exclusionEnd, exclusionStart, greetingLength, saysExcluded } from './crewQuoteWords.ts'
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
  pieces: string[]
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
const yuan = '\\s*(?:元整?|塊錢|塊|圓整?)?'

const laterWords = /另計|另外計|另外算|另算|另報|另外報|另估|議價|再議|面議|再談|再算|再報|再看|現場看|看現場|未定|待定/
const freeWords = /免費|贈送|附送|不用錢|不收錢|不另計價/
export const isFree = (words: string) => freeWords.test(words)
const declinedWords = /不做|沒做|沒有做|不包(?![含括])|不接/
const withoutMaterials = /不含材料|不含料|不包料|未含料|材料另計|料另計|料錢另計|料另外算|料你們出|料業主出|業主備料|業主自備|純工資|純工錢|純工|工錢而已|只算工/
const includingMaterials = /連工帶料|帶工帶料|包工包料|包工帶料|工帶料|含工帶料|含工含料|含工料|工料都含|含料|包料/
const taxWords = /稅|發票/
const discountWords = new RegExp(`折讓|折扣|折價|優惠|去尾|尾數|扣掉|扣除|減掉|少算|便宜|折抵|少收|[扣減]\\s*(?:NT\\$?|\\$)?\\s*(?=${amountPattern})`)
const agreedPrice = /(?:優惠|折扣|特惠|特)價|(?:折扣|優惠|折|扣完|扣掉)後/
const willCollect = new RegExp(`(?<!少)[算收][你您他]?(?:整數|到|成|個)?(?:總共|共)?(?:NT\\$?|\\$)?(?=${amountPattern})`)
const totalWord = new RegExp(`${[...new Set('以上|全部|總共|總計|合計|共計|總價|總金額|總額|總工程款|加總|一共|共|計|統包|全包|整個|全室|整間|做到好|加起來|大約|大概|約|抓|算您|算你|算|收您|收你|收|就好|就可以|即可|左右|而已|工程款|工程|報價|報|未稅|含稅|不含稅|稅前|稅後|小計|金額|總|的|喔|哦|唷|啦|好了'.split('|'))].sort((a, b) => b.length - a.length).join('|')}|[\\s,:=.。!~()]+`, 'g')
const onlyTotalWords = (text: string) => text !== '' && text.replace(totalWord, '') === ''
const aboutTheJob = /工期|施工期|工作天|保固|有效|幾天|進場|完工|付款|訂金|匯款/
const chatWords = /^(?!$)(?:[您你]|哈囉|早安|早|午安|晚安|好的?|ok|收到|了解|謝謝|感謝|感恩|麻煩了?|辛苦了|老闆娘?|設計師|請參考|這是|以下是?|報價單?|價錢|如下|給您|給你|喔|哦|[\s,.!。~～:：])*(?:再麻煩.*)?$/i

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
    .replace(/(?<=\s)x$|(?<!公)共$/i, '')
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
const allPrice = new RegExp(`(?:總共|合計|共計|小計|總價|一共|共|(?<![預估])計|=)${looseMark}${currency}(${amount})(?![\\d.,/]|\\s*${unit}${afterCount})${yuan}`)
const times = new RegExp(`(${amount})\\s*(${unit})?${yuan}\\s*x\\s*${currency}(${amount})\\s*(${unit})?${yuan}`)
const timesCount = new RegExp(`(?<=[${cjk})]\\s?)x\\s*(\\d+)\\s*(${unit})?(?![\\dA-Za-z.,])`)
const moneyMarked = new RegExp(`(?:NT\\$?|TWD|\\$)\\s*(${amount})${yuan}|(${amount})\\s*(?:元整?|塊錢|塊(?![${cjk}])|圓)`)
const counted = new RegExp(`(?<![\\d./]|\\d,)(${count})\\s*(${unit})${afterCount}`, 'g')
const countedFirst = new RegExp(`^(${count})\\s*(個|組|處|支|只|盞|樘|台|間|片|座|扇|套|車|口|迴|式|趟)\\s*(?=[${cjk}])`)
const technical = new RegExp(
  [
    '\\d+f-\\d+',
    '\\d+(?:\\.\\d+)?\\s*x\\s*\\d+(?:\\.\\d+)?(?:\\s*x\\s*\\d+(?:\\.\\d+)?)?\\s*(?:mm|cm|m|公分|公釐|尺|吋)?',
    '\\d+\\/\\d+\\s*(?:"|吋|英吋)?',
    '\\d+(?:\\.\\d+)?\\s*(?:mm2|mm|cm|公分|公釐|英吋|吋|寸|分|v|w|a|p|hp|kw|cc|l|"|\'|平方|線|樓|f|路|號|切|段|房|廳|衛|孔|噸|道|度|期|天內|個月|年|年份|%)(?![a-z])',
    '\\d+\\s*[-、~]\\s*\\d+(?=\\s*(?:樓|f|天|號))',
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

const chineseNumbering = /^[一二三四五六七八九十]{1,3}[、.]\s*(?=[^一二三四五六七八九十\s])/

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
  if (read.kind === 'unsure' && read.price !== null && read.quantityMilli !== null && read.statedTotal === Math.round((read.quantityMilli * read.price) / 1000)) {
    read.kind = 'unit'
  }
  read.name = cleanName(back(text)).replace(chineseNumbering, '')
  return read
}

const sizeUnit = /^(?:mm|cm|m|公分|公釐)$/i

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
  const marked = [match[2], match[4]].some((word) => word && !sizeUnit.test(word))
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
  return left !== text && left.trim() !== '' && onlyTotalWords(left)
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
    } else if (price === null && total === null && saysExcluded(line.text)) {
      reading.others.push({ id: line.id, text: line.text, kind: 'note' })
      reading.remarks.push(line.text)
    } else {
      const quantityMilli = parseQuantity(line.item.quantity)
      const sure = setup.header >= 0 || total !== null || quantityMilli === 1000
      const later = price === null && total === null ? (laterWords.exec(line.text)?.[0] ?? '') : ''
      reading.rows.push({
        id: line.id, source: line.text, name: line.item.name, section, quantityMilli, unit: line.item.unit,
        price: price ?? total, kind: price === null ? 'total' : sure ? 'unit' : 'unsure', statedTotal: price === null ? null : total,
        later, declined: false, problem: line.badFields.includes('name') || line.badFields.includes('quantity') ? line.problems[0] : '', pieces: [],
      })
    }
  }
  return true
}

type Said =
  | { kind: 'chat' | 'heading' | 'note' | 'silent' | 'discount' | 'tax' }
  | { kind: 'total'; isPart: boolean }
  | { kind: 'item'; read: Numbers; later: string; declined: boolean; alsoNote: boolean }

type Understood = Said & { stated: number | null; materials: boolean | null }

const longestLine = 200
const bankAccount = /帳號|帳戶|銀行|郵局/
const percentOff = /打?\s*[\d.一二三四五六七八九]{1,3}\s*折(?![門窗式頁疊扇])/
const phoneNumber = /(?<![\d,.])0(?:9\d{2}|[2-8])[-\s]?\d{3,4}[-\s]?\d{3,4}(?!\d)/
const taxPhrase = /(?:另加|外加|內含|不含|未含|[未含加開])?(?:營業稅|發票|稅)[金額]?(?:另加|外加|內含)?(?:\s*\d+\s*%)?/g
const beforeTax = /\d+\s*%|另加|外加|[加開約]/g

function hasOwnName(name: string): boolean {
  const left = name.replace(beforeTax, '')
  return left.length > 1 && !onlyTotalWords(left)
}

function withoutWords(text: string): string {
  return text.replace(laterWords, ' ').replace(freeWords, ' ').replace(declinedWords, ' ')
}

function understand(text: string): Understood {
  const materials = materialsOf(text)
  const as = (said: Said, stated: number | null = null): Understood => ({ ...said, stated, materials })
  if (dateLine.test(text) || stickerLine.test(text) || chatWords.test(text)) {
    return { kind: 'chat', stated: null, materials: null }
  }
  const phone = text.replace(phoneNumber, ' ')
  const bare = plainText(phone)
  if (bankAccount.test(text) || (phone !== text && readNumbers(bare).price === null)) {
    return as({ kind: 'note' })
  }
  if (saysExcluded(bare) && !taxWords.test(bare)) {
    return as({ kind: 'note' })
  }
  const stated = lastAmount(bare)
  const later = laterWords.exec(bare)?.[0] ?? freeWords.exec(bare)?.[0] ?? ''
  const [off] = percentOff.exec(bare) ?? []
  const beforeOff = off ? readNumbers(bare.replace(percentOff, ' ')) : null
  if (off && beforeOff && beforeOff.price !== null) {
    const name = hasOwnName(beforeOff.name) ? beforeOff.name : '總價'
    return as({ kind: 'item', read: { ...beforeOff, name, problem: `寫了「${off.trim()}」，請改成折後的錢` }, later: '', declined: false, alsoNote: false }, stated)
  }
  const isTotal = isTotalLine(bare)
  if (taxWords.test(bare) && !isTotal) {
    const read = readNumbers(withoutWords(bare.replace(taxPhrase, ' ')))
    if (read.price !== null && hasOwnName(read.name)) {
      return as({ kind: 'item', read, later: '', declined: false, alsoNote: true }, stated)
    }
    return as({ kind: stated !== null && !/不含|未稅|另加|外加/.test(bare) ? 'tax' : 'note' }, stated)
  }
  if (isTotal) {
    return as({ kind: 'total', isPart: /小計/.test(bare) }, stated)
  }
  if (agreedPrice.test(bare)) {
    const read = readNumbers(bare.replace(agreedPrice, ' '))
    return read.price !== null && hasOwnName(read.name) ? as({ kind: 'item', read, later: '', declined: false, alsoNote: false }, stated) : as(stated === null ? { kind: 'note' } : { kind: 'total', isPart: false }, stated)
  }
  if (discountWords.test(bare) || (/^[^\d]*-\s*(?:NT\$?|\$)?\s*\d[\d,.]*\s*(?:萬|千|元)?$/.test(bare) && /扣|減|折|退/.test(bare))) {
    return as(stated === null ? { kind: 'note' } : willCollect.test(bare.replaceAll(' ', '')) ? { kind: 'total', isPart: false } : { kind: 'discount' }, stated)
  }
  const declined = declinedWords.test(bare)
  if (/^[^\d]{1,12}[:：]$/.test(text)) {
    return as({ kind: 'heading' })
  }
  const read = readNumbers(later || declined ? withoutWords(bare) : bare)
  if ((later || declined) && read.name && !(later && read.price !== null)) {
    return as({ kind: 'item', read: { ...read, price: null, statedTotal: null, kind: 'unsure', problem: '' }, later, declined, alsoNote: later !== '' })
  }
  if ((!hasNumbers(read) && !read.problem) || (aboutTheJob.test(text) && read.price === null)) {
    if (/工程$/.test(text) || (text.length <= 6 && isPlace.test(text)) || /^[一二三四五六七八九十]+[、.]/.test(text)) {
      return as({ kind: 'heading' })
    }
    return as({ kind: materials !== null && read.name.length <= 1 ? 'silent' : 'note' })
  }
  return as({ kind: 'item', read: { ...read, problem: read.name === '' ? '看不出是哪一項' : read.problem }, later: later && read.price !== null ? later : '', declined: false, alsoNote: later !== '' })
}

const isPlace = /[區室廳房浴廁台衛]$/
const describing = /^(?:已|有|都)?[包含附用]/

function pieceOf(text: string): Piece {
  const line = tidy(text)
  const said = line.length > longestLine ? null : understand(line)
  const item = said?.kind === 'item' ? said : null
  const read = item?.read ?? null
  const loose = said?.kind === 'note' || said?.kind === 'heading'
  const { price = null, quantityMilli = null } = read ?? {}
  const excludes = saysExcluded(plainText(line))
  return {
    text: line,
    excludes,
    alone: !item && !(loose && line !== '' && !aboutTheJob.test(line) && !taxWords.test(line) && !phoneNumber.test(line) && !bankAccount.test(line)),
    named: loose || (read !== null && read.name !== '' && !onlyTotalWords(read.name)),
    priced: price !== null || (excludes && (lastAmount(line) ?? 0) >= smallestSurePrice),
    counted: quantityMilli !== null,
    settled: Boolean(item?.later || item?.declined),
    describes: price === null && !item?.later && !item?.declined && describing.test(line),
    subtotal: said?.kind !== 'total' ? '' : /總|合計|全部|以上|統包/.test(line) ? 'strong' : 'weak',
    amount: said?.stated ?? null,
    product: price !== null && quantityMilli !== null ? Math.round((quantityMilli * price) / 1000) : null,
  }
}

function isPlainWords(line: string): boolean {
  const said = line.length > longestLine ? null : understand(line)
  return said !== null && (said.kind === 'note' || said.kind === 'heading') && !/[:：]$/.test(line) && !aboutTheJob.test(line) && !taxWords.test(line) && !phoneNumber.test(line) && !bankAccount.test(line)
}

const inlineHeading = /^([^\d:：]{1,12})[:：]\s*(?=\S)/
const leadingDate = /^\d{4}\s*[./年-]\s*\d{1,2}\s*[./月-]\s*\d{1,2}日?\s*(?=\S)/

function cutDiscount(text: string): string[] {
  const at = text.length > longestLine ? -1 : text.normalize('NFKC').search(discountWords)
  const head = at > 0 ? pieceOf(text.normalize('NFKC').slice(0, at)) : null
  return head?.named && head.priced ? [head.text, text.normalize('NFKC').slice(at)] : [text]
}

const lastTotal = /(?:總共|合計|共計|總計|以上|共|=)[^總合共計上=]*$/

function cutTotal(text: string): string[] {
  const at = text.length > longestLine ? -1 : text.normalize('NFKC').search(lastTotal)
  const [head, tail] = at > 0 ? [text.normalize('NFKC').slice(0, at), text.normalize('NFKC').slice(at)].map(pieceOf) : []
  return head?.named && head.priced && tail?.subtotal && tail.amount !== head.product ? [head.text, tail.text] : [text]
}

function cutExclusion(text: string): string[] {
  const line = text.normalize('NFKC')
  const at = text.length > longestLine ? -1 : exclusionStart(line)
  const head = at > 0 ? pieceOf(line.slice(0, at)) : null
  if (at < 0 || (head && !(head.priced ? head.named : head.subtotal && head.amount !== null))) {
    return [text]
  }
  const excluded = line.slice(at)
  const end = exclusionEnd(excluded)
  const rest = pieceOf(excluded.slice(end))
  const tail = (rest.named && rest.priced) || (/^[總合共]/.test(rest.text) && rest.subtotal && rest.amount !== null) ? [excluded.slice(0, end), rest.text] : [excluded]
  return head ? [head.text, ...tail] : tail.length > 1 ? tail : [text]
}

type SplitLine = { text: string; parts: string[]; unclear: boolean; place?: string; inline?: boolean }

function splitLine(message: string): SplitLine[] {
  const dated = message.length > longestLine || !dateLine.test(message.normalize('NFKC')) ? message.replace(leadingDate, '') : message
  const written = splitPieces(dated).flatMap(cutDiscount).flatMap(cutExclusion)
  const texts = written.length > 1 ? written.flatMap((text, index) => (index === written.length - 1 ? cutTotal(text) : [text])) : written
  if (texts.length < 2 || chatWords.test(tidy(message).slice(0, longestLine))) {
    return [{ text: texts.length === 1 ? texts[0] : message, parts: [], unclear: false }]
  }
  const heading = inlineHeading.exec(texts[0].slice(0, longestLine))
  const rest = heading ? texts[0].slice(heading[0].length) : ''
  if (!heading || saysExcluded(texts[0]) || !pieceOf(rest).named) {
    return groupPieces(texts.map(pieceOf))
  }
  const place = isPlace.test(heading[1]) ? heading[1].trim() : undefined
  return [{ text: `${heading[1]}：`, parts: [], unclear: false, place, inline: true }, ...groupPieces([rest, ...texts.slice(1)].map(pieceOf)).map((line) => ({ ...line, place }))]
}

const looseGap = /\s+|[+&]|(?<=[\d元])\/(?=[\u4e00-\u9fff])/g
const startsWithUnit = new RegExp(`^${unit}`)
const gluedPrice = new RegExp(`((?:${amount})(?:元|塊)?)(?=[${cjk}])(?![零一二兩三四五六七八九十百千萬]|${unit})`, 'g')
const eachOf = /各\s*(?:約|是)?\s*(?=[\d@$一二兩三四五六七八九十])/

function loosePieces(text: string): string[] {
  const spaced = text.replace(looseGap, (gap, at: number) => (/\d/.test(text.charAt(at - 1)) && startsWithUnit.test(text.slice(at + gap.length)) ? gap.trim() : ';'))
  return splitPieces(spaced).flatMap((part) => part.replace(gluedPrice, (found: string) => ((spokenNumber(found.replace(/元|塊/, '')) ?? 0) >= smallestSurePrice ? `${found};` : found)).split(';')).filter(Boolean)
}

function likelyPieces(text: string): string[] {
  const each = eachOf.exec(text)
  if (each) {
    const names = text.slice(0, each.index).split(/[、,/]|(?<=.{2})[和跟與及](?=.{2})/).map((name) => name.trim()).filter(Boolean)
    if (names.length > 1 && names.every((name) => !/\d/.test(name))) {
      return names.map((name) => `${name} ${text.slice(each.index + each[0].length).trim()}`)
    }
  }
  const pieces = loosePieces(text).map(pieceOf)
  const worth = pieces.filter(({ alone, named, priced, settled, counted }) => !alone && (named || priced || settled || counted))
  const groups = groupPieces(worth).map((group) => group.text)
  return groups.length > 1 && groups.filter((group) => pieceOf(group).priced || pieceOf(group).settled).length > 1 ? groups : []
}

const several = '這行像有好幾項，分不準'

function severalIn(text: string, said: Understood & { kind: 'item' }, unclear: string[]): string[] {
  const { read, later } = said
  const leftOver = [...hideTechnical(read.name).text.matchAll(bareAmount)].some(([, value]) => (money(value) ?? 0) >= smallestSurePrice)
  if (unclear.length > 1) {
    return unclear
  }
  return read.problem || later || leftOver || eachOf.test(text) ? likelyPieces(text) : []
}

function rowOf(id: number, line: Line, said: Understood & { kind: 'item' }, unclear: string[] = []): CrewQuoteRow {
  const { read, declined } = said
  const pieces = severalIn(line.text, said, unclear)
  return { id, source: line.text, section: line.section, ...read, later: read.price === null ? said.later : '', declined, problem: pieces.length > 1 ? several : read.problem, pieces }
}

function readOne(id: number, line: Line, reading: Reading, unclear: string[] = []): 'heading' | null {
  const { text } = line
  if (text.length > longestLine) {
    reading.others.push({ id, text, kind: 'note' })
    return null
  }
  const said = understand(text)
  if (said.materials !== null) {
    reading.saysMaterials.add(said.materials)
  }
  if (said.kind === 'item') {
    reading.rows.push(rowOf(id, line, said, unclear))
    if (said.alsoNote) {
      reading.remarks.push(text)
    }
    return null
  }
  if (said.kind === 'note') {
    reading.remarks.push(text)
  }
  if (said.kind === 'tax') {
    reading.tax += said.stated ?? 0
  }
  if (said.kind === 'discount') {
    reading.discount += said.stated ?? 0
  }
  const repeats = said.kind === 'total' && said.isPart && reading.total !== null
  if (said.kind === 'total' && !repeats) {
    reading.total = said.stated ?? reading.total
  }
  reading.others.push({ id, text, kind: said.kind === 'silent' || repeats ? 'note' : (said.kind as OtherLine['kind']) })
  return said.kind === 'heading' ? 'heading' : null
}

export function readSplitRow(row: CrewQuoteRow, text: string, nextId = Math.floor(row.id) + 1): { rows: CrewQuoteRow[]; remarks: string[] } {
  const lines = text.split('\n').map(tidy).filter(Boolean)
  const remarks: string[] = []
  const rows = lines.map((line, index): CrewQuoteRow => {
    const id = row.id + ((nextId - row.id) * (index + 1)) / (lines.length + 1)
    const said = line.length > longestLine ? null : understand(line)
    if (said && saysExcluded(line) && said.kind === 'note') {
      remarks.push(line)
      return { ...emptyRow, id, source: line, section: row.section, name: line, declined: true }
    }
    if (said?.kind === 'item') {
      if (said.alsoNote) {
        remarks.push(line)
      }
      return sureOfOne(rowOf(id, { text: line, section: row.section }, said))
    }
    return { ...emptyRow, id, source: line, section: row.section, name: line.slice(0, longestLine), problem: '請填數量和價錢' }
  })
  return { rows, remarks }
}

export const emptyRow: Omit<CrewQuoteRow, 'id' | 'source' | 'name'> = { section: '', quantityMilli: null, unit: '', price: null, kind: 'unsure', statedTotal: null, later: '', declined: false, problem: '', pieces: [] }

function cutGreeting(message: string, opening: boolean): [greeting: string, rest: string] {
  const start = message.slice(0, longestLine)
  if (chatWords.test(tidy(start))) {
    return ['', message]
  }
  const length = greetingLength(start, opening)
  return [message.slice(0, length), message.slice(length)]
}

const exclusionTitle = /^[(（]?(?:以上|本報價|報價|工程)?(?:不包含|不包括|未包含|不含|未含)(?:項目|範圍|的項目|的有)?[)）]?\s*[:：]?$/

function joinNamesAbove(reading: Reading) {
  for (const row of reading.rows.filter(({ name, problem }) => name === '' && problem !== '')) {
    const at = reading.others.findIndex((line) => line.id === row.id - 1 && line.kind === 'note' && !saysExcluded(line.text))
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

function sureOfOne(row: CrewQuoteRow): CrewQuoteRow {
  return row.kind === 'unsure' && row.quantityMilli === onlyOnePiece ? { ...row, kind: 'unit' } : row
}

function settleKinds(read: CrewQuoteText): CrewQuoteText {
  const rows = read.rows.map(sureOfOne)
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

export const longestRemark = 300

export type CrewQuoteHints = { crewNames?: string[]; trade?: string }

export function readCrewQuote(text: string, { crewNames = [], trade = '' }: CrewQuoteHints = {}): CrewQuoteText {
  const reading: Reading = { rows: [], others: [], total: null, discount: 0, tax: 0, saysMaterials: new Set(), remarks: [] }
  if (!pushTableRows(text, trade, reading)) {
    let section = ''
    let id = 0
    let listsExcluded = false
    for (const written of messageLines(text, crewNames)) {
      const [greeting, message] = cutGreeting(written, reading.rows.length === 0)
      if (greeting) {
        id += 1
        reading.others.push({ id, text: tidy(greeting), kind: 'chat' })
      }
      listsExcluded &&= written !== ''
      for (const piece of splitLine(message)) {
        const line = tidy(piece.text)
        if (!line) {
          continue
        }
        id += 1
        if (exclusionTitle.test(line)) {
          listsExcluded = true
          reading.others.push({ id, text: line, kind: 'heading' })
          continue
        }
        if (listsExcluded && isPlainWords(line)) {
          reading.others.push({ id, text: `不含${line}`, kind: 'note' })
          reading.remarks.push(`不含${line}`)
          continue
        }
        listsExcluded = false
        const isTrade = trade !== '' && sameTrade(line.replace(/[:：]$/, ''), trade)
        if (isTrade) {
          reading.others.push({ id, text: line, kind: 'heading' })
          section = ''
        } else if (readOne(id, { text: line, section: piece.place ?? section }, reading, piece.unclear ? piece.parts : []) === 'heading' && !piece.inline) {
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
