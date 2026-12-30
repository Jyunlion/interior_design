import { tradeLook } from './tradeIcons.ts'

const bed = 'M3 19v-6.5h18V19M3 16.5h18M5 12.5V6h14v6.5M7.5 12.5v-2.8h3.6v2.8M12.9 12.5v-2.8h3.6v2.8'
const emptyRoom = 'M3.5 3.5h17v17h-17zM3.5 3.5 8 8M20.5 3.5 16 8M3.5 20.5 8 16M20.5 20.5 16 16M8 8h8v8H8z'

const pictures: { rooms: RegExp; path: string }[] = [
  { rooms: /浴|廁|衛/, path: tradeLook('浴室').path },
  { rooms: /廚/, path: tradeLook('廚房').path },
  { rooms: /臥|房間|小孩房|客房|孝親房/, path: bed },
  { rooms: /客廳|起居/, path: tradeLook('家具').path },
]

export function roomPicture(room: string): string {
  return pictures.find(({ rooms }) => rooms.test(room))?.path ?? emptyRoom
}
