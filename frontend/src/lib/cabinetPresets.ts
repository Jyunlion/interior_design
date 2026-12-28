import type { CabinetForm, CabinetInput, CabinetKind } from '../api/types.ts'
import { holdsByName } from './cabinetHolds.ts'
import { blankCabinet } from './cabinets.ts'

type Preset = [name: string, kind: CabinetKind, form: CabinetForm, depthCm: number, heightCm: number | 'ceiling', interior: string, hardware?: string]

const soft = '緩衝鉸鏈'

const roomPresets: [RegExp, Preset[]][] = [
  [/浴|廁|洗手間/, [
    ['浴櫃', '系統櫃', '矮櫃', 50, 60, '瓶罐、清潔用品', '抽屜'],
    ['鏡櫃', '系統櫃', '吊櫃', 15, 70, '保養品、吹風機'],
  ]],
  [/陽台|陽臺|露台/, [['洗衣機上方吊櫃', '系統櫃', '吊櫃', 35, 60, '洗劑、衣架']]],
  [/廚/, [
    ['下櫃', '廚具', '矮櫃', 60, 85, '鍋具、調味料', '抽屜、拉籃'],
    ['上櫃', '廚具', '吊櫃', 35, 70, '碗盤、乾貨', soft],
    ['電器高櫃', '廚具', '高櫃', 60, 220, '電鍋、烤箱、微波爐'],
  ]],
  [/客廳/, [
    ['電視櫃', '系統櫃', '矮櫃', 40, 45, '影音設備、遊戲機', '抽屜'],
    ['展示收納櫃', '系統櫃', '高櫃', 35, 'ceiling', '書、擺飾', soft],
  ]],
  [/餐廳/, [['餐櫃', '系統櫃', '矮櫃', 45, 90, '杯盤、小家電', '抽屜']]],
  [/書房/, [
    ['書櫃', '系統櫃', '高櫃', 35, 'ceiling', '活動層板'],
    ['書桌', '系統櫃', '矮櫃', 60, 75, '文具抽屜', '抽屜'],
  ]],
  [/玄關/, [
    ['鞋櫃', '系統櫃', '高櫃', 40, 'ceiling', '鞋子、雨傘、鑰匙平台', soft],
    ['穿鞋椅', '系統櫃', '矮櫃', 40, 45, '常穿的鞋子'],
  ]],
  [/走道|走廊|儲藏|儲物/, [['收納高櫃', '系統櫃', '高櫃', 45, 'ceiling', '吸塵器、行李箱', soft]]],
  [/更衣/, [['開放衣櫃', '系統櫃', '高櫃', 60, 'ceiling', '吊桿、抽屜、層板', '抽屜']]],
  [/臥|房間|客房|小孩房|兒童房|孝親房|長輩房|和室/, [
    ['衣櫃', '系統櫃', '高櫃', 60, 'ceiling', '吊桿、抽屜、棉被層', `${soft}、抽屜`],
    ['床頭櫃', '系統櫃', '矮櫃', 40, 50, '手機、眼鏡', '抽屜'],
    ['化妝桌', '系統櫃', '矮櫃', 45, 75, '保養品', '抽屜'],
  ]],
]

export function cabinetPresetsFor(space: string): CabinetInput[] {
  const presets = roomPresets.find(([pattern]) => pattern.test(space))?.[1] ?? []
  return presets.map(([name, kind, form, depthCm, height, interior, hardware = '']) => ({
    ...blankCabinet(space),
    name,
    kind,
    form,
    depthCm,
    heightCm: height === 'ceiling' ? null : height,
    toCeiling: height === 'ceiling',
    interior,
    hardware,
    holds: holdsByName(name),
  }))
}
