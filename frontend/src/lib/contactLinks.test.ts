import { expect, it } from 'vitest'
import { mapHref, telHref } from './contactLinks.ts'

it('keeps only digits and the plus sign in a phone link', () => {
  expect(telHref('0912-345 678')).toBe('tel:0912345678')
  expect(telHref('+886 2-2345 6789')).toBe('tel:+886223456789')
})

it('searches the whole address on the map', () => {
  expect(mapHref('台北市大安區 1 號')).toBe('https://www.google.com/maps/search/?api=1&query=%E5%8F%B0%E5%8C%97%E5%B8%82%E5%A4%A7%E5%AE%89%E5%8D%80%201%20%E8%99%9F')
})
