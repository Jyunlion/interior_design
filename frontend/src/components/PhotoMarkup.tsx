import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { drawStroke, fitSize, isMeaningful, lineWidthFor, markupColors, type MarkupTool, type Stroke, toCanvasPoint } from '../lib/markup.ts'
import ErrorText from './ErrorText.tsx'
import { errorMessage } from '../api/request.ts'

type Props = {
  src: string
  onSave: (file: File, thenMeasure: boolean) => Promise<void>
  onMeasure?: () => void
  onClose: () => void
}

const tools: { value: MarkupTool; label: string }[] = [
  { value: 'circle', label: '圈' },
  { value: 'arrow', label: '箭頭' },
  { value: 'pen', label: '手寫' },
]

function toJpeg(canvas: HTMLCanvasElement): Promise<File> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(new File([blob], 'markup.jpg', { type: 'image/jpeg' })) : reject(new Error('無法產生標註照片'))),
      'image/jpeg',
      0.9,
    )
  })
}

function PhotoMarkup({ src, onSave, onMeasure, onClose }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const imageRef = useRef<HTMLImageElement | null>(null)
  const [ready, setReady] = useState(false)
  const [tool, setTool] = useState<MarkupTool>('circle')
  const [color, setColor] = useState(markupColors[0].value)
  const [strokes, setStrokes] = useState<Stroke[]>([])
  const [drawing, setDrawing] = useState<Stroke | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const image = new Image()
    image.onload = () => {
      const canvas = canvasRef.current
      if (!canvas) {
        return
      }
      const size = fitSize(image.naturalWidth, image.naturalHeight)
      canvas.width = size.width
      canvas.height = size.height
      imageRef.current = image
      setReady(true)
    }
    image.onerror = () => setError('照片載入失敗，請再試一次')
    image.src = src
  }, [src])

  useEffect(() => {
    const canvas = canvasRef.current
    const image = imageRef.current
    const context = canvas?.getContext('2d')
    if (!ready || !canvas || !image || !context) {
      return
    }
    context.shadowBlur = 0
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    const width = lineWidthFor(canvas.width, canvas.height)
    for (const stroke of drawing ? [...strokes, drawing] : strokes) {
      drawStroke(context, stroke, width)
    }
  }, [ready, strokes, drawing])

  function pointFrom(event: PointerEvent<HTMLCanvasElement>) {
    const canvas = event.currentTarget
    return toCanvasPoint(event.clientX, event.clientY, canvas.getBoundingClientRect(), canvas)
  }

  function handleDown(event: PointerEvent<HTMLCanvasElement>) {
    event.currentTarget.setPointerCapture(event.pointerId)
    setDrawing({ tool, color, points: [pointFrom(event)] })
  }

  function handleMove(event: PointerEvent<HTMLCanvasElement>) {
    if (!drawing) {
      return
    }
    const point = pointFrom(event)
    setDrawing({ ...drawing, points: drawing.tool === 'pen' ? [...drawing.points, point] : [drawing.points[0], point] })
  }

  function handleUp(event: PointerEvent<HTMLCanvasElement>) {
    if (!drawing) {
      return
    }
    const canvas = event.currentTarget
    if (isMeaningful(drawing, lineWidthFor(canvas.width, canvas.height) * 2)) {
      setStrokes([...strokes, drawing])
    }
    setDrawing(null)
  }

  async function handleSave(thenMeasure = false) {
    const canvas = canvasRef.current
    if (!canvas) {
      return
    }
    setBusy(true)
    setError('')
    try {
      await onSave(await toJpeg(canvas), thenMeasure)
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  return (
    <>
      <button type="button" className="sheet-backdrop" aria-label="關閉標註" onClick={onClose} />
      <div className="sheet markup" role="dialog" aria-modal="true" aria-label="標註照片">
        <div className="markup__tools">
          <div className="segmented" role="group" aria-label="標註工具">
            {tools.map((option) => (
              <button
                key={option.value}
                type="button"
                className={option.value === tool ? 'segmented__option segmented__option--active' : 'segmented__option'}
                aria-pressed={option.value === tool}
                onClick={() => setTool(option.value)}
              >
                {option.label}
              </button>
            ))}
            {onMeasure && (
              <button type="button" className="segmented__option" disabled={busy} onClick={() => (strokes.length > 0 ? void handleSave(true) : onMeasure())}>
                標尺寸
              </button>
            )}
          </div>
          <div className="markup__colors" role="group" aria-label="顏色">
            {markupColors.map((option) => (
              <button
                key={option.value}
                type="button"
                className="markup__color"
                style={{ background: option.value }}
                aria-label={option.label}
                aria-pressed={option.value === color}
                onClick={() => setColor(option.value)}
              />
            ))}
          </div>
        </div>
        <canvas
          ref={canvasRef}
          className="markup__canvas"
          aria-label="在照片上拖曳來標註"
          onPointerDown={handleDown}
          onPointerMove={handleMove}
          onPointerUp={handleUp}
          onPointerCancel={() => setDrawing(null)}
        />
        {!ready && !error && <p className="muted">照片載入中…</p>}
        <ErrorText message={error} />
        <div className="button-row button-row--split">
          <button type="button" className="button button--secondary" disabled={strokes.length === 0} onClick={() => setStrokes(strokes.slice(0, -1))}>
            復原
          </button>
          <button type="button" className="button button--quiet" onClick={onClose}>
            取消
          </button>
        </div>
        <button type="button" className="button button--primary button--block" disabled={!ready || strokes.length === 0 || busy} onClick={() => void handleSave()}>
          {busy ? '儲存中…' : '儲存標註'}
        </button>
        <p className="hint">儲存後會換成標註過的照片。{onMeasure && '尺寸另外存，不會畫進照片。'}</p>
      </div>
    </>
  )
}

export default PhotoMarkup
