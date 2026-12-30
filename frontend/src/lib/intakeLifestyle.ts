import type { IntakeLifestyle } from '../api/types.ts'

export type IntakeOption = { key: string; label: string }

export const roomOptions: IntakeOption[] = [
  { key: 'living', label: '客廳' },
  { key: 'dining', label: '餐廳' },
  { key: 'kitchen', label: '廚房' },
  { key: 'bath', label: '浴室' },
  { key: 'master', label: '主臥' },
  { key: 'second', label: '次臥' },
  { key: 'kids', label: '小孩房' },
  { key: 'elder', label: '長輩房' },
  { key: 'study', label: '書房' },
  { key: 'closet', label: '更衣室' },
  { key: 'store', label: '儲藏室' },
  { key: 'balcony', label: '陽台' },
  { key: 'whole', label: '全室' },
]

export const petOptions: IntakeOption[] = [
  { key: 'cat', label: '貓' },
  { key: 'dog', label: '狗' },
  { key: 'otherPet', label: '其他寵物' },
]

export const cookingOptions: IntakeOption[] = [
  { key: 'daily', label: '幾乎每天' },
  { key: 'sometimes', label: '偶爾' },
  { key: 'rarely', label: '很少' },
]

export const storageOptions: IntakeOption[] = [
  { key: 'clothes', label: '衣服鞋包多' },
  { key: 'books', label: '書多' },
  { key: 'kitchenware', label: '鍋具家電多' },
  { key: 'collection', label: '收藏要展示' },
  { key: 'bulky', label: '行李箱等大型物品' },
  { key: 'hidden', label: '喜歡收進櫃子' },
  { key: 'open', label: '常用的想擺外面' },
]

export const keepOptions: IntakeOption[] = [
  { key: 'floor', label: '地板' },
  { key: 'kitchen', label: '廚具' },
  { key: 'cabinets', label: '櫃子' },
  { key: 'bathroom', label: '衛浴設備' },
  { key: 'aircon', label: '冷氣' },
  { key: 'appliances', label: '冰箱洗衣機' },
  { key: 'sofa', label: '沙發' },
  { key: 'dining', label: '餐桌椅' },
  { key: 'bed', label: '床' },
  { key: 'piano', label: '鋼琴' },
]

export const styleOptions: IntakeOption[] = [
  { key: 'modern', label: '現代簡約' },
  { key: 'nordic', label: '北歐' },
  { key: 'japanese', label: '日式無印' },
  { key: 'cream', label: '奶油風' },
  { key: 'wabisabi', label: '侘寂' },
  { key: 'industrial', label: '工業風' },
  { key: 'luxury', label: '輕奢' },
  { key: 'american', label: '美式' },
  { key: 'country', label: '鄉村' },
  { key: 'chinese', label: '新中式' },
]

export const householdOptions: { key: 'adults' | 'children' | 'elders'; label: string }[] = [
  { key: 'adults', label: '大人' },
  { key: 'children', label: '小孩' },
  { key: 'elders', label: '長輩' },
]

export const maxHousehold = 20
export const maxLifestyleNote = 300

export const emptyLifestyle: IntakeLifestyle = {
  rooms: [],
  adults: 0,
  children: 0,
  elders: 0,
  pets: [],
  cooking: '',
  storage: [],
  keepItems: [],
  keepNote: '',
  stylesLiked: [],
  stylesDisliked: [],
  styleNote: '',
}

function labelsOf(options: IntakeOption[], keys: string[]): string {
  return options
    .filter((option) => keys.includes(option.key))
    .map((option) => option.label)
    .join('、')
}

export type IntakeFact = { title: string; text: string }

function fact(title: string, ...parts: string[]): IntakeFact {
  return { title, text: parts.filter(Boolean).join('；') }
}

export function styleNames(keys: string[]): string {
  return labelsOf(styleOptions, keys)
}

export function lifestyleFacts(lifestyle: IntakeLifestyle): { rooms: IntakeFact; habits: IntakeFact[]; keep: IntakeFact; styles: IntakeFact[] } {
  const people = householdOptions
    .filter(({ key }) => lifestyle[key] > 0)
    .map(({ key, label }) => `${label} ${lifestyle[key]} 位`)
    .join('、')
  return {
    rooms: fact('想要的空間', labelsOf(roomOptions, lifestyle.rooms ?? [])),
    habits: [
      fact('同住成員', people),
      fact('寵物', labelsOf(petOptions, lifestyle.pets)),
      fact('下廚', labelsOf(cookingOptions, [lifestyle.cooking])),
      fact('收納習慣', labelsOf(storageOptions, lifestyle.storage)),
    ],
    keep: fact('保留或沿用', labelsOf(keepOptions, lifestyle.keepItems), lifestyle.keepNote),
    styles: [fact('喜歡的風格', styleNames(lifestyle.stylesLiked)), fact('不喜歡的風格', styleNames(lifestyle.stylesDisliked)), fact('風格補充', lifestyle.styleNote)],
  }
}

export function lifestyleSummary(lifestyle: IntakeLifestyle): string[] {
  const { rooms, habits, keep, styles } = lifestyleFacts(lifestyle)
  return [rooms, ...habits, keep, ...styles].filter(({ text }) => text).map(({ title, text }) => `${title}：${text}`)
}

export function toggled(keys: string[], key: string): string[] {
  return keys.includes(key) ? keys.filter((picked) => picked !== key) : [...keys, key]
}

export function toggleChoice(lifestyle: IntakeLifestyle, field: 'pets' | 'storage' | 'keepItems', key: string): IntakeLifestyle {
  return { ...lifestyle, [field]: toggled(lifestyle[field], key) }
}

export function toggleStyle(lifestyle: IntakeLifestyle, field: 'stylesLiked' | 'stylesDisliked', key: string): IntakeLifestyle {
  const opposite = field === 'stylesLiked' ? 'stylesDisliked' : 'stylesLiked'
  return { ...lifestyle, [opposite]: lifestyle[opposite].filter((picked) => picked !== key), [field]: toggled(lifestyle[field], key) }
}
