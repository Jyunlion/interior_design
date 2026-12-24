import { type BoardContent, type BoardFormat, type BoardLayout, type BoardStyle, coverCrop, type Mark, layOutBoard } from './boardLayout.ts'
import type { MeasureText } from './boardText.ts'

export type Picture = HTMLImageElement

const fonts = "'PingFang TC', 'Noto Sans TC', 'Microsoft JhengHei', system-ui, -apple-system, sans-serif"
const waitingForPhoto = '#d3dad6'
const jpegQuality = 0.92

const fontOf = (size: number, bold: boolean) => `${bold ? 700 : 400} ${size}px ${fonts}`

export function loadPicture(url: string): Promise<Picture> {
  return new Promise((resolve, reject) => {
    const picture = new Image()
    picture.onload = () => resolve(picture)
    picture.onerror = () => reject(new Error(`picture did not load: ${url}`))
    picture.src = url
  })
}

export function measureWith(pen: CanvasRenderingContext2D): MeasureText {
  return (text, size, bold) => {
    pen.font = fontOf(size, bold)
    return pen.measureText(text).width
  }
}

let ruler: MeasureText | null = null

function measureOnce(text: string, size: number, bold: boolean): number {
  const pen = ruler ? null : document.createElement('canvas').getContext('2d')
  ruler ??= pen ? measureWith(pen) : (words, letter) => [...words].length * letter
  return ruler(text, size, bold)
}

export const boardLayoutFor = (format: BoardFormat, style: BoardStyle, content: BoardContent): BoardLayout => layOutBoard(format, style, content, measureOnce)

function drawPhoto(pen: CanvasRenderingContext2D, { box, lifted }: Extract<Mark, { kind: 'photo' }>, picture: Picture | undefined) {
  pen.save()
  if (lifted) {
    pen.shadowColor = 'rgb(20 30 30 / 30%)'
    pen.shadowBlur = 34
    pen.shadowOffsetY = 12
  }
  pen.fillStyle = waitingForPhoto
  pen.fillRect(box.x, box.y, box.width, box.height)
  pen.restore()
  if (picture) {
    const { sx, sy, sw, sh } = coverCrop({ width: picture.naturalWidth, height: picture.naturalHeight }, box)
    pen.drawImage(picture, sx, sy, sw, sh, box.x, box.y, box.width, box.height)
  }
}

function drawText(pen: CanvasRenderingContext2D, { x, y, lines, size, bold, color, align }: Extract<Mark, { kind: 'text' }>) {
  pen.font = fontOf(size, bold)
  pen.fillStyle = color
  pen.textAlign = align
  pen.textBaseline = 'alphabetic'
  lines.forEach((line, index) => pen.fillText(line, x, y + size * (1.32 * index + 1.06)))
}

function wholePixels(mark: Mark): Mark {
  if (mark.kind === 'text') {
    return mark
  }
  const { x, y, width, height } = mark.box
  const left = Math.round(x)
  const top = Math.round(y)
  return { ...mark, box: { x: left, y: top, width: Math.max(1, Math.round(x + width) - left), height: Math.max(1, Math.round(y + height) - top) } }
}

export function drawBoard(pen: CanvasRenderingContext2D, { width, height, ground, marks }: BoardLayout, pictures: ReadonlyMap<string, Picture>, logo: Picture | null) {
  if (pen.canvas.width !== width || pen.canvas.height !== height) {
    pen.canvas.width = width
    pen.canvas.height = height
  }
  pen.imageSmoothingQuality = 'high'
  pen.fillStyle = ground
  pen.fillRect(0, 0, width, height)
  for (const mark of marks.map(wholePixels)) {
    if (mark.kind === 'photo') {
      drawPhoto(pen, mark, pictures.get(mark.key))
    } else if (mark.kind === 'text') {
      drawText(pen, mark)
    } else if (mark.kind === 'logo') {
      if (logo) {
        pen.drawImage(logo, mark.box.x, mark.box.y, mark.box.width, mark.box.height)
      }
    } else {
      pen.fillStyle = mark.hex
      pen.fillRect(mark.box.x, mark.box.y, mark.box.width, mark.box.height)
    }
  }
}

export function boardImage(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((image) => (image ? resolve(image) : reject(new Error('canvas has no image'))), 'image/jpeg', jpegQuality)
  })
}

export function letGo(canvas: HTMLCanvasElement) {
  canvas.width = 0
  canvas.height = 0
}

export function canShareImages(): boolean {
  const sample = new File([''], 'board.jpg', { type: 'image/jpeg' })
  return typeof navigator.share === 'function' && Boolean(navigator.canShare?.({ files: [sample] }))
}

export type Shared = 'shared' | 'cancelled' | 'tap-again' | 'failed'

export async function shareImage(image: Blob, name: string): Promise<Shared> {
  try {
    await navigator.share({ files: [new File([image], name, { type: 'image/jpeg' })] })
    return 'shared'
  } catch (failure) {
    const reason = failure instanceof DOMException ? failure.name : ''
    return reason === 'AbortError' ? 'cancelled' : reason === 'NotAllowedError' ? 'tap-again' : 'failed'
  }
}

const keepAddressMs = 60_000

export function saveImage(image: Blob, name: string) {
  const address = URL.createObjectURL(image)
  const link = document.createElement('a')
  link.href = address
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(address), keepAddressMs)
}
