import { expect, it } from 'vitest'
import { roomOfSpace } from './roomOfSpace.ts'

it.each([
  ['客廳', 'living'],
  ['客餐廳', 'living'],
  ['餐廚', 'kitchen'],
  ['主臥', 'master'],
  ['主臥浴室', 'bath'],
  ['次臥', 'second'],
  ['長輩房', 'second'],
  ['小孩房', 'kids'],
  ['2F 客廁', 'bath'],
  ['整體風格', ''],
])('reads %s as %s', (space, room) => {
  expect(roomOfSpace(space)).toBe(room)
})
