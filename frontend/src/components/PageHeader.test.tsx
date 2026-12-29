import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { expect, it } from 'vitest'
import { designShapes } from '../lib/designShapes.ts'
import DesignIcon from './DesignIcon.tsx'
import PageHeader from './PageHeader.tsx'

it('carries the icon of the table between the way back and a title that reads the same', () => {
  render(<PageHeader title="燈具表" icon={<DesignIcon shape="lights" />} backTo="/cases/3?tab=design" actions={<button type="button">匯出</button>} />, { wrapper: MemoryRouter })
  const title = screen.getByRole('heading', { name: '燈具表', level: 1 })
  expect(title.previousElementSibling?.querySelector('path')).toHaveAttribute('d', designShapes.lights)
  expect(screen.getByRole('banner')).toHaveTextContent('‹燈具表匯出')
})
