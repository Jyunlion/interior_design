import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import DefectPhotos from './DefectPhotos.tsx'

const defect = { location: '主臥', description: '門框刮傷', photoIds: [11, 12] }
const show = (item: Parameters<typeof DefectPhotos>[0]['item']) =>
  render(
    <MemoryRouter>
      <DefectPhotos token="tok" item={item} />
    </MemoryRouter>,
  )

function load(image: HTMLElement) {
  Object.defineProperties(image, { naturalWidth: { value: 400 }, naturalHeight: { value: 300 } })
  fireEvent.load(image)
}

describe('DefectPhotos', () => {
  it('keeps the circle when the photo is enlarged on the same page', async () => {
    show({ ...defect, mark: { photoId: 12, x: 0.25, y: 0.5 } })
    expect(screen.getAllByRole('link')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: '放大看：門框刮傷' }))
    const viewer = await screen.findByRole('dialog', { name: '看大圖' })
    load(within(viewer).getByRole('img', { name: '門框刮傷' }))
    expect(viewer.querySelector('.photo-ring')).toHaveStyle({ left: '25%', top: '50%' })
    fireEvent.click(within(viewer).getByRole('button', { name: '關閉大圖' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows unmarked photos as before', () => {
    show(defect)
    expect(screen.getAllByRole('link')).toHaveLength(2)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
})
