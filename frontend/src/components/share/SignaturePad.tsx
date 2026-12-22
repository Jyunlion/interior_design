import ErrorText from '../ErrorText.tsx'
import { useEffect, useRef, type PointerEvent } from 'react'

type SignaturePadProps = {
  onChange: (dataUrl: string) => void
  error?: string
  errorId?: string
  control?: Record<string, unknown>
}

const strokeWidth = 2.5

function SignaturePad({ onChange, error = '', errorId, control }: SignaturePadProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const drawing = useRef(false)

  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return
    const scale = window.devicePixelRatio || 1
    canvas.width = canvas.clientWidth * scale
    canvas.height = canvas.clientHeight * scale
    context.scale(scale, scale)
    context.lineWidth = strokeWidth
    context.lineCap = 'round'
    context.lineJoin = 'round'
    context.strokeStyle = '#1c2b2d'
  }, [])

  function point(event: PointerEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    return { x: event.clientX - rect.left, y: event.clientY - rect.top }
  }

  function start(event: PointerEvent<HTMLCanvasElement>) {
    const context = event.currentTarget.getContext('2d')
    if (!context) return
    event.currentTarget.setPointerCapture?.(event.pointerId)
    drawing.current = true
    const { x, y } = point(event)
    context.beginPath()
    context.moveTo(x, y)
    context.lineTo(x, y)
    context.stroke()
  }

  function move(event: PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current) return
    const context = event.currentTarget.getContext('2d')
    if (!context) return
    const { x, y } = point(event)
    context.lineTo(x, y)
    context.stroke()
  }

  function end(event: PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current) return
    drawing.current = false
    onChange(event.currentTarget.toDataURL('image/png'))
  }

  function clear() {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (canvas && context) {
      context.save()
      context.setTransform(1, 0, 0, 1, 0, 0)
      context.clearRect(0, 0, canvas.width, canvas.height)
      context.restore()
    }
    onChange('')
  }

  return (
    <div className="signature-pad" tabIndex={-1} {...control}>
      <div className="row">
        <span>請在框內簽名</span>
        <button type="button" className="button button--quiet button--small" onClick={clear}>
          清除重簽
        </button>
      </div>
      <canvas
        ref={canvasRef}
        className="signature-pad__canvas"
        aria-label="簽名區"
        role="img"
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={end}
        onPointerLeave={end}
        onPointerCancel={end}
      />
      <ErrorText message={error} id={errorId} />
    </div>
  )
}

export default SignaturePad
