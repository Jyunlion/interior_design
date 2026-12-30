import type { ReactNode } from 'react'
import { furnitureKind, type FurnitureKind, type FurnitureSize } from '../../lib/furnitureShape.ts'

const shapes: Record<FurnitureKind, ReactNode> = {
  sofa: <path d="M8 24V12a4 4 0 0 1 4-4h40a4 4 0 0 1 4 4v12M4 22a4 4 0 0 1 8 0v6h40v-6a4 4 0 0 1 8 0v14H4zM32 8v20M10 36v4M54 36v4" />,
  chair: <path d="M22 6h20v18H22zM18 24h28v6H18zM21 30v12M43 30v12" />,
  bed: <path d="M6 6h52v14H6zM12 20v-6h16v6M36 20v-6h16v6M6 20h52v16H6zM6 27h52M9 36v5M55 36v5" />,
  mattress: <path d="M6 16h52a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V19a3 3 0 0 1 3-3zM3 25h58" />,
  table: <path d="M4 12h56v5H4zM10 17v24M54 17v24" />,
  cabinet: <path d="M12 6h40v34H12zM32 6v34M12 23h40M28 14v3M36 14v3M28 30v3M36 30v3M16 40v3M48 40v3" />,
  curtain: <path d="M4 6h56M8 6c0 14 2 24-2 36h18c2-14-4-22-4-36M56 6c0 14-2 24 2 36H40c-2-14 4-22 4-36M14 6v36M50 6v36" />,
  pendant: <path d="M32 2v14M16 32a16 16 0 0 1 32 0zM27 32a5 5 0 0 0 10 0" />,
  standLamp: <path d="M22 18l5-13h10l5 13zM32 18v22M22 42h20" />,
  rug: <path d="M10 14h44l8 24H2zM15 19h34l5 14H10z" />,
  frame: <path d="M12 6h40v36H12zM17 11h30v26H17z" />,
  cushion: <path d="M14 10q18 5 36 0q-5 14 0 28q-18-5-36 0q5-14 0-28z" />,
  plant: <path d="M24 30h16l-3 13H27zM32 30V14M32 20c-12 0-14-8-14-14 10 0 14 6 14 14zM32 24c10 0 13-6 13-12-9 0-13 5-13 12z" />,
  box: <path d="M12 16l20-10 20 10v18L32 44 12 34zM12 16l20 10 20-10M32 26v18" />,
}

const labels = { width: '寬', depth: '深', height: '高' } as const

function FurniturePicture({ name, size }: { name: string; size: FurnitureSize }) {
  const sides = (Object.keys(labels) as (keyof typeof labels)[]).filter((side) => size[side])
  return (
    <span className="furniture-picture" aria-hidden="true" data-kind={furnitureKind(name)}>
      <svg viewBox="0 0 64 48" focusable="false">
        {shapes[furnitureKind(name)]}
      </svg>
      {sides.length > 0 && (
        <span className="furniture-picture__sizes">
          {sides.map((side) => (
            <span key={side}>
              {labels[side]} <b>{size[side]}</b>
            </span>
          ))}
        </span>
      )}
    </span>
  )
}

export default FurniturePicture
