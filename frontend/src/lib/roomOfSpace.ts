const roomWords: [string, RegExp][] = [
  ['bath', /浴|衛|廁/],
  ['kids', /孩|兒童/],
  ['master', /主臥/],
  ['second', /臥|客房|長輩房|孝親/],
  ['living', /客廳|客餐廳|起居/],
  ['kitchen', /廚/],
  ['dining', /餐/],
  ['study', /書房|工作室/],
  ['entry', /玄關/],
  ['balcony', /陽台/],
]

export function roomOfSpace(space: string): string {
  return roomWords.find(([, words]) => words.test(space))?.[0] ?? ''
}
