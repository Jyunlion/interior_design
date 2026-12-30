import { tradeLook } from './tradeIcons.ts'

const drawings = {
  key: 'M7.5 12.5a4.5 4.5 0 1 1 3.6-1.8L20.5 20v.5h-3.2v-2.3H15v-2.3h-2.2l-3-3M6.7 7.2v.1',
  card: 'M3 5.5h18v13H3zM6.3 14.8h4.5M14.2 9.3a4 4 0 0 1 0 5.4M16.7 7.8a7 7 0 0 1 0 8.4M6.3 9h3v2.6h-3z',
  remote: 'M8 2.8h8v18.4H8zM12 7.8a1.4 1.4 0 1 0 0-2.8 1.4 1.4 0 0 0 0 2.8zM10.5 11.2h.1M13.5 11.2h.1M10.5 14.2h.1M13.5 14.2h.1M10.5 17.2h.1M13.5 17.2h.1',
  warranty: 'M5.5 3h13v18h-13zM12 7l4 1.5v2.6c0 2.4-1.6 4-4 5-2.4-1-4-2.6-4-5V8.5zM10.2 11.2l1.4 1.4 2.4-2.5',
  booklet: 'M12 6.2C10 4.6 7 4.2 3.5 4.5v14c3.5-.3 6.5.1 8.5 1.7 2-1.6 5-2 8.5-1.7v-14C17 4.2 14 4.6 12 6.2zM12 6.2v14',
  spare: 'M3.5 8 12 3.8 20.5 8v8.5L12 20.8l-8.5-4.3zM3.5 8l8.5 4.3L20.5 8M12 12.3v8.5M7.7 5.9l8.6 4.3v3.2',
  tile: tradeLook('磁磚').path,
  floor: tradeLook('地板').path,
  paint: tradeLook('油漆').path,
  other: 'M4 8.5h16v11.5H4zM3 4.8h18v3.7H3zM12 4.8v15.2',
}

export type HandoverShape = keyof typeof drawings

const named: [RegExp, HandoverShape][] = [
  [/遙控/, 'remote'],
  [/扣|卡片|門卡|房卡|門禁卡|感應/, 'card'],
  [/鑰匙|鎖匙/, 'key'],
  [/保固|保證/, 'warranty'],
  [/說明書|手冊|使用書|文件|圖面/, 'booklet'],
  [/磁磚|壁磚|地磚|石材/, 'tile'],
  [/地板/, 'floor'],
  [/漆/, 'paint'],
  [/材料|備用|剩餘|備品/, 'spare'],
]

export function handoverShape(name: string): HandoverShape {
  return named.find(([words]) => words.test(name))?.[1] ?? 'other'
}

export const handoverDrawing = (shape: HandoverShape) => drawings[shape]
