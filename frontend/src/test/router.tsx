import { render, type RenderResult } from '@testing-library/react'
import type { ReactElement } from 'react'
import { MemoryRouter } from 'react-router'

export function renderInRouter(ui: ReactElement): RenderResult {
  return render(ui, { wrapper: MemoryRouter })
}
