import type { Belongings, BelongingKey, FirstMeetingAnswer, IntakeLifestyle } from '../api/types.ts'
import { hasAnswer, peopleOf } from './firstMeeting.ts'

export type People = Record<'adults' | 'children' | 'elders', number>
export type Level = 'few' | 'usual' | 'many'

export const levels: { level: Level; name: string }[] = [
  { level: 'few', name: '少' },
  { level: 'usual', name: '一般' },
  { level: 'many', name: '多' },
]

type Amounts = Record<Level, number>
export type OwnedItem = { key: BelongingKey; label: string; unit: string; step: number; per: Partial<Record<keyof People | 'home', Amounts>> }
export type OwnedGroup = { group: string; ask: string; about?: keyof People; manyWhen: string; items: OwnedItem[] }

const amounts = (few: number, usual: number, many: number): Amounts => ({ few, usual, many })

export const ownedGroups: OwnedGroup[] = [
  {
    group: 'adultClothes', ask: '大人的衣服', about: 'adults', manyWhen: 'clothes', items: [
      { key: 'adultHanging', label: '要掛的', unit: '件', step: 10, per: { adults: amounts(25, 50, 80) } },
      { key: 'adultFolded', label: '要摺的', unit: '件', step: 10, per: { adults: amounts(25, 40, 60) } },
    ],
  },
  {
    group: 'childClothes', ask: '小孩的衣服', about: 'children', manyWhen: 'clothes', items: [
      { key: 'childHanging', label: '要掛的', unit: '件', step: 5, per: { children: amounts(10, 20, 30) } },
      { key: 'childFolded', label: '要摺的', unit: '件', step: 5, per: { children: amounts(30, 40, 60) } },
    ],
  },
  {
    group: 'elderClothes', ask: '長輩的衣服', about: 'elders', manyWhen: 'clothes', items: [
      { key: 'elderHanging', label: '要掛的', unit: '件', step: 5, per: { elders: amounts(15, 30, 50) } },
      { key: 'elderFolded', label: '要摺的', unit: '件', step: 5, per: { elders: amounts(25, 40, 60) } },
    ],
  },
  { group: 'shoes', ask: '鞋子', manyWhen: 'clothes', items: [{ key: 'shoes', label: '全家', unit: '雙', step: 2, per: { adults: amounts(5, 8, 15), children: amounts(3, 4, 6), elders: amounts(3, 5, 8) } }] },
  { group: 'books', ask: '書', manyWhen: 'books', items: [{ key: 'books', label: '全家', unit: '本', step: 20, per: { home: amounts(40, 100, 300) } }] },
  { group: 'bedding', ask: '換季的棉被', manyWhen: 'bulky', items: [{ key: 'bedding', label: '沒在用的', unit: '床', step: 1, per: { adults: amounts(0.5, 1, 1.5), children: amounts(1, 1, 2), elders: amounts(1, 1, 2) } }] },
  { group: 'appliances', ask: '廚房小家電', manyWhen: 'kitchenware', items: [{ key: 'appliances', label: '電鍋、烤箱這類', unit: '台', step: 1, per: { home: amounts(2, 4, 7) } }] },
]

export const mostOwned = 9999

export function livingHere(household: FirstMeetingAnswer | undefined, intake: IntakeLifestyle | null): { people: People; source: '第一次見面' | '需求調查' | '' } {
  if (hasAnswer(household) && household.picked.length > 0) {
    return { people: peopleOf(household), source: '第一次見面' }
  }
  const people = { adults: intake?.adults ?? 0, children: intake?.children ?? 0, elders: intake?.elders ?? 0 }
  return { people, source: headcount(people) > 0 ? '需求調查' : '' }
}

export function headcount({ adults, children, elders }: People): number {
  return adults + children + elders
}

export function saidMuch(storage: FirstMeetingAnswer | undefined, intake: IntakeLifestyle | null): string[] {
  return hasAnswer(storage) ? storage.picked : (intake?.storage ?? [])
}

export function amountAt({ per }: OwnedItem, people: People, level: Level): number {
  return Math.ceil(Object.entries(per).reduce((sum, [who, each]) => sum + each[level] * (who === 'home' ? 1 : people[who as keyof People]), 0))
}

export function groupsFor(people: People, saved: Belongings): OwnedGroup[] {
  return ownedGroups.filter(({ about, items }) => !about || people[about] > 0 || items.some(({ key }) => (saved[key] ?? 0) > 0))
}

export function levelAmounts(group: OwnedGroup, people: People, level: Level): Belongings {
  return Object.fromEntries(group.items.map((item) => [item.key, amountAt(item, people, level)]))
}

export function suggestedLevel({ manyWhen }: OwnedGroup, said: string[]): Level {
  return said.includes(manyWhen) ? 'many' : 'usual'
}

export function isAsked({ items }: OwnedGroup, saved: Belongings): boolean {
  return items.some(({ key }) => saved[key] !== undefined)
}

export function ownedNow(groups: OwnedGroup[], people: People, said: string[], saved: Belongings): Belongings {
  return Object.fromEntries(groups.flatMap((group) => {
    const suggested = levelAmounts(group, people, suggestedLevel(group, said))
    return group.items.map(({ key }) => [key, saved[key] ?? suggested[key] ?? 0])
  }))
}

export function levelOf(group: OwnedGroup, people: People, owned: Belongings): Level | undefined {
  return levels.find(({ level }) => {
    const at = levelAmounts(group, people, level)
    return group.items.every(({ key }) => at[key] === owned[key])
  })?.level
}

export function groupText({ items }: OwnedGroup, owned: Belongings): string {
  return items.map(({ key, label, unit }) => `${items.length > 1 ? `${label} ` : ''}${owned[key] ?? 0} ${unit}`).join('、')
}
