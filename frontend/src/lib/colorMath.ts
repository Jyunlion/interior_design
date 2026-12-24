export type Rgb = [number, number, number]

export type Oklab = [number, number, number]

export function rgbOf(hex: string): Rgb {
  const value = Number.parseInt(hex.slice(1), 16)
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
}

export function hexOf(rgb: Rgb): string {
  return `#${rgb.map((channel) => Math.round(channel).toString(16).padStart(2, '0')).join('')}`
}

function linear(channel: number): number {
  const value = channel / 255
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
}

function luminance([red, green, blue]: Rgb): number {
  return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue)
}

const evenContrast = 0.179

export function textOn(hex: string): '#000' | '#fff' {
  return luminance(rgbOf(hex)) > evenContrast ? '#000' : '#fff'
}

export function oklabOf(rgb: Rgb): Oklab {
  const [red, green, blue] = rgb.map(linear)
  const long = Math.cbrt(0.4122214708 * red + 0.5363325363 * green + 0.0514459929 * blue)
  const medium = Math.cbrt(0.2119034982 * red + 0.6806995451 * green + 0.1073969566 * blue)
  const short = Math.cbrt(0.0883024619 * red + 0.2817188376 * green + 0.6299787005 * blue)
  return [
    0.2104542553 * long + 0.793617785 * medium - 0.0040720468 * short,
    1.9779984951 * long - 2.428592205 * medium + 0.4505937099 * short,
    0.0259040371 * long + 0.7827717662 * medium - 0.808675766 * short,
  ]
}

export function distance(a: Oklab, b: Oklab): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
}

export function contrast(one: string, other: string): number {
  const [low, high] = [luminance(rgbOf(one)), luminance(rgbOf(other))].toSorted((a, b) => a - b)
  return (high + 0.05) / (low + 0.05)
}

export type Oklch = { light: number; chroma: number; hue: number }

export function oklchOf(hex: string): Oklch {
  const [light, a, b] = oklabOf(rgbOf(hex))
  return { light, chroma: Math.hypot(a, b), hue: Math.atan2(b, a) }
}

function linearRgbOf({ light, chroma, hue }: Oklch): Rgb {
  const [a, b] = [chroma * Math.cos(hue), chroma * Math.sin(hue)]
  const long = (light + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const medium = (light - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const short = (light - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [
    4.0767416621 * long - 3.3077115913 * medium + 0.2309699292 * short,
    -1.2684380046 * long + 2.6097574011 * medium - 0.3413193965 * short,
    -0.0041960863 * long - 0.7034186147 * medium + 1.707614701 * short,
  ]
}

function channelOf(value: number): number {
  const bounded = Math.min(1, Math.max(0, value))
  return 255 * (bounded <= 0.0031308 ? bounded * 12.92 : 1.055 * bounded ** (1 / 2.4) - 0.055)
}

const gamutSlack = 0.0005
const chromaSteps = 40

export function hexFromOklch(color: Oklch): string {
  const fits = (chroma: number) => linearRgbOf({ ...color, chroma }).every((value) => value >= -gamutSlack && value <= 1 + gamutSlack)
  const step = Array.from({ length: chromaSteps }, (_, index) => 1 - index / chromaSteps).find((share) => fits(color.chroma * share)) ?? 0
  const [red, green, blue] = linearRgbOf({ ...color, chroma: color.chroma * step })
  return hexOf([channelOf(red), channelOf(green), channelOf(blue)])
}
