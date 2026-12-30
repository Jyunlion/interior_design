import type { IntakeLifestyle, Need, NeedInput, NeedList, NeedPriority } from '../api/types.ts'
import { cookingOptions, householdOptions, keepOptions, petOptions, roomOptions, storageOptions, styleOptions, type IntakeOption } from './intakeLifestyle.ts'
import { wholeHome } from './clientList.ts'
import { alreadyListed, maxNeedText, usualPriority } from './needs.ts'
import { ownRoomsFirst } from './roomOffers.ts'

const moreSpaces = ['書房', '更衣室', '小孩房', '長輩房', '客房', '主浴', '客浴', '工作陽台', '儲藏室']

const storageSpaces: Record<string, string> = { clothes: '主臥', kitchenware: '廚房', collection: '客廳' }

const keepSpaces: Record<string, string> = { kitchen: '廚房', bathroom: '浴室', appliances: '廚房', sofa: '客廳', dining: '餐廳', bed: '主臥', piano: '客廳' }

function labelOf(options: IntakeOption[], key: string): string {
  return options.find((option) => option.key === key)?.label ?? ''
}

export type NeedSource = 'intake' | 'meeting' | 'case'

export function needFrom(source: NeedSource, key: string, space: string, text: string, priority: NeedPriority): NeedInput {
  return { space, text: text.slice(0, maxNeedText), priority, sourceKey: `${source}:${key}`.slice(0, 200) }
}

export function sentences(text: string): string[] {
  return text
    .split(/[\n。；;]+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean)
}

export function placed(sentence: string, spaces: string[]): { space: string; text: string } {
  const named = spaces.filter((space) => sentence.includes(space)).filter((space, _, found) => !found.some((other) => other !== space && other.includes(space)))
  const leading = named.find((space) => sentence.startsWith(space) && !/^\s*[和與跟及、/]/.test(sentence.slice(space.length)))
  if (leading) {
    return { space: leading, text: sentence.slice(leading.length).replace(/^[\s：:，,-]+/, '') || sentence }
  }
  return { space: named.length === 1 ? named[0] : wholeHome, text: sentence }
}

export function knownSpaces(rooms: string[]): string[] {
  return [...new Set([...ownRoomsFirst(rooms), ...moreSpaces])]
}

const roomsToAdd = ['elder', 'closet', 'store']

export function roomNeed({ key, label }: IntakeOption, source: NeedSource): NeedInput {
  return needFrom(source, `spaces:${key}`, label, roomsToAdd.includes(key) ? '想要有這一間' : '要重新規劃', 'want')
}

export function lifestyleNeeds(lifestyle: IntakeLifestyle, source: NeedSource): NeedInput[] {
  const suggestion = (key: string, space: string, text: string, priority: NeedPriority) => needFrom(source, key, space, text, priority)
  const { cooking, storage, pets, keepItems, keepNote, stylesLiked, stylesDisliked, styleNote } = lifestyle
  const styles = (keys: string[]) => keys.map((key) => labelOf(styleOptions, key)).filter(Boolean).join('、')
  const together = householdOptions.filter(({ key }) => key !== 'adults' && lifestyle[key] > 0)
  return [
    ...together.map(({ key, label }) => suggestion(key, wholeHome, `${label} ${lifestyle[key]} 位同住`, 'fact')),
    ...pets.map((key) => suggestion(`pets:${key}`, wholeHome, `家裡有養${labelOf(petOptions, key)}`, 'fact')),
    ...(cooking ? [suggestion('cooking', '廚房', `下廚：${labelOf(cookingOptions, cooking)}`, 'fact')] : []),
    ...storage.map((key) => suggestion(`storage:${key}`, storageSpaces[key] ?? wholeHome, `收納：${labelOf(storageOptions, key)}`, 'want')),
    ...keepItems.map((key) => suggestion(`keep:${key}`, keepSpaces[key] ?? wholeHome, `保留或沿用${labelOf(keepOptions, key)}`, 'must')),
    ...sentences(keepNote).map((text) => suggestion(`keepNote:${text}`, wholeHome, `保留或沿用：${text}`, 'must')),
    ...(stylesLiked.length > 0 ? [suggestion('stylesLiked', wholeHome, `喜歡的風格：${styles(stylesLiked)}`, 'want')] : []),
    ...(stylesDisliked.length > 0 ? [suggestion('stylesDisliked', wholeHome, `不要的風格：${styles(stylesDisliked)}`, 'must')] : []),
    ...sentences(styleNote).map((text) => suggestion(`styleNote:${text}`, wholeHome, text, 'want')),
  ]
}

export function needSuggestions({ needs, rooms, intake }: Pick<NeedList, 'needs' | 'rooms' | 'intake'>): NeedInput[] {
  const spaces = knownSpaces(rooms)
  const written = sentences(intake.spaces).map((sentence) => {
    const { space, text } = placed(sentence, spaces)
    return needFrom('intake', `spaces:${sentence}`, space, text, usualPriority(sentence))
  })
  const wantedRooms = roomOptions.filter(({ key }) => intake.lifestyle.rooms?.includes(key)).map((room) => roomNeed(room, 'intake'))
  return notListed([...written, ...wantedRooms, ...lifestyleNeeds(intake.lifestyle, 'intake')], needs)
}

export function notListed(candidates: NeedInput[], needs: Pick<Need, 'sourceKey' | 'space' | 'text'>[]): NeedInput[] {
  const fresh: NeedInput[] = []
  for (const candidate of candidates) {
    if (!needs.some((need) => need.sourceKey === candidate.sourceKey) && !alreadyListed([...needs, ...fresh], candidate)) {
      fresh.push(candidate)
    }
  }
  return fresh
}
