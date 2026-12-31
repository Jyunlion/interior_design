import { useEffect, useRef, useState } from 'react'
import { fitWithin } from '../../lib/photoResize.ts'

const previewEdge = 720

function ChosenPicture({ file }: { file: File }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [unreadable, setUnreadable] = useState(false)

  useEffect(() => {
    let closed = false
    async function draw() {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
      if (!closed && canvas.current) {
        const { width, height } = fitWithin(bitmap.width, bitmap.height, previewEdge)
        canvas.current.width = width
        canvas.current.height = height
        canvas.current.getContext('2d')?.drawImage(bitmap, 0, 0, width, height)
      }
      bitmap.close()
    }
    draw().catch(() => {
      if (!closed) {
        setUnreadable(true)
      }
    })
    return () => {
      closed = true
    }
  }, [file])

  return unreadable ? <p className="hint">已附上圖片，這支手機無法預覽</p> : <canvas ref={canvas} role="img" aria-label="要附的圖" />
}

export default ChosenPicture
