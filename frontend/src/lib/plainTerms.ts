import type { CabinetInput, LineItem } from '../api/types.ts'

export type PlainTerm = { term: string; meaning: string }

const terms: (PlainTerm & { found: RegExp })[] = [
  { term: 'V313', found: /V313/i, meaning: '通過防潮測試的塑合板等級，比一般板材耐潮' },
  { term: '塑合板', found: /塑合板/, meaning: '木屑加膠壓成的板子，系統櫃最常用的板材' },
  { term: 'E0、E1', found: /E[01](?!\d)/i, meaning: '甲醛釋放量的等級，數字越小釋放越少' },
  { term: '木心板', found: /木心板/, meaning: '中間是實木條、兩面貼薄板的板子，木作櫃常用' },
  { term: '發泡板', found: /發泡板/, meaning: '塑膠類的板子，不怕水，浴室櫃常用' },
  { term: '緩衝鉸鏈', found: /緩衝鉸[鏈鍊]/, meaning: '關門時會自己慢慢闔上的門片五金' },
  { term: '系統櫃', found: /系統櫃/, meaning: '工廠裁好板子、到現場組裝的櫃子' },
  { term: '櫃型', found: /櫃型/, meaning: '櫃子的高矮：高櫃、半高櫃、矮櫃或吊櫃' },
  { term: '高櫃', found: /(^|[^半])高櫃/, meaning: '從地板做到約 180 公分以上，或一路到天花板' },
  { term: '半高櫃', found: /半高櫃/, meaning: '約 100 到 180 公分高' },
  { term: '矮櫃', found: /矮櫃/, meaning: '約 100 公分以下，上面可以放東西' },
  { term: '吊櫃', found: /吊櫃/, meaning: '掛在牆上、不落地的櫃子' },
]

export function plainTerms(texts: string[]): PlainTerm[] {
  const text = texts.join('\n')
  return terms.filter(({ found }) => found.test(text)).map(({ term, meaning }) => ({ term, meaning }))
}

export function cabinetTexts({ name, kind, form, door, board, hardware, interior, note }: CabinetInput): string[] {
  return [name, kind, form, door, board, hardware, interior, note]
}

export function itemTexts({ name, brandModel, note }: Pick<LineItem, 'name' | 'brandModel' | 'note'>): string[] {
  return [name, brandModel, note]
}
