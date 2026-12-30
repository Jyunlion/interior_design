import type { ReactNode } from 'react'
import type { CabinetInput, DoorInput } from '../../api/types.ts'
import { doorSizeMissing, isRequestedDoor, swingsOf } from '../../lib/doors.ts'
import { isRequested } from '../../lib/cabinets.ts'
import { fitInside } from '../../lib/specScale.ts'
import { DoorSwingPicture } from '../SpecPictures.tsx'
import '../../styles/item-pictures.css'

type Shape = 'size' | 'swing' | 'cabinet'

function Undecided({ of, children }: { of: Shape; children?: ReactNode }) {
  return (
    <svg className="spec-picture spec-picture--undecided" data-undecided={of} viewBox="0 0 64 56" aria-hidden="true">
      {children ?? <rect className="spec-picture__path" x="18" y="6" width="28" height="44" />}
      <text className="spec-picture__unknown" x="32" y="34">
        ？
      </text>
    </svg>
  )
}

const floor = 52
const doorFrame = { width: 56, height: 46 }

type Panel = { left: number; top: number; width: number; height: number }

function Handle({ x, y }: { x: number; y: number }) {
  return <path className="spec-picture__part" d={`M${x} ${y - 3}v6`} />
}

function DoorMarks({ door: { kind, opening, swing }, panel: { left, top, width, height } }: { door: DoorInput; panel: Panel }) {
  const middle = left + width / 2
  const right = left + width
  const grip = top + height * 0.55
  return (
    <>
      {opening === '單開' && swing.endsWith('左') && <Handle x={right - 4} y={grip} />}
      {opening === '單開' && swing.endsWith('右') && <Handle x={left + 4} y={grip} />}
      {opening === '雙開' && (
        <>
          <path className="spec-picture__line" d={`M${middle} ${top}V${floor}`} />
          <Handle x={middle - 4} y={grip} />
          <Handle x={middle + 4} y={grip} />
        </>
      )}
      {opening === '推拉' && <path className="spec-picture__part" d={`M${Math.max(2, left - 6)} ${top - 3}H${Math.min(62, right + 6)}`} />}
      {kind === '穀倉門' && <path className="spec-picture__part" d={`M${left + width * 0.25} ${top - 3}v7M${right - width * 0.25} ${top - 3}v7`} />}
      {opening === '摺疊' && <path className="spec-picture__line" d={[1, 2, 3].map((fold) => `M${left + (width * fold) / 4} ${top}V${floor}`).join('')} />}
      {kind === '浴室門' && <path className="spec-picture__drop" d={`M${middle} ${top + height * 0.18}c3 4 4 5 4 7a4 4 0 0 1-8 0c0-2 1-3 4-7z`} />}
    </>
  )
}

function DoorFront({ door }: { door: DoorInput }) {
  if (doorSizeMissing(door)) {
    return <Undecided of="size" />
  }
  const { width, height } = fitInside({ width: door.widthCm ?? 0, height: door.heightCm ?? 0 }, doorFrame)
  const panel = { left: 32 - width / 2, top: floor - height, width, height }
  return (
    <svg className="spec-picture" viewBox="0 0 64 56" aria-hidden="true">
      <path className="spec-picture__line" d={`M2 ${floor}H62`} />
      <rect className={`spec-picture__box${door.kind === '隱藏門' ? ' spec-picture__box--hidden' : ''}`} x={panel.left} y={panel.top} width={width} height={height} />
      <DoorMarks door={door} panel={panel} />
    </svg>
  )
}

export function DoorPictures({ door }: { door: DoorInput }) {
  if (isRequestedDoor(door)) {
    return <Undecided of="size" />
  }
  return (
    <>
      <DoorFront door={door} />
      {!swingsOf(door.opening).includes(door.swing) ? (
        <Undecided of="swing">
          <path className="spec-picture__wall" d="M2 28H14M50 28H62" />
        </Undecided>
      ) : (
        <DoorSwingPicture opening={door.opening} swing={door.swing} />
      )}
    </>
  )
}

const usualRoomHeight = 240
const roomFrame = { width: 92, height: 50 }

export function CabinetPicture({ cabinet }: { cabinet: CabinetInput }) {
  const { widthCm, heightCm, toCeiling, form } = cabinet
  const hung = form === '吊櫃'
  const tall = heightCm ?? (toCeiling && !hung ? usualRoomHeight : null)
  if (isRequested(cabinet) || !form || widthCm === null || tall === null) {
    return <Undecided of="cabinet" />
  }
  const room = Math.max(usualRoomHeight, tall)
  const fitted = fitInside({ width: widthCm, height: room }, roomFrame)
  const scale = fitted.height / room
  const width = fitted.width
  const height = tall * scale
  const ceiling = floor - fitted.height
  const gap = toCeiling ? 0 : Math.min(3, fitted.height - height)
  const top = hung ? ceiling + gap : floor - height
  return (
    <svg className="spec-picture spec-picture--room" viewBox="0 0 96 56" aria-hidden="true">
      <path className="spec-picture__path" d={`M2 ${ceiling}H94`} />
      <path className="spec-picture__line" d={`M2 ${floor}H94`} />
      <rect className="spec-picture__box" x={48 - width / 2} y={top} width={width} height={height} />
    </svg>
  )
}

export function PicturedLine({ picture, children }: { picture: ReactNode; children: ReactNode }) {
  return (
    <div className="pictured-line">
      <span className="pictured-line__pictures">{picture}</span>
      <div className="pictured-line__text">{children}</div>
    </div>
  )
}
