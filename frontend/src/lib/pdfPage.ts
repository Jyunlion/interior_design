import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'

export type PdfFile = PDFDocumentProxy

const longestEdge = 3400
const previewEdge = 320
const jpegQuality = 0.86

GlobalWorkerOptions.workerSrc = workerUrl

export async function openPdf(url: string): Promise<PdfFile> {
  const response = await fetch(url, { credentials: 'same-origin' })
  if (!response.ok) {
    throw new Error(`pdf ${response.status}`)
  }
  const data = new Uint8Array(await response.arrayBuffer())
  return getDocument({ data, useWasm: false, useSystemFonts: true }).promise
}

async function drawn(file: PdfFile, pageNumber: number, edge: number, quality: number): Promise<Blob> {
  const page = await file.getPage(pageNumber)
  const { width, height } = page.getViewport({ scale: 1 })
  const viewport = page.getViewport({ scale: edge / Math.max(width, height) })
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(viewport.width)
  canvas.height = Math.round(viewport.height)
  await page.render({ canvas, viewport, background: '#fff' }).promise
  const image = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, 'image/jpeg', quality)
  })
  canvas.width = 0
  page.cleanup()
  if (!image) {
    throw new Error('canvas has no image')
  }
  return image
}

export const pageImage = (file: PdfFile, pageNumber: number) => drawn(file, pageNumber, longestEdge, jpegQuality)

export const pagePreview = (file: PdfFile, pageNumber: number) => drawn(file, pageNumber, previewEdge, 0.7)
