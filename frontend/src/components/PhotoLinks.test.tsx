import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { expect, it } from 'vitest'
import { DimensionsContext, dimensionsOf } from '../lib/dimensionContext.ts'
import PhotoLinks from './PhotoLinks.tsx'

it('opens a photo with sizes in the viewer that draws them, and any other photo as the plain file', async () => {
  const dimensions = dimensionsOf([{ photoId: 2, lines: [{ id: 'a', fromX: 0, fromY: 0, toX: 1, toY: 0, lengthCm: 180, label: '窗寬' }] }])
  render(
    <MemoryRouter>
      <DimensionsContext.Provider value={dimensions}>
        <PhotoLinks ids={[1, 2]} srcFor={(id) => `/p/${id}`} alt="缺失照片" />
      </DimensionsContext.Provider>
    </MemoryRouter>,
  )
  expect(screen.getByRole('link', { name: '缺失照片' })).toHaveAttribute('href', '/p/1')
  fireEvent.click(screen.getByRole('button', { name: '缺失照片，標了窗寬 180 公分' }))
  expect(await screen.findByRole('dialog', { name: '看大圖' })).toBeInTheDocument()
})
