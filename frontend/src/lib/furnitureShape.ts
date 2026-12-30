export type FurnitureKind = 'sofa' | 'chair' | 'bed' | 'mattress' | 'table' | 'cabinet' | 'curtain' | 'pendant' | 'standLamp' | 'rug' | 'frame' | 'cushion' | 'plant' | 'box'

const kinds: [RegExp, FurnitureKind][] = [
  [/抱枕|靠枕|枕|寢具|棉被|被套/u, 'cushion'],
  [/床墊/u, 'mattress'],
  [/床頭燈|檯燈|桌燈|立燈|落地燈/u, 'standLamp'],
  [/燈/u, 'pendant'],
  [/床頭櫃|櫃|書架|層架|冰箱|洗衣機|烘衣機|電視架/u, 'cabinet'],
  [/沙發/u, 'sofa'],
  [/椅|凳/u, 'chair'],
  [/床/u, 'bed'],
  [/桌|茶几|邊几|几$/u, 'table'],
  [/簾|窗紗|百葉/u, 'curtain'],
  [/毯|地墊|腳踏墊/u, 'rug'],
  [/鏡|畫|電視/u, 'frame'],
  [/盆栽|植栽|植物|花/u, 'plant'],
]

export function furnitureKind(name: string): FurnitureKind {
  return kinds.find(([pattern]) => pattern.test(name))?.[1] ?? 'box'
}

export type FurnitureSize = { width?: string; depth?: string; height?: string }

const sides = [
  ['width', /(?:寬|(?<![a-z])w)\s*[:：]?\s*(\d+(?:\.\d+)?)/iu],
  ['depth', /(?:深|(?<![a-z])d)\s*[:：]?\s*(\d+(?:\.\d+)?)/iu],
  ['height', /(?:高|(?<![a-z])h)\s*[:：]?\s*(\d+(?:\.\d+)?)/iu],
] as const

const millimetres = /\d\s*(?:mm|公釐|毫米)/iu

export function furnitureSize({ size = '', spec }: { size?: string; spec: string }): FurnitureSize {
  const text = size || spec
  const found = sides.flatMap(([side, pattern]) => {
    const value = pattern.exec(text)?.[1]
    return value ? [[side, millimetres.test(text) ? String(Number(value) / 10) : value]] : []
  })
  return found.length > 1 ? Object.fromEntries(found) : {}
}
