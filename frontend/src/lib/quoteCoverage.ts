import { foldText } from './clientList.ts'
import type { DraftItem } from './items.ts'
import { type ListCount, missingFrom, type QuoteList } from './listQuote.ts'
import { compactName } from './missingItems.ts'
import { sameTrade, tradeKey } from './tradeKey.ts'

type Line = { trade: string; unit: string; space: string; name: string; pieces: string[] }

type Family = { work: RegExp; trade?: RegExp; beside: RegExp; types: [string, RegExp][]; lumps: RegExp }

type Field = QuoteList['field']

const replaced = /拆除?(?:後|並|及)?(?=更換|換新|重做|新作)|更換|換新/g
const included = /[（(][^）)]*[）)]|(?:不含|未含|含).*$/g

const families: Record<Exclude<Field, 'surface'>, Family> = {
  aircon: {
    work: /冷氣|空調|分離式|吊隱|一對[一二三四多]/,
    trade: /空調|冷氣/,
    beside: /拆|移機|移位|清洗|保養|維修|修理|配管|銅管|冷媒|排水|洩水|迴路|電源|配電|插座|架|風管|出風|包管|包覆|封板|遮|孔|預留|管線|管路|配線|電線/,
    types: [],
    lumps: /^(?:空調|冷氣)(?:設備)?$/,
  },
  door: {
    work: /門/,
    beside: /拆|維修|修理|櫃|鎖|把手|門止|門擋|五金|漆|鋁|窗|鐵|捲|大門|玄關|淋浴|門檻|門口|門鈴|門禁|保護|清潔/,
    types: [
      ['bath', /浴室門|浴廁門|浴門|廁所門|衛浴門|塑鋼門/],
      ['sliding', /拉門|滑門|推拉|穀倉門/],
      ['hidden', /隱藏|隱形|暗門/],
      ['folding', /[摺折]疊?門/],
      ['room', /房間門|房門|臥室門|臥門|書房門/],
    ],
    lumps: /^(?:木作|木工|門窗)$/,
  },
  light: {
    work: /燈|照明/,
    beside: /拆|維修|迴路|出線|配線|線路|燈溝|開孔|插座|開關|預留|清潔|浴霸/,
    types: [
      ['recessed', /[嵌崁]燈|筒燈/],
      ['strip', /燈條|燈帶|線燈|間接光/],
      ['track', /軌道/],
      ['pendant', /吊燈/],
      ['ceiling', /吸頂/],
      ['wall', /壁燈/],
    ],
    lumps: /^(?:燈具|燈飾|照明)(?:設備)?$/,
  },
  outlet: {
    work: /插座|雙孔?插|單孔?插|usb|開關|單切|雙切|三路|網路|弱電|資訊|電視|第四台|迴路|專迴|出線/,
    beside: /拆|移位|遷移|維修|修理|保護|電視[牆櫃]|冷氣|空調/,
    types: [
      ['socket', /插座|雙孔?插|單孔?插|usb/],
      ['switch', /開關|單切|雙切|三路/],
      ['network', /網路|弱電|資訊|電視|第四台/],
      ['circuit', /迴路|專迴/],
      ['lamp', /出線/],
    ],
    lumps: /^(?:水電|弱電|電氣)$|水電(?:更新|重拉|重配|全換|配置)|(?:電線|電路|配線)(?:更新|重拉|重配|全換)/,
  },
  cabinet: {
    work: /櫃|廚具|流理台|系統[家傢][具俱]|櫥/,
    beside: /拆|漆|維修|門片|把手|五金|鉸鏈|保護|清潔|燈|插座/,
    types: [
      ['half', /半高|中高/],
      ['hanging', /吊櫃|上櫃/],
      ['low', /矮|下櫃|電視|地櫃|浴櫃/],
      ['tall', /(?<!半)高櫃|衣櫃|書櫃|鞋櫃|到頂/],
    ],
    lumps: /^$/,
  },
}

const surfaceFamily: Family = {
  work: /磚|地板|地坪|牆|壁|漆|塗料|粉刷|批土|天花|踢腳|石材|大理石|磨石|水泥|地毯|spc/,
  beside: /拆|打除|保護|清潔|細清|粗清|防水|隔間|整平|補平|燈|插座|櫃/,
  types: [
    ['skirting', /踢腳/],
    ['ceiling', /天花|平頂/],
    ['floor', /地板|地坪|地磚|地面|磨石|地毯|spc/],
    ['wall', /牆|壁/],
  ],
  lumps: /^$/,
}

const kitchen = /廚具|廚櫃|櫥櫃|流理/

const materials = [/磚/, /木地板|超耐磨/, /spc|塑膠地/, /石材|大理石/, /水泥|磨石/, /漆|塗料|粉刷|批土/, /壁紙|壁布/, /地毯/]

function lineOf({ trade, unit, name, space = '' }: DraftItem): Line {
  const whole = name.replace(replaced, '').replace(included, '')
  return { trade, unit: unit.trim(), space, name: compactName(name), pieces: whole.split(/[、,，及與和跟/／+＋]/).map(compactName).filter(Boolean) }
}

function typesIn(family: Family, text: string): string[] {
  return family.types.filter(([, words]) => words.test(text)).map(([type]) => type)
}

function agrees(family: Family, piece: string, kind: string): boolean {
  const said = typesIn(family, piece)
  const wanted = typesIn(family, kind)
  return said.length === 0 || piece.includes(compactName(kind)) || said.some((type) => wanted.includes(type))
}

function isLump(family: Family, { name }: Line): boolean {
  return family.lumps.test(tradeKey(name.replace(/^全[室屋]/, '').replace(/費用?$/, '')))
}

function doesWork(family: Family, { trade }: Line, piece: string): boolean {
  return (family.work.test(piece) || Boolean(family.trade?.test(trade))) && !family.beside.test(piece)
}

function namesPlace({ name, space }: Line, place: string): boolean {
  const wanted = compactName(place)
  return name.length > 1 && (name.includes(wanted) || (wanted.endsWith(name) && wanted === compactName(space) + name))
}

function sameMaterial(line: Line, { kind, trade = '' }: ListCount): boolean {
  return !trade || !line.trade.trim() || sameTrade(line.trade, trade) || materials.some((words) => words.test(line.name) && words.test(foldText(kind)))
}

function covers(field: Field, line: Line, count: ListCount): boolean {
  if (field === 'surface') {
    return sameMaterial(line, count) && line.pieces.some((piece) => doesWork(surfaceFamily, line, piece) && agrees(surfaceFamily, piece, surfaceKind(count.kind)))
  }
  if (field === 'cabinet' && kitchen.test(count.kind) !== kitchen.test(line.trade + line.name)) {
    return false
  }
  const family = families[field]
  return isLump(family, line) || line.pieces.some((piece) => doesWork(family, line, piece) && agrees(family, piece, count.kind))
}

function surfaceKind(kind: string): string {
  return kind.slice(kind.lastIndexOf('（') + 1)
}

function fromAnyList({ outlet, cabinet, light, door, aircon, surface }: DraftItem): boolean {
  return Boolean(outlet ?? cabinet ?? light ?? door ?? aircon ?? surface)
}

export function notInQuote(list: QuoteList, counts: ListCount[], items: DraftItem[]): ListCount[] {
  const lines = items.filter((item) => !item.deduction && item.name.trim() && !fromAnyList(item)).map(lineOf)
  return missingFrom(list, items, counts).filter(
    (count) => !lines.some((line) => covers(list.field, line, count)) && !(list.field === 'cabinet' && count.spaces.every(({ space }) => lines.some((line) => namesPlace(line, space)))),
  )
}
