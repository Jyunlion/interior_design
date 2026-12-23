import { describe, expect, it } from 'vitest'
import { roomsNamedIn } from './roomNames.ts'

const spaces = ['客廳', '主臥', '主臥浴室', '次臥', '廁所', '廚房'].map((name) => ({ name }))

describe('roomsNamedIn', () => {
  it.each([
    ['浴室地壁磁磚', ['主臥浴室', '廁所']],
    ['主臥浴室防水', ['主臥浴室', '廁所']],
    ['主臥木地板', ['主臥']],
    ['臥室木地板', ['主臥', '次臥']],
    ['廚房壁磚', ['廚房']],
    ['客餐廳天花板', ['客廳']],
    ['陽台地磚', []],
  ])('%s', (item, names) => {
    expect(roomsNamedIn(item, spaces)?.map((index) => spaces[index].name)).toEqual(names)
  })

  it('leaves items without a room word alone', () => {
    expect(roomsNamedIn('平釘天花板', spaces)).toBeNull()
  })
})
