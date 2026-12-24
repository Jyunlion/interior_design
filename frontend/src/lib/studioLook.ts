import { contrast, hexFromOklch, type Oklch, oklchOf } from './colorMath.ts'

export type StudioLook = { primary: string; strong: string; soft: string; cover: string; onCover: string }

export const readable = 4.5
export const lightBackgrounds = ['#ffffff', '#f1f3f1', '#fff3c4', '#fdecea', '#e3f4ea']

const ink = '#1c2b2d'
const white = '#ffffff'
const step = 0.005
const softLight = 0.945
const softChroma = 0.02

export function studioHex(typed: string): string | null {
  const digits = typed.trim().normalize('NFKC').replace(/^#/, '').toLowerCase()
  if (/^[0-9a-f]{3}$/.test(digits)) {
    return `#${[...digits].map((digit) => digit + digit).join('')}`
  }
  return /^[0-9a-f]{6}$/.test(digits) ? `#${digits}` : null
}

function shiftedUntil(hex: string, by: number, enough: (shade: string) => boolean): string {
  const color = oklchOf(hex)
  let shade = hex
  for (let light = color.light + by; !enough(shade) && light >= 0 && light <= 1; light += by) {
    shade = hexFromOklch({ ...color, light })
  }
  return shade
}

function moved(color: Oklch, change: Partial<Oklch>): string {
  return hexFromOklch({ ...color, ...change })
}

function coverOf(hex: string): Pick<StudioLook, 'cover' | 'onCover'> {
  const [onCover, away] = contrast(hex, white) >= contrast(hex, ink) ? [white, -step] : [ink, step]
  return { cover: shiftedUntil(hex, away, (shade) => contrast(shade, onCover) >= readable), onCover }
}

export function studioLook(hex: string): StudioLook {
  const chosen = oklchOf(hex)
  const soft = moved(chosen, { light: softLight, chroma: Math.min(softChroma, chosen.chroma) })
  const primary = shiftedUntil(hex, -step, (shade) => [...lightBackgrounds, soft].every((background) => contrast(shade, background) >= readable))
  const base = oklchOf(primary)
  const strong = moved(base, { light: Math.max(0.12, base.light - 0.08) })
  return { primary, strong, soft, ...coverOf(hex) }
}

export type LookVars = Record<'--primary' | '--primary-strong' | '--primary-soft' | '--cover' | '--on-cover', string>

export function lookVars(hex: string): LookVars {
  const { primary, strong, soft, cover, onCover } = studioLook(hex)
  return { '--primary': primary, '--primary-strong': strong, '--primary-soft': soft, '--cover': cover, '--on-cover': onCover }
}
