import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadLocalMeasurements, saveLocalMeasurements } from './localDrafts.ts'
import { readRooms, writeRooms } from './measurementFill.ts'
import { measurementDrafts } from './measurements.ts'
import { casePageApi } from '../api/casePage.ts'
import { casesApi } from '../api/cases.ts'

const room = { name: '客廳', lengthCm: 500, widthCm: 400, heightCm: 0, note: '' }
const withLength = (length: string) => measurementDrafts([room]).map((draft) => ({ ...draft, length }))

describe('taking sizes into the measurement from another page', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.spyOn(casePageApi, 'listMeasurements').mockResolvedValue([room])
    vi.spyOn(casesApi, 'replaceMeasurements').mockImplementation(async (_, items) => items)
  })
  afterEach(() => vi.restoreAllMocks())

  it('stores a complete measurement at once', async () => {
    const now = await writeRooms(7, (await readRooms(7))!, withLength('520'))
    expect(now).toMatchObject({ typed: false, saved: [{ lengthCm: 520 }] })
    expect(loadLocalMeasurements(7)).toBeNull()
  })

  it('keeps a measurement that is not complete, or could not be sent, on the phone', async () => {
    expect(await writeRooms(7, (await readRooms(7))!, withLength(''))).toMatchObject({ typed: true, saved: [room] })
    expect(casesApi.replaceMeasurements).not.toHaveBeenCalled()
    localStorage.clear()
    vi.mocked(casesApi.replaceMeasurements).mockRejectedValue(new Error('連不上'))
    expect(await writeRooms(7, (await readRooms(7))!, withLength('520'))).toMatchObject({ typed: true })
    expect(loadLocalMeasurements(7)?.drafts[0].length).toBe('520')
  })

  it('adds to what was typed but not saved without sending it, and stays out when two versions exist', async () => {
    saveLocalMeasurements(7, [room], withLength('510'))
    const rooms = (await readRooms(7))!
    expect(rooms).toMatchObject({ typed: true, drafts: [{ length: '510' }] })
    await writeRooms(7, rooms, withLength('520'))
    expect(casesApi.replaceMeasurements).not.toHaveBeenCalled()
    saveLocalMeasurements(7, [], withLength('510'))
    expect(await readRooms(7)).toBeNull()
  })
})
