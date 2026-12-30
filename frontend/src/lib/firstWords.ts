import type { NeedInput, NeedList, NeedPriority } from '../api/types.ts'
import { wholeHome } from './clientList.ts'
import { knownSpaces, needFrom, notListed, placed, sentences } from './needSuggestions.ts'
import { reasonStart, usualPriority } from './needs.ts'

const surveyHeading = '新客需求調查'
const surveyLine = /^(?:預算|屋況|坪數|希望完工|想要的空間|空間需求|同住成員|寵物|下廚|收納習慣|保留或沿用|喜歡的風格|不喜歡的風格|風格補充)：/
const bullet = /^(?:[-*•・‧]|\d+[.)、）](?!\d)|[（(]\d+[)）])\s*/
const betweenClauses = /(?<!\d)[，,]|[，,](?!\d)/
const goesWithBefore = /^(?:但|可是|不過|所以|而且|才|就|如果|讓|給|可以|這樣|方便|以後)/
const insteadOf = /^(?:放|改|換|做|留|用|直接|只|變)/
const avoids = /^(?:不要|不想|不喜歡)|(?:不要|不想)/
const sameRoom = /^(?:也|還|再|又)/
const anotherWish = /^(?:很多|多|大|要|還要|有|想|一個|一間)/

const aboutHome = /[\d一二兩三四五六]大[\d一二兩三四五六]小|養.{0,4}[貓狗]|同住|[常天].{0,2}(?:下廚|煮|開伙)|在家(?:工作|上班)/
const aboutHouse = /[\d一二兩三四五六七八九十]\s*坪|屋齡|老屋|老公寓|老房子|中古屋|新成屋|預售屋|毛胚|透天|電梯大樓|大樓|華廈|公寓|套房|樓中樓|[\d一二兩三四五]\s*房|格局|採光|西曬|挑高/
const wantsChange = /想|要|希望|改|換|變|隔|打通|打掉|加|增|多|做|拆|留|避|擋|遮|更|一點|最好|喜歡/
const forHerself = /預算(?!再|夠)|\d\s*萬|\d{4}|電話|介紹|來電|見面|報價|約.{0,6}(?:看|見)/

function wishesOf(clause: string): string[] {
  const parts = clause.split('、')
  return parts.length > 1 && parts.slice(1).every((part) => anotherWish.test(part)) ? parts : [clause]
}

function clausesOf(sentence: string): string[] {
  const clauses: string[] = []
  for (const part of sentence.split(betweenClauses).map((each) => each.trim()).filter(Boolean)) {
    const before = clauses.at(-1)
    if (before !== undefined && (goesWithBefore.test(part) || reasonStart.test(part) || (avoids.test(before) && insteadOf.test(part)))) {
      clauses[clauses.length - 1] = `${before}，${part}`
    } else {
      clauses.push(part)
    }
  }
  return clauses.flatMap(wishesOf)
}

function guessedPriority(text: string): NeedPriority {
  if (aboutHome.test(text) || (aboutHouse.test(text) && !wantsChange.test(text) && usualPriority(text) === 'want')) {
    return 'fact'
  }
  if (/有預算|預算夠/.test(text)) {
    return 'budget'
  }
  return /一定|務必|必須/.test(text) ? 'must' : usualPriority(text)
}

function writtenByHand(notes: string): string[] {
  const lines = notes.split('\n').map((line) => line.trim())
  return lines[0] === surveyHeading ? lines.slice(1).filter((line) => !surveyLine.test(line)) : lines
}

export function firstWordNeeds({ needs, rooms, intake, caseNotes = '' }: Pick<NeedList, 'needs' | 'rooms' | 'intake' | 'caseNotes'>): NeedInput[] {
  const spaces = knownSpaces(rooms)
  const { keepNote, styleNote } = intake.lifestyle
  const inSurvey = [intake.spaces, keepNote, styleNote].join('\n')
  const drafts = writtenByHand(caseNotes)
    .flatMap((line) => sentences(line.replace(bullet, '')))
    .flatMap((sentence) => {
      let room = wholeHome
      return clausesOf(sentence).map((clause) => {
        const { space, text } = placed(clause, spaces)
        room = space === wholeHome && sameRoom.test(clause) ? room : space
        return needFrom('case', clause, room, text, guessedPriority(clause))
      })
    })
  return notListed(drafts, needs).filter(({ sourceKey }) => !inSurvey.includes(sourceKey.slice('case:'.length)))
}

export function startsLeftOut({ sourceKey }: Pick<NeedInput, 'sourceKey'>): boolean {
  return forHerself.test(sourceKey)
}
