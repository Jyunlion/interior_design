import { expect, it } from 'vitest'

const sources = import.meta.glob<string>(['../components/**/*.tsx', '../pages/**/*.tsx', '!../**/*.test.tsx'], { query: '?raw', import: 'default', eager: true })

const deletesOnTap = /on(?:Click|Select)[=:]\s*\{?\(\) => [^\n]*(?:\.delete[A-Z]\w*\(|Api\.(?:remove|delete)\()/

it('asks before deleting anything that is already saved', () => {
  expect(Object.keys(sources).length).toBeGreaterThan(100)
  expect(Object.entries(sources).flatMap(([path, source]) => source.split('\n').filter((line) => deletesOnTap.test(line)).map((line) => `${path}: ${line.trim()}`))).toEqual([])
})
