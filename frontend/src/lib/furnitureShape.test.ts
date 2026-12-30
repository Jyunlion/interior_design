import { describe, expect, it } from 'vitest'
import { colorInText } from './colorNames.ts'
import { furnitureKind, furnitureSize } from './furnitureShape.ts'
import { rowOutline, sharedScale } from './roomOutline.ts'

describe('furniture pictures', () => {
  it('draws the usual pieces as what they are and anything else as a box', () => {
    const drawn = Object.fromEntries(['三人沙發', '床頭櫃', '床頭燈', '床墊', '床架', '餐椅', '穿鞋椅', '餐桌', '茶几', '窗簾', '吊燈', '地毯', '全身鏡', '盆栽', '抱枕', '展示品'].map((name) => [name, furnitureKind(name)]))
    expect(drawn).toEqual({ 三人沙發: 'sofa', 床頭櫃: 'cabinet', 床頭燈: 'standLamp', 床墊: 'mattress', 床架: 'bed', 餐椅: 'chair', 穿鞋椅: 'chair', 餐桌: 'table', 茶几: 'table', 窗簾: 'curtain', 吊燈: 'pendant', 地毯: 'rug', 全身鏡: 'frame', 盆栽: 'plant', 抱枕: 'cushion', 展示品: 'box' })
  })

  it('reads width, depth and height, and draws none from a lone or unlabelled number', () => {
    expect(furnitureSize({ size: '寬 220 cm 深 90 cm 高 82.5 cm', spec: '' })).toEqual({ width: '220', depth: '90', height: '82.5' })
    expect(furnitureSize({ spec: '灰布 W2200 × D900 × H800 mm' })).toEqual({ width: '220', depth: '90', height: '80' })
    expect(furnitureSize({ spec: '高 45 公分' })).toEqual({})
    expect(furnitureSize({ spec: 'LED 220V 三人座 260' })).toEqual({})
  })
})

describe('colors read from a material name', () => {
  it('takes the most exact color it names, and nothing when it names none', () => {
    expect(colorInText('胡桃木地板')).toBe('#6b4a32')
    expect(colorInText('得利 霧灰乳膠漆')).toBe('#b4b8b8')
    expect(colorInText('白磚')).toBe('#f6f4ef')
    expect(colorInText('木作封板')).toBeNull()
    expect(colorInText('得利 A123')).toBeNull()
  })
})

describe('room outlines in rows', () => {
  it('draws every room at the scale that fits the largest', () => {
    const scale = sharedScale([{ lengthCm: 500, widthCm: 400 }, { lengthCm: 250, widthCm: 100 }], rowOutline)
    expect(500 * scale).toBeLessThanOrEqual(rowOutline.width)
    expect(400 * scale).toBeLessThanOrEqual(rowOutline.height)
  })
})
