import { foldText } from './clientList.ts'

export type QuotedLine = { key?: string; trade: string; space?: string; name: string; deduction?: boolean }

export type ExclusionConflict = { exclusion: string; item: string; key?: string }

type Topic = { said: RegExp; quoted: RegExp; besides?: RegExp }

const topics: Topic[] = [
  { said: /(?:冷氣|空調).*(?:配管|管線|銅管)/, quoted: /(?:冷氣|空調).*(?:配管|管線|銅管|冷媒管)/, besides: /包|封/ },
  { said: /(?:冷氣|空調)(?:$|設備|主機|機)/, quoted: /(?:冷氣|空調)(?:設備|主機|室內機|室外機|機)|(?:分離式|吊隱式?|變頻|壁掛式?|一對.)(?:冷氣|空調)/, besides: /架|孔|排水|移/ },
  { said: /燈具|燈飾/, quoted: /(?:嵌|崁|吊|壁|吸頂|筒|軌道|投射|線[型形]|層板|感應|閱讀|床頭)燈|燈條|燈具/, besides: /開孔|出線|燈溝|線路/ },
  { said: /窗簾/, quoted: /窗簾|捲簾|百葉簾|調光簾|紗簾|風琴簾/, besides: /盒|軌道/ },
  { said: /家電/, quoted: /冰箱|洗衣機|烘衣機|洗碗機|電視機|烤箱|微波爐|除濕機/, besides: /櫃|插座|電源|水|位|牆|台|架/ },
  { said: /衛浴設備/, quoted: /馬桶|面盆|臉盆|浴缸|花灑/, besides: /水|管|移|台|櫃/ },
  { said: /三機/, quoted: /三機|[抽排]油煙機|瓦斯爐|烘碗機/, besides: /插座|電源|水|管|櫃/ },
]

const sideWork = /拆|預留|迴路|配線|插座|保護|安裝|清運|包覆|包管|維修孔|盒/
const conditional = /發現|超過|超出|以上/
const aspects = /^(?:配管|管線|設備|安裝|清潔費|保證金|五金|龍頭|排水|電源|清運|檯面|施工|材料|搬運)$/

function plain(text: string): string {
  return foldText(text.replace(/[（(][^）)]*[）)]/g, ''))
}

function quotedName({ name }: QuotedLine): string {
  return foldText(name.replace(/[（(][^）)]*(?:不含|不包|未含)[^）)]*[）)]/g, '').replace(/(?:不含|不包|未含).*$/, ''))
}

type Said = { within: string; pieces: string[] }

function said(exclusion: string): Said {
  const text = plain(exclusion).replace(/^.*以外的?/, '')
  const [, within, left] = /^(.+?)(?:不含|不包含|不包括)(.+)$/.exec(text) ?? ['', '', text]
  const [first, ...others] = left.split(/以及|[與和及、，,／/＋+]/).filter(Boolean)
  const subject = first?.replace(/(?:設備|主機|安裝|保證金|材料)$/, '') ?? ''
  return { within, pieces: first ? [first, ...others.map((piece) => (aspects.test(piece) ? subject + piece : piece))] : [] }
}

export function excludedPieces(exclusion: string): string[] {
  const { within, pieces } = said(exclusion)
  return pieces.map((piece) => within + piece)
}

function placeWord(within: string): RegExp {
  if (/廚/.test(within)) {
    return /廚/
  }
  return /浴|衛/.test(within) ? /浴|衛/ : new RegExp(within.slice(0, 2).replace(/[^\p{L}\p{N}]/gu, '.'), 'u')
}

function names(piece: string, name: string): boolean {
  const topic = topics.find((candidate) => candidate.said.test(piece))
  const beside = [sideWork, topic?.besides].some((words) => words?.test(name) && !words.test(piece))
  return !beside && ((piece.length > 1 && name.includes(piece)) || (topic?.quoted.test(name) ?? false))
}

export function exclusionConflicts(exclusions: string[], items: QuotedLine[]): ExclusionConflict[] {
  const quoted = items.filter(({ deduction }) => !deduction).map((item) => ({ item, name: quotedName(item) })).filter(({ name }) => name !== '')
  return exclusions.flatMap((exclusion) => {
    if (conditional.test(exclusion)) {
      return []
    }
    const { within, pieces } = said(exclusion)
    const place = within ? placeWord(within) : null
    const found = quoted.find(({ item, name }) => (!place || place.test(name + (item.space ?? ''))) && pieces.some((piece) => names(piece, name)))
    return found ? [{ exclusion, item: found.item.name.trim(), key: found.item.key }] : []
  })
}
