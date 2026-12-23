import { drawResized, fitWithin } from './photoResize.ts'

export const maxLogoEdge = 512
export const logoAccept = 'image/png,image/jpeg,image/webp'

export function isLogoType(file: Pick<File, 'type'>): boolean {
  return logoAccept.split(',').includes(file.type)
}

export async function shrinkLogo(file: File): Promise<File> {
  if (typeof createImageBitmap !== 'function') {
    return file
  }
  let bitmap: ImageBitmap | null = null
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
    if (Math.max(bitmap.width, bitmap.height) <= maxLogoEdge) {
      return file
    }
    const type = file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png'
    const blob = await drawResized(bitmap, fitWithin(bitmap.width, bitmap.height, maxLogoEdge), type)
    return blob ? new File([blob], 'logo', { type }) : file
  } catch {
    return file
  } finally {
    bitmap?.close()
  }
}
