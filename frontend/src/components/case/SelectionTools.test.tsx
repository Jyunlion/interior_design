import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { heldServer } from '../../test/heldServer.ts'
import SelectionTools from './SelectionTools.tsx'

describe('SelectionTools', () => {
  afterEach(() => vi.unstubAllGlobals())

  function show(picking: boolean, schedule: object) {
    heldServer({ 'GET /cases/7/surfaces': { body: schedule } })
    render(<SelectionTools caseId={7} picking={picking} />, { wrapper: MemoryRouter })
    return screen.getAllByRole('link').map((link) => [link.textContent, link.getAttribute('href')])
  }

  it('leads to the shop trip, the surface schedule and the furnishings', () => {
    expect(show(true, { finishes: [], rooms: [] })).toEqual([
      ['今天去挑', '/cases/7/showroom'],
      ['面材表', '/cases/7/surfaces?from=selections'],
      ['軟裝採購', '/cases/7/furnishings?from=selections'],
    ])
  })

  it('leaves the shop trip out of an archived case', () => {
    expect(show(false, { finishes: [], rooms: [] }).map(([name]) => name)).toEqual(['面材表', '軟裝採購'])
  })
})
