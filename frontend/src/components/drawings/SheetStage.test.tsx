import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import SheetStage from './SheetStage.tsx'

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(390)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(470)
})

afterEach(() => vi.restoreAllMocks())

function openStage() {
  const steps = vi.fn()
  render(
    <div onPointerDown={steps}>
      <SheetStage src="plan.jpg" label="平面配置圖 第 1 版">
        <button type="button">下一張</button>
      </SheetStage>
    </div>,
  )
  const image = screen.getByRole('img')
  Object.defineProperties(image, { naturalWidth: { value: 3400 }, naturalHeight: { value: 2400 } })
  fireEvent.load(image)
  return { stage: screen.getByRole('group', { name: '平面配置圖 第 1 版' }), image, steps }
}

const at = (clientX: number, clientY: number, pointerId = 1) => ({ clientX, clientY, pointerId, isPrimary: pointerId === 1, button: 0 })

function tap(stage: HTMLElement) {
  fireEvent.pointerDown(stage, at(200, 235))
  fireEvent.pointerUp(stage, at(200, 235))
}

describe('SheetStage', () => {
  it('shows the whole page, zooms with a double tap and goes back with another', () => {
    const { stage, image } = openStage()
    expect(image).toHaveStyle({ width: '390px' })
    act(() => {
      tap(stage)
      tap(stage)
    })
    expect(image).toHaveStyle({ width: '975px' })
    expect(screen.queryByRole('button', { name: '下一張' })).not.toBeInTheDocument()
    act(() => {
      tap(stage)
      tap(stage)
    })
    expect(image).toHaveStyle({ width: '390px' })
  })

  it('zooms with two fingers and leaves one finger to the swipe until then', () => {
    const { stage, image, steps } = openStage()
    fireEvent.pointerDown(stage, at(150, 235))
    fireEvent.pointerDown(stage, at(250, 235, 2))
    expect(steps).toHaveBeenCalledTimes(2)
    fireEvent.pointerMove(stage, at(350, 235, 2))
    fireEvent.pointerUp(stage, at(350, 235, 2))
    fireEvent.pointerUp(stage, at(150, 235))
    expect(image).toHaveStyle({ width: '780px' })
    fireEvent.pointerDown(stage, at(200, 235))
    expect(steps).toHaveBeenCalledTimes(2)
    fireEvent.click(screen.getByRole('button', { name: '全圖' }))
    expect(image).toHaveStyle({ width: '390px' })
  })

  it('zooms from the keyboard and says when the picture does not load', () => {
    const { stage, image } = openStage()
    fireEvent.keyDown(stage, { key: '+' })
    expect(image).toHaveStyle({ width: '585px' })
    fireEvent.keyDown(stage, { key: '0' })
    expect(image).toHaveStyle({ width: '390px' })
    fireEvent.error(image)
    expect(screen.getByRole('alert')).toHaveTextContent('圖面打不開')
  })
})
