export const shrinkAboveBytes = 1_500_000
export const maxPhotoEdge = 2400
const jpegQuality = 0.85

export function fitWithin(width: number, height: number, maxEdge = maxPhotoEdge): { width: number; height: number } {
  const longest = Math.max(width, height)
  if (longest <= maxEdge) {
    return { width, height }
  }
  const scale = maxEdge / longest
  return { width: Math.round(width * scale), height: Math.round(height * scale) }
}

export function shouldShrink(file: Pick<File, 'type' | 'size'>): boolean {
  return /^image\/(jpeg|png|webp|heic|heif)$/.test(file.type) && file.size > shrinkAboveBytes
}

function jpegName(name: string): string {
  return name.replace(/\.[^.]+$/, '') + '.jpg'
}

export async function shrinkPhoto(file: File): Promise<File> {
  if (!shouldShrink(file) || typeof createImageBitmap !== 'function') {
    return file
  }
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
    const size = fitWithin(bitmap.width, bitmap.height)
    const canvas = document.createElement('canvas')
    canvas.width = size.width
    canvas.height = size.height
    const context = canvas.getContext('2d')
    if (!context) {
      return file
    }
    context.drawImage(bitmap, 0, 0, size.width, size.height)
    bitmap.close()
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', jpegQuality))
    if (!blob || blob.size >= file.size) {
      return file
    }
    return new File([blob], jpegName(file.name), { type: 'image/jpeg', lastModified: file.lastModified })
  } catch {
    return file
  }
}
