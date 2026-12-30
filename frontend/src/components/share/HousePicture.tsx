import type { ReactNode } from 'react'
import type { IntakeHouseType } from '../../api/types.ts'

const pictures: Record<Exclude<IntakeHouseType, ''>, ReactNode> = {
  new: (
    <>
      <path className="house-picture__wall" d="M8 6h80v44H8z" />
      <path className="house-picture__floor" d="M8 50h80l6 10H2z" />
      <path className="house-picture__glass" d="M34 14h28v22H34z" />
      <path d="M48 14v22M34 25h28" />
      <path className="house-picture__shine" d="M76 10l1.8 4.2L82 16l-4.2 1.8L76 22l-1.8-4.2L70 16l4.2-1.8zM18 12l1.2 2.8L22 16l-2.8 1.2L18 20l-1.2-2.8L14 16l2.8-1.2z" />
    </>
  ),
  resale: (
    <>
      <path className="house-picture__wall" d="M8 6h80v44H8z" />
      <path className="house-picture__floor" d="M8 50h80l6 10H2z" />
      <path className="house-picture__glass" d="M16 12h22v18H16z" />
      <path d="M27 12v18" />
      <path className="house-picture__wood" d="M66 14h18v36H66zM75 14v36" />
      <path className="house-picture__cloth" d="M18 42a3 3 0 0 1 6 0v3h26v-3a3 3 0 0 1 6 0v10H18zM24 45v-8a3 3 0 0 1 3-3h20a3 3 0 0 1 3 3v8" />
    </>
  ),
  old: (
    <>
      <path className="house-picture__wall house-picture__wall--old" d="M8 6h80v44H8z" />
      <path className="house-picture__floor" d="M8 50h80l6 10H2z" />
      <path className="house-picture__stain" d="M8 6h30c-1 7-6 6-9 11-3 4-8 2-11 7-3 4-6 3-10 3z" />
      <path className="house-picture__glass" d="M36 18h22v20H36z" />
      <path d="M43 18v20M50 18v20M36 28h22" />
      <path className="house-picture__crack" d="M76 6l-5 9 6 6-7 9 5 7-3 13M77 21l7 4M70 30l-6 2" />
    </>
  ),
}

function HousePicture({ type }: { type: Exclude<IntakeHouseType, ''> }) {
  return (
    <svg className="house-picture" viewBox="0 0 96 62" aria-hidden="true">
      {pictures[type]}
    </svg>
  )
}

export default HousePicture
