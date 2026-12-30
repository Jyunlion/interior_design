import { tradeLook } from './tradeIcons.ts'

const bed = 'M3 19v-6.5h18V19M3 16.5h18M5 12.5V6h14v6.5M7.5 12.5v-2.8h3.6v2.8M12.9 12.5v-2.8h3.6v2.8'
const emptyRoom = 'M3.5 3.5h17v17h-17zM3.5 3.5 8 8M20.5 3.5 16 8M3.5 20.5 8 16M20.5 20.5 16 16M8 8h8v8H8z'

const diningTable = 'M8 9.5h8M12 9.5v9M9.5 18.5h5M4.5 7v11.5M4.5 13H8v5.5M19.5 7v11.5M19.5 13H16v5.5'
const toyBlocks = 'M3.5 12.5h8v8h-8zM12.5 12.5h8v8h-8zM8 4h8v8H8zM7.5 14.8v3.4M16.5 14.8v3.4M12 6.3v3.4'
const armchair = 'M7 12V6.5A2.5 2.5 0 0 1 9.5 4h5A2.5 2.5 0 0 1 17 6.5V12M4 11.5h3V15h10v-3.5h3V18H4zM6 18v2.5M18 18v2.5'
const desk = 'M3 12h18M4.5 12v8M19.5 12v8M13 12v5h6.5M6 12V7l3.5-3 2.8 2.6M10.5 8.2l3.2-3'
const wardrobe = 'M4 5h16M12 5v2.2M12 7.2 5.5 12h13zM7.5 12v8M16.5 12v8M7.5 20h9'
const shelves = 'M4 3.5v17M20 3.5v17M4 9h16M4 15h16M4 20h16M6.5 9V5.5H11V9M13.5 15v-3.5H18V15M6.5 15v-2.5H10V15'
const balcony = 'M3 12h18M3 20.5h18M4.5 12v8.5M9.5 12v8.5M14.5 12v8.5M19.5 12v8.5M12 8.7a2.7 2.7 0 1 0 0-5.4 2.7 2.7 0 0 0 0 5.4z'
const floorPlan = 'M3.5 3.5h17v17h-17zM11 3.5V9M11 13v7.5M11 13H3.5M15 13h5.5'

const pictures: { rooms: RegExp; path: string }[] = [
  { rooms: /更衣|衣帽/, path: wardrobe },
  { rooms: /儲藏|倉庫|收納間/, path: shelves },
  { rooms: /全室|全屋/, path: floorPlan },
  { rooms: /小孩|兒童/, path: toyBlocks },
  { rooms: /長輩|孝親/, path: armchair },
  { rooms: /書房|工作室/, path: desk },
  { rooms: /陽台|露台/, path: balcony },
  { rooms: /餐廳|餐桌/, path: diningTable },
  { rooms: /浴|廁|衛/, path: tradeLook('浴室').path },
  { rooms: /廚/, path: tradeLook('廚房').path },
  { rooms: /臥|房間|小孩房|客房|孝親房/, path: bed },
  { rooms: /客廳|起居/, path: tradeLook('家具').path },
]

export function roomPicture(room: string): string {
  return pictures.find(({ rooms }) => rooms.test(room))?.path ?? emptyRoom
}
