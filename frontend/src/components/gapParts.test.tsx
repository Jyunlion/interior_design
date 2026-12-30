import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { blankAircon } from '../lib/aircons.ts'
import { blankCabinet } from '../lib/cabinets.ts'
import { blankDoor } from '../lib/doors.ts'
import { blankLight, withKind } from '../lib/lights.ts'
import { airconGaps, cabinetGaps, doorGaps, lightGaps, outletGaps } from '../lib/sheetSummaries.ts'
import AirconFields from './AirconFields.tsx'
import CabinetFields from './CabinetFields.tsx'
import DoorFields from './DoorFields.tsx'
import LightFields from './LightFields.tsx'
import OutletFields from './OutletFields.tsx'

const ignore = () => undefined
const door = blankDoor('主臥')
const strip = { ...withKind(blankLight('客廳'), '燈條'), watts: null, kelvin: null, lengthCm: null }
const aircon = blankAircon('主臥', [])
const cabinet = { ...blankCabinet('主臥'), name: '衣櫃' }
const outlet = { space: '主臥', kind: '雙插', purpose: '床頭', quantity: 1, heightCm: null, note: '' }

const sheets = [
  { name: 'doors', gaps: doorGaps([{ ...door, id: 1 }]), fields: <DoorFields value={door} doorways={[]} onChange={ignore} /> },
  { name: 'lights', gaps: lightGaps([{ ...strip, id: 1 }]), fields: <LightFields value={strip} onChange={ignore} /> },
  { name: 'aircons', gaps: airconGaps([{ ...aircon, id: 1 }]), fields: <AirconFields value={aircon} areas={[]} onChange={ignore} /> },
  { name: 'cabinets', gaps: cabinetGaps([{ ...cabinet, id: 1 }]), fields: <CabinetFields value={cabinet} onChange={ignore} /> },
  { name: 'outlets', gaps: outletGaps([{ ...outlet, id: 1 }]), fields: <OutletFields value={outlet} onChange={ignore} /> },
]

describe('what is still open on a list', () => {
  it.each(sheets)('has a place to go to in the fields of $name', ({ gaps, fields }) => {
    const { container } = render(fields)
    expect(gaps.length).toBeGreaterThan(0)
    for (const { text, part } of gaps) {
      expect(container.querySelector(`[data-part="${part}"]`), text).not.toBeNull()
    }
  })
})
