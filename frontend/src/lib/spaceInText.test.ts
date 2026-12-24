import { expect, it } from 'vitest'
import { spaceInText } from './spaceInText.ts'

const spaces = ['玄關', '客廳', '主臥', '主臥浴室', '客浴', '廚房', '全室']

it('finds the space a sentence talks about and leaves doubt to her', () => {
  expect(spaceInText('玄關要放得下穿鞋椅，看得到客廳', spaces)).toBe('玄關')
  expect(spaceInText('主臥浴室要乾濕分離', spaces)).toBe('主臥浴室')
  expect(spaceInText('廚具要有洗碗機', spaces)).toBe('廚房')
  expect(spaceInText('浴室裝扶手', spaces)).toBeNull()
  expect(spaceInText('要放得下掃地機器人', spaces)).toBeNull()
})
