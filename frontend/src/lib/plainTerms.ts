import type { CabinetInput, DoorInput, AirconInput, LineItem } from '../api/types.ts'

export type PlainTerm = { term: string; meaning: string }

const terms: (PlainTerm & { found: RegExp })[] = [
  { term: 'V313', found: /V313/i, meaning: '通過防潮測試的塑合板等級，比一般板材耐潮' },
  { term: '塑合板', found: /塑合板/, meaning: '木屑加膠壓成的板子，系統櫃最常用的板材' },
  { term: 'E0、E1', found: /(^|[^a-z\d])E[01](?![a-z\d])/i, meaning: '甲醛釋放量的等級，數字越小釋放越少' },
  { term: '木心板', found: /木心板/, meaning: '中間是實木條、兩面貼薄板的板子，木作櫃常用' },
  { term: '發泡板', found: /發泡板/, meaning: '塑膠類的板子，不怕水，浴室櫃常用' },
  { term: '緩衝鉸鏈', found: /緩衝鉸[鏈鍊]/, meaning: '關門時會自己慢慢闔上的門片五金' },
  { term: '鉸鏈', found: /(^|[^衝])鉸[鏈鍊]/, meaning: '把門接在門框上、讓門能轉的五金；裝在哪一側，門就繞著那一側轉' },
  { term: '門止', found: /門止/, meaning: '擋住門、不讓它撞到牆的小五金，有些還能把門吸住' },
  { term: '隱藏門', found: /隱藏門/, meaning: '關起來和牆面同一個平面、看不太出來的門' },
  { term: '系統櫃', found: /系統櫃/, meaning: '工廠裁好板子、到現場組裝的櫃子' },
  { term: '櫃型', found: /櫃型/, meaning: '櫃子的高矮：高櫃、半高櫃、矮櫃或吊櫃' },
  { term: '高櫃', found: /(^|[^半])高櫃/, meaning: '從地板做到約 180 公分以上，或一路到天花板' },
  { term: '半高櫃', found: /半高櫃/, meaning: '約 100 到 180 公分高' },
  { term: '矮櫃', found: /矮櫃/, meaning: '約 100 公分以下，上面可以放東西' },
  { term: '吊櫃', found: /吊櫃/, meaning: '掛在牆上、不落地的櫃子' },
  { term: '1/2B 磚牆', found: /(1\/2|½|半)\s*B|半磚牆/i, meaning: '磚塊側邊排一排砌成的牆，抹完水泥大約 12 公分厚' },
  { term: '1B 磚牆', found: /(^|[^/a-z\d])1\s*B(?![a-z\d])/i, meaning: '用整塊磚的長度當厚度的牆，抹完水泥大約 24 公分厚' },
  { term: '輕隔間', found: /輕隔間/, meaning: '骨架兩面封板做成的隔間牆，中間可以塞隔音棉' },
  { term: '矽酸鈣板', found: /矽酸鈣板/, meaning: '防火、比較耐潮的板子，天花板和隔間最常用' },
  { term: '平釘天花板', found: /平[釘頂]/, meaning: '做成一片平的天花板，沒有高低造型' },
  { term: '見底', found: /見底|去皮/, meaning: '把牆或地的舊表面敲掉，敲到看見裡面的磚或水泥' },
  { term: '打底', found: /打底|粗底/, meaning: '先抹一層水泥把牆或地找平，之後才能貼磚' },
  { term: '粉光', found: /粉光/, meaning: '水泥表面抹細抹平的最後一層，之後可以上漆或鋪木地板' },
  { term: '洩水', found: /洩水/, meaning: '地面做一點斜度，讓水流向排水孔' },
  { term: '批土', found: /批土/, meaning: '上漆前用補土把凹洞和接縫補平' },
  { term: '吊隱式', found: /吊隱/, meaning: '冷氣藏在天花板裡，只看得到出風口，要留可以打開的維修孔' },
  { term: '嵌入式', found: /[嵌崁]入式/, meaning: '冷氣機身藏在天花板裡，面板和天花板齊平，往四邊吹' },
  { term: '排水器', found: /排水器/, meaning: '水沒辦法自己往下流時，用小馬達把冷氣的水抽走；運轉時有一點聲音' },
  { term: '專用迴路', found: /專用?迴路|專電/, meaning: '從電箱單獨拉一條線，只給一台電器用' },
  { term: '才', found: /每\s*才|\d\s*才(?![能會可有是])/, meaning: '面積單位，1 才是 30.3 × 30.3 公分，36 才等於 1 坪' },
  { term: '尺', found: /每\s*尺|\d\s*尺(?!寸)/, meaning: '台尺，1 尺是 30.3 公分；櫃子常用寬度幾尺來計價' },
  { term: '式', found: /\d\s*式/, meaning: '整組一起算一個價錢，不再細分數量' },
]

export function plainTerms(texts: string[]): PlainTerm[] {
  const text = texts.join('\n')
  return terms.filter(({ found }) => found.test(text)).map(({ term, meaning }) => ({ term, meaning }))
}

export function cabinetTexts({ name, kind, form, door, board, hardware, interior, note }: CabinetInput): string[] {
  return [name, kind, form, door, board, hardware, interior, note]
}

export function doorTexts({ kind, place, swing, finish, lock, stopper, note }: DoorInput): string[] {
  return [kind, place, swing, finish, lock, stopper, note]
}

export function airconTexts({ kind, place, outdoor, drain, power, note }: AirconInput): string[] {
  return [kind, place, outdoor, drain, power, note]
}

export function itemTexts({ name, brandModel, note, unit }: Pick<LineItem, 'name' | 'brandModel' | 'note' | 'unit'>): string[] {
  return [name, brandModel, note, `1 ${unit}`]
}
