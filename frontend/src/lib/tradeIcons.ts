import { tradeKey } from './tradeKey.ts'

export const tradeTones = {
  plain: { tint: '#e8ecea', ink: '#46534e' },
  slate: { tint: '#e1e8ef', ink: '#35506b' },
  stone: { tint: '#e5e0da', ink: '#4f443a' },
  blue: { tint: '#d8e9f8', ink: '#17568a' },
  clay: { tint: '#f2dfd5', ink: '#7c3f22' },
  wood: { tint: '#ebdfcd', ink: '#674719' },
  violet: { tint: '#e9e0f5', ink: '#5a3790' },
  indigo: { tint: '#dfe3f6', ink: '#36428f' },
  aqua: { tint: '#d5eef3', ink: '#11606f' },
  rose: { tint: '#f7dfe9', ink: '#8b2c57' },
}

type TradeTone = keyof typeof tradeTones

type Drawing = { tone: TradeTone; path: string }

export type TradeLook = { shape: TradeShape; tint: string; ink: string; path: string }

const looks = {
  protection: { tone: 'slate', path: 'M12 3.5l7.5 2.8v5.4c0 4.2-3 7.2-7.5 8.8-4.5-1.6-7.5-4.6-7.5-8.8V6.3zM8.8 11.8l2.3 2.3 4.2-4.4' },
  demolition: { tone: 'stone', path: 'M12.2 4.2l7.6 7.6-3.2 3.2L9 7.4zM12.6 11.2L4 19.8' },
  utilities: { tone: 'blue', path: 'M12 3.2c3.6 4.2 6.3 7.3 6.3 11a6.3 6.3 0 0 1-12.6 0c0-3.7 2.7-6.8 6.3-11zM12.9 9.6l-2.6 3.8h3.4l-2.6 3.8' },
  masonry: { tone: 'clay', path: 'M3.5 5.5h17v13h-17zM3.5 9.8h17M3.5 14.2h17M9.2 5.5v4.3M14.8 9.8v4.4M9.2 14.2v4.3' },
  tile: { tone: 'slate', path: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z' },
  waterproof: { tone: 'aqua', path: 'M3.5 12.5a8.5 8.5 0 0 1 17 0zM12 4V2.8M12 12.5v5.3a2 2 0 0 0 4 0' },
  window: { tone: 'aqua', path: 'M4 3.8h16v16.4H4zM12 3.8v16.4M4 12h16' },
  aircon: { tone: 'blue', path: 'M3 5.2h18v7.6H3zM6.5 9.8h11M7.5 16v3.2M12 16v4.4M16.5 16v3.2' },
  carpentry: { tone: 'wood', path: 'M3.2 13.6v-3L14 6.8v9.4l-2.2-1.7-2 1.6-2.2-1.9-1.9 1.3-1.4-1.9zM14 6.8h6.5v9.4H14zM16.6 10h1.5v3h-1.5z' },
  paint: { tone: 'violet', path: 'M4 4h13.5v5H4zM17.5 6.5h2.7v5.3H12v2.7M10.4 14.5h3.2v6h-3.2z' },
  cabinet: { tone: 'indigo', path: 'M4 3.5h16v15.8H4zM12 3.5v15.8M9.4 10.2v2.6M14.6 10.2v2.6M6.5 19.3v1.5M17.5 19.3v1.5' },
  floor: { tone: 'wood', path: 'M7 4h13.5L17 20H3.5zM12 4L8.6 20M16.4 4l-3.5 16M5.5 11h5M10 15h4.6M15.1 9h4.3' },
  light: { tone: 'indigo', path: 'M12 2.8v5M12 7.8a7 7 0 0 1 7 7H5a7 7 0 0 1 7-7zM9.8 14.8a2.2 2.2 0 0 0 4.4 0M12 19.4v1.8M7 18.4l-1 1.5M17 18.4l1 1.5' },
  kitchen: { tone: 'clay', path: 'M5 9.5h14v7.8a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2zM3.5 9.5h17M7 6.5h10M12 6.5V4.2M2.8 13H5M19 13h2.2' },
  bath: { tone: 'aqua', path: 'M3 12h18v1.8a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5zM5.5 12V6.2a2.4 2.4 0 0 1 4.6-1M8.4 7l3-2.2M7.5 18.8l-1 1.7M16.5 18.8l1 1.7' },
  curtain: { tone: 'rose', path: 'M3 4h18M5 4c0 6.5-.4 11-1.5 16h6C10.5 14.5 11 10 11 4M19 4c0 6.5.4 11 1.5 16h-6C13.5 14.5 13 10 13 4' },
  wallpaper: { tone: 'rose', path: 'M4 4h11.5v13.5H4zM15.5 6.5H20V20H8.5v-2.5M7.8 4v13.5M11.7 4v13.5' },
  cleaning: { tone: 'violet', path: 'M17.5 3.5l-6 8M8.2 9.8l5.6 4.2M8.2 9.8c-1.5 2.5-3 3.9-5 4.9l7.3 5.5c1.7-1.5 2.7-3.6 3.3-6.2M7 17.5l1.7-2.2' },
  signal: { tone: 'indigo', path: 'M3 9.5a13 13 0 0 1 18 0M6 13a8.7 8.7 0 0 1 12 0M9 16.3a4.3 4.3 0 0 1 6 0M12 19.6v.1' },
  furniture: { tone: 'rose', path: 'M5.5 11V7.5a2.5 2.5 0 0 1 2.5-2.5h8a2.5 2.5 0 0 1 2.5 2.5V11M3 11.5a1.7 1.7 0 0 1 3.4 0v2.7h11.2v-2.7a1.7 1.7 0 0 1 3.4 0V18H3zM6 18v2M18 18v2' },
  appliance: { tone: 'slate', path: 'M5 3.5h14v17H5zM5 8h14M12 17.5a3.3 3.3 0 1 0 0-6.6 3.3 3.3 0 0 0 0 6.6zM8 5.8h.1' },
  door: { tone: 'wood', path: 'M6 20.5V3.5h12v17M3.5 20.5h17M14.8 12v.8' },
  metal: { tone: 'stone', path: 'M5 4h14v3.5h-5v9h5V20H5v-3.5h5v-9H5z' },
  hauling: { tone: 'stone', path: 'M4.8 17H2.5V6.2h11.3V17H9.2M15.3 17h-1.5V9.8h4l3.7 3.9V17h-1.8M7 19.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4zM17.5 19.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4z' },
  other: { tone: 'plain', path: 'M19.7 7.2a4.8 4.8 0 0 1-6.5 5.6L7 19a2.1 2.1 0 0 1-3-3l6.2-6.2a4.8 4.8 0 0 1 5.6-6.5L13 6.1l.6 3.3 3.3.6z' },
} satisfies Record<string, Drawing>

export type TradeShape = keyof typeof looks

const shapeByKey = new Map<string, TradeShape>(
  Object.entries({
    protection: ['保護'],
    demolition: ['拆除'],
    utilities: ['水電', '電', '水', '電氣', '給排水'],
    masonry: ['泥作'],
    tile: ['磁磚', '貼磚', '石材', '大理石'],
    waterproof: ['防水'],
    window: ['鋁窗', '玻璃', '窗戶', '門窗', '氣密窗'],
    aircon: ['冷氣', '空調'],
    carpentry: ['木作'],
    paint: ['油漆', '塗裝'],
    cabinet: ['系統櫃', '系統', '櫃體'],
    floor: ['地板', '木地板'],
    light: ['燈具', '燈飾', '照明'],
    kitchen: ['廚具', '廚房'],
    bath: ['衛浴', '浴室', '衛浴設備'],
    curtain: ['窗簾'],
    wallpaper: ['壁紙', '壁布'],
    cleaning: ['清潔', '細清', '粗清'],
    signal: ['弱電', '網路', '監視器'],
    furniture: ['軟裝', '家具', '傢俱'],
    appliance: ['家電'],
    door: ['門', '木門', '房門', '大門', '防火門'],
    metal: ['鐵', '鐵件', '五金', '金屬'],
    hauling: ['清運', '搬運', '搬家', '垃圾清運'],
  } satisfies Partial<Record<TradeShape, string[]>>).flatMap(([shape, keys]) => keys.map((key) => [key, shape as TradeShape])),
)

export function tradeShape(trade: string): TradeShape {
  const named = [trade, ...trade.split(/[/／、・,，＋+&]/)].map((name) => shapeByKey.get(tradeKey(name)))
  return named.find((shape) => shape !== undefined) ?? 'other'
}

export function tradeLook(trade: string): TradeLook {
  const shape = tradeShape(trade)
  const { tone, path } = looks[shape]
  return { shape, path, ...tradeTones[tone] }
}
