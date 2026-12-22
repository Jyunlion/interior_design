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

export function isResizableType(file: Pick<File, 'type'>): boolean {
  return /^image\/(jpeg|png|webp|heic|heif)$/.test(file.type)
}

function jpegName(name: string): string {
  return name.replace(/\.[^.]+$/, '') + '.jpg'
}

export async function drawResized(bitmap: ImageBitmap, size: { width: number; height: number }, type: string): Promise<Blob | null> {
  const canvas = document.createElement('canvas')
  canvas.width = size.width
  canvas.height = size.height
  const context = canvas.getContext('2d')
  if (!context) {
    return null
  }
  context.drawImage(bitmap, 0, 0, size.width, size.height)
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, jpegQuality))
}

export async function shrinkPhoto(file: File): Promise<File> {
  if (!isResizableType(file) || typeof createImageBitmap !== 'function') {
    return file
  }
  let bitmap: ImageBitmap | null = null
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
    const tooManyPixels = Math.max(bitmap.width, bitmap.height) > maxPhotoEdge
    if (!tooManyPixels && file.size <= shrinkAboveBytes) {
      return file
    }
    const blob = await drawResized(bitmap, fitWithin(bitmap.width, bitmap.height), 'image/jpeg')
    if (!blob || (!tooManyPixels && blob.size >= file.size)) {
      return file
    }
    return new File([blob], jpegName(file.name), { type: 'image/jpeg', lastModified: file.lastModified })
  } catch {
    return file
  } finally {
    bitmap?.close()
  }
}
