import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import PhotoColorPicker from './PhotoColorPicker.tsx'

const size = 100

function halfOakHalfGreen(): ImageData {
  const data = new Uint8ClampedArray(size * size * 4)
  for (let pixel = 0; pixel < size * size; pixel++) {
    data.set(pixel < (size * size) / 2 ? [200, 162, 122, 255] : [52, 84, 74, 255], pixel * 4)
  }
  return { data, width: size, height: size, colorSpace: 'srgb' } as ImageData
}

function renderPicker(room = 5) {
  const onAdd = vi.fn()
  const onClose = vi.fn()
  const { container } = render(<PhotoColorPicker photos={[7, 8]} colors={[{ name: '橡木', hex: '#c8a27a' }]} room={room} onAdd={onAdd} onClose={onClose} />)
  fireEvent.load(container.querySelector('.photo-colors__stage img') as HTMLImageElement)
  return { onAdd, onClose, mainColors: () => within(screen.getByRole('group', { name: '照片裡的主要顏色' })).getAllByRole('button') }
}

describe('PhotoColorPicker', () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: vi.fn(), getImageData: halfOakHalfGreen } as unknown as RenderingContext)
    HTMLCanvasElement.prototype.setPointerCapture = vi.fn()
    vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 200, height: 200 } as DOMRect)
  })

  it('has nothing to add before a colour is picked', () => {
    renderPicker()
    expect(screen.getByRole('button', { name: '點照片來吸色' })).toBeDisabled()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    Reflect.deleteProperty(HTMLCanvasElement.prototype, 'setPointerCapture')
  })

  it('offers the main colours of the photo and adds the picked ones with a name of their own', () => {
    const { onAdd, onClose, mainColors } = renderPicker()
    expect(mainColors()).toHaveLength(2)
    fireEvent.click(mainColors()[1])
    fireEvent.click(mainColors()[0])
    fireEvent.click(mainColors()[0])
    expect(mainColors().map((button) => button.getAttribute('aria-pressed'))).toEqual(['false', 'true'])
    fireEvent.change(screen.getByLabelText('#34544a 的色名'), { target: { value: '得利 A9 ' } })
    fireEvent.click(screen.getByRole('button', { name: '加入 1 色' }))
    expect(onAdd).toHaveBeenCalledWith([{ name: '得利 A9', hex: '#34544a' }])
    expect(onClose).toHaveBeenCalled()
  })

  it('takes the colour under the finger and follows it until it is lifted', () => {
    const { onAdd } = renderPicker()
    const photo = screen.getByRole('img', { name: '點照片上的一點吸色' })
    fireEvent.pointerDown(photo, { clientX: 100, clientY: 20, isPrimary: true, button: 0 })
    fireEvent.pointerMove(photo, { clientX: 100, clientY: 180 })
    fireEvent.pointerUp(photo)
    fireEvent.pointerMove(photo, { clientX: 100, clientY: 20 })
    fireEvent.click(screen.getByRole('button', { name: '加入 1 色' }))
    expect(onAdd).toHaveBeenCalledWith([{ name: '墨綠', hex: '#34544a' }])
  })

  it('stops at the limit of the space', () => {
    const { mainColors } = renderPicker(1)
    fireEvent.click(mainColors()[0])
    fireEvent.click(mainColors()[1])
    expect(screen.getByText('最多再加 1 個')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '加入 1 色' })).toBeInTheDocument()
  })
})
