import { describe, expect, it } from 'vitest'
import { ownSpecs, sharedSpecs, specsText } from './sharedSpecs.ts'

const door = (text: string) => ({ label: '門板', text })
const board = { label: '板材', text: '塑合板' }

describe('sharedSpecs', () => {
  it('states a spec once when every row has it', () => {
    expect(sharedSpecs([[door('白'), board], [door('白'), board]])).toEqual({ specs: [door('白'), board], everyone: true })
  })

  it('shares what more than half have, and leaves the rest to the rows', () => {
    const rows = [[door('白'), board], [door('白'), board], [door('橡木')], [door('白')]]
    const shared = sharedSpecs(rows)
    expect(shared).toEqual({ specs: [door('白')], everyone: false })
    expect(ownSpecs(rows[0], shared.specs)).toEqual([board])
    expect(specsText(ownSpecs(rows[2], shared.specs))).toBe('門板：橡木')
  })

  it('says when a row leaves a shared spec blank, so it is not read as the same', () => {
    const { specs } = sharedSpecs([[door('白')], [door('白')], [door('')]])
    expect(specsText(ownSpecs([door('')], specs))).toBe('門板：沒寫')
  })

  it('shares nothing for one row, for blanks or for a tie', () => {
    expect(sharedSpecs([[door('白')]]).specs).toEqual([])
    expect(sharedSpecs([[], [], [door('白')]]).specs).toEqual([])
    expect(sharedSpecs([[door('白')], [door('黑')]]).specs).toEqual([])
  })
})
