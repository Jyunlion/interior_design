import type { ReactNode } from 'react'
import type { CabinetForm } from '../api/types.ts'
import '../styles/spec-pictures.css'

function Picture({ children }: { children: ReactNode }) {
  return (
    <svg className="spec-picture" viewBox="0 0 64 56" aria-hidden="true">
      {children}
    </svg>
  )
}

const wall = 'M2 28H14M50 28H62'

const leaves: Record<string, ReactNode> = {
  '往內推，鉸鏈在左': <Leaf hinge={14} tip={50} up />,
  '往內推，鉸鏈在右': <Leaf hinge={50} tip={14} up />,
  '往外拉，鉸鏈在左': <Leaf hinge={14} tip={50} />,
  '往外拉，鉸鏈在右': <Leaf hinge={50} tip={14} />,
  往內推: (
    <>
      <Leaf hinge={14} tip={32} up />
      <Leaf hinge={50} tip={32} up />
    </>
  ),
  往外拉: (
    <>
      <Leaf hinge={14} tip={32} />
      <Leaf hinge={50} tip={32} />
    </>
  ),
  往左開: <Slide from={46} to={6} />,
  往右開: <Slide from={18} to={58} />,
  往兩邊開: (
    <>
      <Slide from={29} to={6} />
      <Slide from={35} to={58} />
    </>
  ),
  往左收: <path className="spec-picture__part" d="M14 28l4-9 4 9 4-9 4 9" />,
  往右收: <path className="spec-picture__part" d="M50 28l-4-9-4 9-4-9-4 9" />,
  往兩邊收: <path className="spec-picture__part" d="M14 28l4-9 4 9M50 28l-4-9-4 9" />,
}

function Leaf({ hinge, tip, up = false }: { hinge: number; tip: number; up?: boolean }) {
  const reach = Math.abs(tip - hinge)
  const end = up ? 28 - reach * 0.7 : 28 + reach * 0.7
  const sweep = tip > hinge === up ? 1 : 0
  return (
    <>
      <path className="spec-picture__part" d={`M${hinge} 28V${end}`} />
      <path className="spec-picture__path" d={`M${hinge} ${end}A${reach} ${reach * 0.7} 0 0 ${sweep} ${tip} 28`} />
    </>
  )
}

function Slide({ from, to }: { from: number; to: number }) {
  const back = to > from ? -5 : 5
  return (
    <>
      <path className="spec-picture__part" d={`M${from} 24H${from + (to > from ? 10 : -10)}`} />
      <path className="spec-picture__path" d={`M${from} 14H${to}`} />
      <path className="spec-picture__arrow" d={`M${to + back} 10L${to} 14L${to + back} 18`} />
    </>
  )
}

export function DoorSwingPicture({ opening, swing }: { opening: string; swing: string }) {
  const outward = swing.startsWith('往外拉')
  const you = outward && opening === '單開' ? (swing.endsWith('左') ? 40 : 24) : 32
  return (
    <Picture>
      <path className="spec-picture__wall" d={wall} />
      {leaves[swing]}
      <circle className="spec-picture__you" cx={you} cy={outward ? 47 : 45} r="7" />
      <text className="spec-picture__you-name" x={you} y={outward ? 50 : 48}>
        你
      </text>
    </Picture>
  )
}

const cabinetBoxes: Record<Exclude<CabinetForm, ''>, [top: number, height: number]> = { 高櫃: [6, 44], 半高櫃: [22, 28], 矮櫃: [34, 16], 吊櫃: [6, 16] }

export function CabinetFormPicture({ form }: { form: CabinetForm }) {
  if (!form) {
    return null
  }
  const [top, height] = cabinetBoxes[form]
  return (
    <Picture>
      <path className="spec-picture__path" d="M4 4H60" />
      <path className="spec-picture__wall" d="M4 52H60" />
      <rect className="spec-picture__box" x="18" y={top} width="28" height={height} />
      <path className="spec-picture__part" d={`M32 ${top}v${height}`} />
    </Picture>
  )
}

export function DrainPicture({ drain }: { drain: string }) {
  return (
    <Picture>
      <rect className="spec-picture__box" x="4" y="14" width="24" height="10" />
      {drain === '自然排水' ? (
        <>
          <path className="spec-picture__part" d="M28 22L58 34" />
          <path className="spec-picture__arrow" d="M52 28L58 34L50 36" />
        </>
      ) : (
        <>
          <rect className="spec-picture__box" x="31" y="18" width="10" height="10" />
          <path className="spec-picture__part" d="M28 22H31M36 18V8H58V34" />
          <path className="spec-picture__arrow" d="M53 29L58 34L62 29" />
        </>
      )}
    </Picture>
  )
}
