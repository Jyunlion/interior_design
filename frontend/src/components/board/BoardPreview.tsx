import { type CSSProperties, type MouseEvent, type Ref } from 'react'
import { type BoardLayout, boxOf, pieceAt } from '../../lib/boardLayout.ts'

type Props = { ref: Ref<HTMLCanvasElement>; layout: BoardLayout; label: string; listId: string; selected: string; onSelect: (key: string) => void }

const percent = (part: number, whole: number) => `${(part / whole) * 100}%`

function BoardPreview({ ref, layout, label, listId, selected, onSelect }: Props) {
  const box = selected ? boxOf(layout, selected) : null
  const { width, height } = layout

  function pick({ currentTarget, clientX, clientY }: MouseEvent<HTMLCanvasElement>) {
    const seen = currentTarget.getBoundingClientRect()
    if (seen.width > 0 && seen.height > 0) {
      const touched = pieceAt(layout, (clientX - seen.left) / seen.width, (clientY - seen.top) / seen.height)
      onSelect(touched === selected ? '' : (touched ?? ''))
    }
  }

  return (
    <div className="board-preview" style={{ '--board-ratio': width / height } as CSSProperties}>
      <canvas ref={ref} width={width} height={height} role="img" aria-label={label} aria-describedby={listId} onClick={pick} />
      {box && <span className="board-preview__picked" style={{ left: percent(box.x, width), top: percent(box.y, height), width: percent(box.width, width), height: percent(box.height, height) }} />}
    </div>
  )
}

export default BoardPreview
