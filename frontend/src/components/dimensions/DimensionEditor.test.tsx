import { fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { DimensionLine } from '../../api/types.ts'
import { blankMeasurement, type MeasurementDraft } from '../../lib/measurements.ts'
import type { Drawing } from '../../lib/photoDimensions.ts'
import DimensionEditor from './DimensionEditor.tsx'

function open(lines: DimensionLine[] = [], room: Partial<MeasurementDraft> = {}, finish = () => Promise.resolve(), onlyHere = false, space = '客廳') {
  const onTake = vi.fn()
  const change = vi.fn<(drawing: Drawing) => void>()
  const onClose = vi.fn()
  function Page() {
    const [drafts, setDrafts] = useState([{ ...blankMeasurement(), name: '客廳', ...room }])
    return (
      <>
        <DimensionEditor
          session={{ url: '/photo.jpg', measurePhoto: true, opened: { space, lines }, onlyHere, change, finish }}
          spaces={['客廳', '主臥']}
          drafts={drafts}
          onTake={(next, filled) => {
            setDrafts(next)
            onTake(filled)
          }}
          onRemovePhoto={() => Promise.resolve()}
          onClose={onClose}
        />
        <output>{JSON.stringify(drafts.map(({ name, length, openings }) => ({ name, length, openings: openings.map(({ width, height }) => [width, height]) })))}</output>
      </>
    )
  }
  render(<Page />)
  return { change, onClose, onTake, latest: () => change.mock.lastCall?.[0].lines ?? [] }
}

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
const size = () => screen.getByRole('textbox', { name: /的長度（公分）$/ })
const type = (text: string) => fireEvent.change(size(), { target: { value: text } })

describe('DimensionEditor', () => {
  it('goes from a new line straight to the number, and finishing puts it into the room measurement', () => {
    const { latest, onTake, onClose } = open()
    press('＋ 加一條')
    expect(size()).toHaveFocus()
    expect(size()).toHaveAttribute('inputmode', 'numeric')
    type('180')
    expect(screen.queryByText('完成後帶入')).toBeNull()
    press('窗寬')
    expect(screen.getByText('完成後帶入')).toBeInTheDocument()
    press('完成')
    expect(onClose).toHaveBeenCalledOnce()
    expect(onTake).toHaveBeenCalledWith({ space: '客廳', lines: [expect.objectContaining({ label: '窗寬', lengthCm: 180 })] })
    expect(screen.getByText('[{"name":"客廳","length":"","openings":[["180",""]]}]')).toBeInTheDocument()
    expect(latest()).toMatchObject([{ lengthCm: 180, label: '窗寬' }])
  })

  function drawLength(cm: string) {
    press('＋ 加一條')
    type(cm)
    press('長')
    press('完成')
  }

  it('asks which one to keep when the room already has a different size', () => {
    const { onClose } = open([], { length: '500' })
    drawLength('520')
    expect(screen.getByRole('alert')).toHaveTextContent('客廳的長現在是 500 公分，照片上是 520')
    expect(onClose).not.toHaveBeenCalled()
    press('改成 520')
    expect(screen.getByText(/"length":"520"/)).toBeInTheDocument()
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('keeps the size already there when told to', () => {
    const { onClose, onTake } = open([], { length: '500' })
    drawLength('520')
    press('保留 500')
    expect(onClose).toHaveBeenCalledOnce()
    expect(onTake).not.toHaveBeenCalled()
  })

  it('asks for the room once when none was picked', () => {
    const { onClose, onTake, change } = open([], {}, undefined, false, '')
    drawLength('385')
    expect(onClose).not.toHaveBeenCalled()
    press('主臥')
    expect(onTake).toHaveBeenCalledWith({ space: '主臥', lines: [expect.objectContaining({ lengthCm: 385 })] })
    expect(change.mock.lastCall?.[0].space).toBe('主臥')
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('leaves the measurement alone when an old line was not touched, unless asked', () => {
    const line = { id: 'a', fromX: 0, fromY: 0, toX: 1, toY: 0, lengthCm: 520, label: '長' }
    const { onTake, onClose } = open([line], { length: '500' })
    press('完成')
    expect(onClose).toHaveBeenCalledOnce()
    expect(onTake).not.toHaveBeenCalled()
    press('長 520')
    press('帶入丈量')
    press('完成')
    expect(screen.getByRole('alert')).toHaveTextContent('客廳的長現在是 500 公分')
  })

  it('does not finish with a number that looks like millimetres until it is answered', () => {
    const { onClose, latest } = open()
    press('＋ 加一條')
    type('3600')
    press('完成')
    expect(onClose).not.toHaveBeenCalled()
    press('改成 360 公分')
    expect(latest()).toMatchObject([{ lengthCm: 360 }])
  })

  it('undoes deleting, naming and a whole typed number one step at a time', () => {
    const { latest } = open()
    press('＋ 加一條')
    type('9')
    type('90')
    press('門寬')
    press('刪除尺寸 門寬 90')
    expect(latest()).toEqual([])
    press('復原')
    expect(latest()).toMatchObject([{ lengthCm: 90, label: '門寬' }])
    press('復原')
    expect(latest()).toMatchObject([{ lengthCm: 90, label: '' }])
    press('復原')
    expect(latest()).toMatchObject([{ lengthCm: 0 }])
  })

  it('stays open and says so when a phone that cannot keep the photo fails to send it', async () => {
    const { onClose } = open([], {}, () => Promise.reject(new Error('連不上')), true)
    press('完成')
    expect(await screen.findByText(/^還沒存進去：/)).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
    expect(within(screen.getByRole('dialog', { name: '在照片上標尺寸' })).getByRole('button', { name: '完成' })).toBeEnabled()
  })
})
